// Supabase Edge Function: calendar-integration
//
// Server side of the Google Calendar integration. The mobile app never sees the
// Google client secret, refresh tokens or access tokens; it only calls this
// function with its normal Supabase access token.
//
// Two entry points:
//   GET  .../oauth/callback Google's OAuth redirect (no Supabase JWT available;
//                           authenticated by the one-time, hashed OAuth state).
//   POST { action, ... }    App requests, authenticated manually with the
//                           caller's Supabase access token.
//
// Deploy with JWT verification disabled for this function (see supabase/config.toml)
// because Google's redirect cannot carry a Supabase JWT. Every POST action still
// verifies the JWT itself before doing anything.

import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

const env = (name: string): string => Deno.env.get(name) ?? '';

const SUPABASE_URL = env('SUPABASE_URL');
const SUPABASE_SERVICE_ROLE_KEY = env('SUPABASE_SERVICE_ROLE_KEY');
const GOOGLE_CLIENT_ID = env('GOOGLE_CALENDAR_CLIENT_ID');
const GOOGLE_CLIENT_SECRET = env('GOOGLE_CALENDAR_CLIENT_SECRET');
const GOOGLE_REDIRECT_URI = env('GOOGLE_CALENDAR_REDIRECT_URI');
const APP_CALLBACK_URL = env('APP_CALENDAR_CALLBACK_URL');
const CALENDAR_WEB_ALLOWED_ORIGINS = env('CALENDAR_WEB_ALLOWED_ORIGINS');
const TOKEN_ENCRYPTION_KEY = env('GOOGLE_TOKEN_ENCRYPTION_KEY');

/** Minimum Calendar scope: create/read/update/delete events on calendars the user owns. */
const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.events.owned';
/** openid + email are non-sensitive and only used to show which Google account is connected. */
const OAUTH_SCOPES = ['openid', 'email', CALENDAR_SCOPE];

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_USERINFO_URL = 'https://openidconnect.googleapis.com/v1/userinfo';
const GOOGLE_REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const GOOGLE_CALENDAR_API = 'https://www.googleapis.com/calendar/v3';

const STATE_TTL_MS = 10 * 60_000;
const ACCESS_TOKEN_SKEW_MS = 60_000;
const MAX_BODY_BYTES = 16_384;
const APP_EVENT_MARKER = 'movewell';

const SOURCE_TYPES = ['workout', 'challenge', 'goal'] as const;
type SourceType = (typeof SOURCE_TYPES)[number];

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
};

const encoder = new TextEncoder();
const decoder = new TextDecoder();

// ---------------------------------------------------------------------------
// Types (mirror frontend/src/models/CalendarEventModel.ts)
// ---------------------------------------------------------------------------

/** Event as sent by the app. Date-times are local wall-clock times in `timeZone`. */
interface CalendarEventInput {
  sourceType: SourceType;
  sourceId: string;
  title: string;
  description: string;
  /** YYYY-MM-DDTHH:MM[:SS], no offset; interpreted in `timeZone`. */
  startDateTime: string;
  endDateTime: string;
  /** IANA time zone, e.g. "Africa/Cairo". */
  timeZone: string;
}

type SyncOperation = 'upsert' | 'delete';
type SyncStatus = 'pending' | 'synced' | 'failed' | 'deleted';

interface SyncRow {
  user_id: string;
  source_type: SourceType;
  source_id: string;
  google_calendar_id: string;
  google_event_id: string;
  sync_operation: SyncOperation;
  sync_status: SyncStatus;
  event_payload: CalendarEventInput;
  attempt_count: number;
  last_sync_error: string | null;
  last_error_code: string | null;
  last_attempt_at: string | null;
  last_synced_at: string | null;
  updated_at: string;
}

const SYNC_COLUMNS =
  'user_id, source_type, source_id, google_calendar_id, google_event_id, sync_operation, sync_status, event_payload, attempt_count, last_sync_error, last_error_code, last_attempt_at, last_synced_at, updated_at';

class CalendarError extends Error {
  constructor(readonly code: string, message: string, readonly status = 400) {
    super(message);
  }
}

// ---------------------------------------------------------------------------
// HTTP helpers
// ---------------------------------------------------------------------------

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

function errorResponse(error: CalendarError): Response {
  return json({ error: { code: error.code, message: error.message } }, error.status);
}

function requireConfig(values: Record<string, string>): void {
  const missing = Object.entries(values).filter(([, value]) => !value).map(([name]) => name);
  if (missing.length) {
    console.error('[calendar-integration] missing configuration', missing.join(','));
    throw new CalendarError('configuration_error', 'Calendar integration is not configured on the server.', 503);
  }
}

let cachedAdmin: SupabaseClient | null = null;
function admin(): SupabaseClient {
  requireConfig({ SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY });
  cachedAdmin ??= createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return cachedAdmin;
}

function dbError(context: string): CalendarError {
  console.error('[calendar-integration] database error', context);
  return new CalendarError('database_error', 'Calendar data could not be saved or read. Please try again.', 500);
}

// ---------------------------------------------------------------------------
// Encoding and crypto
// ---------------------------------------------------------------------------

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function toBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(value: string): Uint8Array {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((value.length + 3) % 4);
  return base64ToBytes(padded);
}

function randomToken(byteLength = 32): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(byteLength)));
}

async function sha256(value: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
}

async function sha256Hex(value: string): Promise<string> {
  return [...await sha256(value)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

let cachedKey: Promise<CryptoKey> | null = null;
function encryptionKey(): Promise<CryptoKey> {
  requireConfig({ GOOGLE_TOKEN_ENCRYPTION_KEY: TOKEN_ENCRYPTION_KEY });
  cachedKey ??= (async () => {
    let raw: Uint8Array<ArrayBuffer>;
    try {
      raw = base64ToBytes(TOKEN_ENCRYPTION_KEY);
    } catch {
      raw = new Uint8Array();
    }
    if (raw.byteLength !== 32) {
      console.error('[calendar-integration] GOOGLE_TOKEN_ENCRYPTION_KEY must be base64 of exactly 32 bytes');
      throw new CalendarError('configuration_error', 'Calendar integration is not configured on the server.', 503);
    }
    return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  })();
  cachedKey.catch(() => { cachedKey = null; });
  return cachedKey;
}

/**
 * AES-256-GCM with a random 96-bit IV. `context` is bound as additional
 * authenticated data so a ciphertext cannot be moved to another user or field.
 */
async function encrypt(plaintext: string, context: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: encoder.encode(context) },
    await encryptionKey(),
    encoder.encode(plaintext),
  ));
  const packed = new Uint8Array(iv.length + ciphertext.length);
  packed.set(iv);
  packed.set(ciphertext, iv.length);
  return `v1:${bytesToBase64(packed)}`;
}

async function decrypt(payload: string, context: string): Promise<string> {
  if (!payload.startsWith('v1:')) throw new Error('unsupported ciphertext version');
  const packed = base64ToBytes(payload.slice(3));
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: packed.slice(0, 12), additionalData: encoder.encode(context) },
    await encryptionKey(),
    packed.slice(12),
  );
  return decoder.decode(plaintext);
}

const refreshContext = (userId: string) => `google-refresh-token:${userId}`;
const accessContext = (userId: string) => `google-access-token:${userId}`;
const verifierContext = (stateHash: string) => `oauth-code-verifier:${stateHash}`;

// ---------------------------------------------------------------------------
// Authentication of app requests
// ---------------------------------------------------------------------------

async function authenticatedUserId(request: Request): Promise<string> {
  const header = request.headers.get('Authorization') ?? '';
  const token = /^Bearer\s+(.+)$/i.exec(header)?.[1]?.trim();
  if (!token) throw new CalendarError('unauthorized', 'Please sign in to use Google Calendar.', 401);
  const { data, error } = await admin().auth.getUser(token);
  if (error || !data.user) throw new CalendarError('unauthorized', 'Please sign in again to use Google Calendar.', 401);
  return data.user.id;
}

// ---------------------------------------------------------------------------
// OAuth: start
// ---------------------------------------------------------------------------

// Expo Go generates a runtime-specific callback URL. Keep its existing host
// rules, and allow web only on the exact localhost development origin or an
// explicitly configured HTTPS production origin.
function isPrivateIpv4(host: string): boolean {
  const parts = host.split('.').map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  return parts[0] === 10
    || parts[0] === 127
    || (parts[0] === 192 && parts[1] === 168)
    || (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31)
    || (parts[0] === 169 && parts[1] === 254);
}

function productionWebOrigins(): Set<string> {
  const origins = new Set<string>();
  for (const configured of CALENDAR_WEB_ALLOWED_ORIGINS.split(',').map((item) => item.trim()).filter(Boolean)) {
    try {
      const url = new URL(configured);
      if (url.protocol === 'https:' && configured === url.origin) origins.add(url.origin);
    } catch {
      // Ignore malformed entries; an origin is trusted only after exact validation.
    }
  }
  return origins;
}

function validateCalendarCallback(value: unknown): string {
  if (typeof value !== 'string' || value.length > 512) {
    throw new CalendarError('invalid_redirect', 'Invalid Calendar callback URL.', 400);
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new CalendarError('invalid_redirect', 'Invalid Calendar callback URL.', 400);
  }
  const host = url.hostname.toLowerCase();
  const allowedHost = host === 'localhost'
  || host.endsWith('.exp.direct')
  || host.endsWith('.expo.dev')
  || host.endsWith('.on.expo.app')
  || isPrivateIpv4(host);
  const allowedProtocol = url.protocol === 'exp:' || url.protocol === 'exps:';
  const allowedPath = url.pathname === '/--/calendar/callback' || url.pathname === '/calendar/callback';
  const validPort = !url.port || (Number(url.port) >= 1 && Number(url.port) <= 65535);
  const trustedNativeCallback = allowedProtocol && allowedHost && allowedPath && validPort;
  const webPath = url.pathname === '/calendar/callback';
  const localWebOrigin = url.protocol === 'http:' && host === 'localhost' && url.port === '8081';
  const productionWebOrigin = url.protocol === 'https:' && productionWebOrigins().has(url.origin);
  const trustedWebCallback = webPath && (localWebOrigin || productionWebOrigin);
  if ((!trustedNativeCallback && !trustedWebCallback) || url.username || url.password || url.search || url.hash) {
    throw new CalendarError('invalid_redirect', 'This Calendar callback URL is not allowed.', 400);
  }
  // Preserve the precise callback URL supplied at OAuth start. It is stored in
  // the one-time state and later receives only the result parameters.
  return value;
}

async function startConnection(userId: string, body: Record<string, unknown>) {
  requireConfig({
    GOOGLE_CALENDAR_CLIENT_ID: GOOGLE_CLIENT_ID,
    GOOGLE_CALENDAR_CLIENT_SECRET: GOOGLE_CLIENT_SECRET,
    GOOGLE_CALENDAR_REDIRECT_URI: GOOGLE_REDIRECT_URI,
    GOOGLE_TOKEN_ENCRYPTION_KEY: TOKEN_ENCRYPTION_KEY,
  });
  const appRedirectUrl = validateCalendarCallback(body.redirectUrl);

  const db = admin();
  const state = randomToken(32);
  const stateHash = await sha256Hex(state);
  const codeVerifier = randomToken(48);
  const codeChallenge = toBase64Url(await sha256(codeVerifier));

  await db.from('calendar_oauth_states').delete().lt('expires_at', new Date().toISOString());
  await db.from('calendar_oauth_states').delete().eq('user_id', userId);

  const { error } = await db.from('calendar_oauth_states').insert({
    state_hash: stateHash,
    user_id: userId,
    app_redirect_url: appRedirectUrl,
    encrypted_code_verifier: await encrypt(codeVerifier, verifierContext(stateHash)),
    expires_at: new Date(Date.now() + STATE_TTL_MS).toISOString(),
  });
  if (error) throw dbError('insert oauth state');

  const url = new URL(GOOGLE_AUTH_URL);
  url.search = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    redirect_uri: GOOGLE_REDIRECT_URI,
    response_type: 'code',
    scope: OAUTH_SCOPES.join(' '),
    access_type: 'offline',
    prompt: 'consent',
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
  }).toString();
  return { authorizationUrl: url.toString() };
}

// ---------------------------------------------------------------------------
// OAuth: Google redirect callback (no Supabase JWT; authenticated by state)
// ---------------------------------------------------------------------------

function redirectToApp(result: 'connected' | string, callbackUrl?: string): Response {
  // If the OAuth state is missing/invalid, do not redirect to an untrusted URL.
  const target = callbackUrl || APP_CALLBACK_URL;
  if (!target) {
    return new Response('Calendar authorization could not be completed. Return to MoveWell and try again.', {
      status: 400,
      headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
  let url: URL;
  try {
    url = new URL(callbackUrl ? validateCalendarCallback(callbackUrl) : target);
  } catch {
    return new Response('Calendar callback URL is invalid.', { status: 400, headers: { 'Cache-Control': 'no-store' } });
  }
  url.searchParams.set('status', result === 'connected' ? 'connected' : 'error');
  if (result !== 'connected') url.searchParams.set('code', result);
  return new Response(null, { status: 302, headers: { Location: url.toString(), 'Cache-Control': 'no-store' } });
}

async function verifiedGoogleEmail(accessToken: string): Promise<string | null> {
  try {
    const response = await fetch(GOOGLE_USERINFO_URL, {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
    });
    if (!response.ok) return null;
    const profile: unknown = await response.json();
    if (!profile || typeof profile !== 'object') return null;
    const claims = profile as Record<string, unknown>;
    return typeof claims.email === 'string' && claims.email.trim() && claims.email_verified === true
      ? claims.email.trim()
      : null;
  } catch {
    return null;
  }
}

async function revokeToken(token: string): Promise<boolean> {
  try {
    const result = await fetch(GOOGLE_REVOKE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token }),
    });
    return result.ok;
  } catch {
    return false;
  }
}

async function handleOAuthCallback(url: URL): Promise<Response> {
  const state = url.searchParams.get('state');
  if (!state || state.length > 512) return redirectToApp('invalid_state');

  let appRedirectUrl: string | undefined;
  try {
    requireConfig({
      GOOGLE_CALENDAR_CLIENT_ID: GOOGLE_CLIENT_ID,
      GOOGLE_CALENDAR_CLIENT_SECRET: GOOGLE_CLIENT_SECRET,
      GOOGLE_CALENDAR_REDIRECT_URI: GOOGLE_REDIRECT_URI,
      GOOGLE_TOKEN_ENCRYPTION_KEY: TOKEN_ENCRYPTION_KEY,
    });
    const db = admin();
    const stateHash = await sha256Hex(state);

    // Consume the one-time state atomically, then use only the callback URL
    // that was validated and stored when the signed-in user began OAuth.
    const { data: pending, error: stateError } = await db
      .from('calendar_oauth_states')
      .delete()
      .eq('state_hash', stateHash)
      .select('user_id, app_redirect_url, expires_at, encrypted_code_verifier')
      .maybeSingle();
    if (stateError) return redirectToApp('connection_failed');
    if (!pending) return redirectToApp('invalid_state');

    try {
      appRedirectUrl = validateCalendarCallback(pending.app_redirect_url);
    } catch {
      return redirectToApp('invalid_state');
    }
    if (Date.parse(pending.expires_at) <= Date.now()) return redirectToApp('expired_state', appRedirectUrl);
    if (!pending.encrypted_code_verifier) return redirectToApp('invalid_state', appRedirectUrl);
    if (url.searchParams.has('error')) return redirectToApp('access_denied', appRedirectUrl);
    const code = url.searchParams.get('code');
    if (!code) return redirectToApp('invalid_callback', appRedirectUrl);

    const userId: string = pending.user_id;
    const codeVerifier = await decrypt(pending.encrypted_code_verifier, verifierContext(stateHash));

    const tokenResponse = await fetch(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        code_verifier: codeVerifier,
        client_id: GOOGLE_CLIENT_ID,
        client_secret: GOOGLE_CLIENT_SECRET,
        redirect_uri: GOOGLE_REDIRECT_URI,
        grant_type: 'authorization_code',
      }),
    });
    const tokens = await tokenResponse.json().catch(() => ({}));
    if (!tokenResponse.ok || typeof tokens.access_token !== 'string') {
      return redirectToApp('authorization_failed', appRedirectUrl);
    }

    const grantedScopes = String(tokens.scope ?? '').split(/\s+/).filter(Boolean);
    if (!grantedScopes.includes(CALENDAR_SCOPE)) {
      await revokeToken(tokens.refresh_token ?? tokens.access_token);
      return redirectToApp('scope_denied', appRedirectUrl);
    }

    const googleEmail = await verifiedGoogleEmail(tokens.access_token);
    if (!googleEmail) {
      await revokeToken(tokens.refresh_token ?? tokens.access_token);
      return redirectToApp('identity_verification_failed', appRedirectUrl);
    }

    const { data: existing, error: existingError } = await db
      .from('calendar_connections')
      .select('encrypted_refresh_token')
      .eq('user_id', userId)
      .maybeSingle();
    if (existingError) return redirectToApp('connection_failed', appRedirectUrl);

    const encryptedRefreshToken = typeof tokens.refresh_token === 'string'
      ? await encrypt(tokens.refresh_token, refreshContext(userId))
      : existing?.encrypted_refresh_token;
    if (!encryptedRefreshToken) return redirectToApp('authorization_failed', appRedirectUrl);

    const now = new Date();
    const { error: saveError } = await db.from('calendar_connections').upsert({
      user_id: userId,
      provider: 'google',
      google_email: googleEmail,
      encrypted_refresh_token: encryptedRefreshToken,
      encrypted_access_token: await encrypt(tokens.access_token, accessContext(userId)),
      access_token_expires_at: new Date(now.getTime() + Number(tokens.expires_in ?? 3600) * 1000).toISOString(),
      scopes: grantedScopes,
      connected_at: now.toISOString(),
      last_refreshed_at: now.toISOString(),
      updated_at: now.toISOString(),
    }, { onConflict: 'user_id' });
    if (saveError) return redirectToApp('connection_failed', appRedirectUrl);

    return redirectToApp('connected', appRedirectUrl);
  } catch (cause) {
    console.error('[calendar-integration] oauth callback failed', cause instanceof CalendarError ? cause.code : 'unexpected');
    return redirectToApp('connection_failed', appRedirectUrl);
  }
}

// ---------------------------------------------------------------------------
// Google access tokens (refreshed on the server only)
// ---------------------------------------------------------------------------

async function deleteConnection(userId: string): Promise<void> {
  const { error } = await admin().from('calendar_connections').delete().eq('user_id', userId);
  if (error) throw dbError('delete connection');
}

async function accessTokenFor(userId: string, forceRefresh = false): Promise<string> {
  requireConfig({ GOOGLE_CALENDAR_CLIENT_ID: GOOGLE_CLIENT_ID, GOOGLE_CALENDAR_CLIENT_SECRET: GOOGLE_CLIENT_SECRET });
  const db = admin();
  const { data: connection, error } = await db
    .from('calendar_connections')
    .select('encrypted_refresh_token, encrypted_access_token, access_token_expires_at')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw dbError('read connection');
  if (!connection) throw new CalendarError('not_connected', 'Connect Google Calendar to continue.', 409);

  const cacheValid = connection.encrypted_access_token
    && connection.access_token_expires_at
    && Date.parse(connection.access_token_expires_at) - ACCESS_TOKEN_SKEW_MS > Date.now();
  if (!forceRefresh && cacheValid) {
    try {
      return await decrypt(connection.encrypted_access_token, accessContext(userId));
    } catch {
      // Fall through to a refresh.
    }
  }

  let refreshToken: string;
  try {
    refreshToken = await decrypt(connection.encrypted_refresh_token, refreshContext(userId));
  } catch {
    await deleteConnection(userId);
    throw new CalendarError('reauthorization_required', 'Google Calendar needs to be reconnected.', 401);
  }

  let result: Response;
  try {
    result = await fetch(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: GOOGLE_CLIENT_ID,
        client_secret: GOOGLE_CLIENT_SECRET,
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
      }),
    });
  } catch {
    throw new CalendarError('google_unreachable', 'Could not reach Google. Please try again.', 502);
  }
  const tokens = await result.json().catch(() => ({}));
  if (!result.ok || typeof tokens.access_token !== 'string') {
    if (tokens.error === 'invalid_grant') {
      // Revoked by the user, expired (e.g. 7-day limit for "Testing" apps) or password change.
      await deleteConnection(userId);
      throw new CalendarError('reauthorization_required', 'Google Calendar access expired or was revoked. Reconnect your account.', 401);
    }
    throw new CalendarError('google_unavailable', 'Google could not refresh Calendar access. Please try again.', 502);
  }

  const now = Date.now();
  const update: Record<string, unknown> = {
    encrypted_access_token: await encrypt(tokens.access_token, accessContext(userId)),
    access_token_expires_at: new Date(now + Number(tokens.expires_in ?? 3600) * 1000).toISOString(),
    last_refreshed_at: new Date(now).toISOString(),
    updated_at: new Date(now).toISOString(),
  };
  if (typeof tokens.refresh_token === 'string') {
    update.encrypted_refresh_token = await encrypt(tokens.refresh_token, refreshContext(userId));
  }
  const { error: updateError } = await db.from('calendar_connections').update(update).eq('user_id', userId);
  if (updateError) throw dbError('update access token');
  return tokens.access_token;
}

// ---------------------------------------------------------------------------
// Google Calendar API
// ---------------------------------------------------------------------------

async function googleFetch(userId: string, path: string, init: RequestInit = {}): Promise<Response> {
  const send = async (token: string) => {
    try {
      return await fetch(`${GOOGLE_CALENDAR_API}${path}`, {
        ...init,
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      });
    } catch {
      throw new CalendarError('google_unreachable', 'Could not reach Google Calendar. Please try again.', 502);
    }
  };
  let response = await send(await accessTokenFor(userId));
  if (response.status === 401) response = await send(await accessTokenFor(userId, true));
  return response;
}

async function googleFailure(response: Response): Promise<CalendarError> {
  let reason = '';
  let message = '';
  try {
    const body = await response.json();
    reason = String(body?.error?.errors?.[0]?.reason ?? '');
    message = String(body?.error?.message ?? '');
  } catch {
    // Non-JSON error body.
  }
  if (response.status === 401) {
    return new CalendarError('reauthorization_required', 'Google Calendar access expired or was revoked. Reconnect your account.', 401);
  }
  if (response.status === 403) {
    if (reason === 'accessNotConfigured' || /has not been used|is disabled/i.test(message)) {
      return new CalendarError('calendar_api_disabled', 'Google Calendar API is not enabled for this project.', 503);
    }
    if (/rateLimitExceeded|userRateLimitExceeded|quotaExceeded/.test(reason)) {
      return new CalendarError('rate_limited', 'Google Calendar is busy. Please try again shortly.', 429);
    }
    return new CalendarError('insufficient_permission', 'Google Calendar permission is missing. Reconnect your account.', 403);
  }
  if (response.status === 429) return new CalendarError('rate_limited', 'Google Calendar is busy. Please try again shortly.', 429);
  if (response.status >= 500) return new CalendarError('google_unavailable', 'Google Calendar is unavailable. Please try again.', 502);
  return new CalendarError('google_request_rejected', 'Google Calendar rejected the event. Check its details.', 400);
}

function googleEventBody(event: CalendarEventInput, eventId?: string) {
  return {
    ...(eventId ? { id: eventId } : {}),
    status: 'confirmed', // also restores an event the user deleted in Google
    summary: event.title,
    description: event.description,
    start: { dateTime: event.startDateTime, timeZone: event.timeZone },
    end: { dateTime: event.endDateTime, timeZone: event.timeZone },
    extendedProperties: {
      private: { app: APP_EVENT_MARKER, sourceType: event.sourceType, sourceId: event.sourceId },
    },
  };
}

/** Create-or-update that is safe to retry: the Google event ID is deterministic. */
async function writeGoogleEvent(
  userId: string,
  calendarId: string,
  eventId: string,
  event: CalendarEventInput,
  preferUpdate: boolean,
): Promise<{ id?: string; htmlLink?: string }> {
  const base = `/calendars/${encodeURIComponent(calendarId)}/events`;
  const patch = () => googleFetch(userId, `${base}/${eventId}`, { method: 'PATCH', body: JSON.stringify(googleEventBody(event)) });
  const insert = () => googleFetch(userId, base, { method: 'POST', body: JSON.stringify(googleEventBody(event, eventId)) });

  if (preferUpdate) {
    const updated = await patch();
    if (updated.ok) return updated.json();
    if (updated.status !== 404 && updated.status !== 410) throw await googleFailure(updated);
  }
  const created = await insert();
  if (created.ok) return created.json();
  if (created.status === 409) {
    // ID already exists (lost response on an earlier attempt, or a deleted event).
    const updated = await patch();
    if (updated.ok) return updated.json();
    throw await googleFailure(updated);
  }
  throw await googleFailure(created);
}

// ---------------------------------------------------------------------------
// Validation and ownership
// ---------------------------------------------------------------------------

const LOCAL_DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;

function parseLocalDateTime(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const match = LOCAL_DATE_TIME.exec(value);
  if (!match) return null;
  const [year, month, day, hour, minute, second = '0'] = match.slice(1).map((part) => part ?? '0');
  const parts = [year, month, day, hour, minute, second].map(Number);
  const ms = Date.UTC(parts[0], parts[1] - 1, parts[2], parts[3], parts[4], parts[5]);
  const check = new Date(ms);
  if (
    check.getUTCFullYear() !== parts[0] || check.getUTCMonth() !== parts[1] - 1 || check.getUTCDate() !== parts[2]
    || parts[3] > 23 || parts[4] > 59 || parts[5] > 59
  ) return null;
  return ms;
}

function isValidTimeZone(value: unknown): value is string {
  if (typeof value !== 'string' || !value || value.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

function parseSourceType(value: unknown): SourceType {
  if (typeof value === 'string' && (SOURCE_TYPES as readonly string[]).includes(value)) return value as SourceType;
  throw new CalendarError('invalid_source', 'Unknown calendar event source.', 400);
}

function parseSourceId(value: unknown): string {
  if (typeof value === 'string' && value.trim() && value.length <= 128) return value.trim();
  throw new CalendarError('invalid_source', 'Calendar event source ID is invalid.', 400);
}

function validateEvent(value: unknown): CalendarEventInput {
  if (!value || typeof value !== 'object') throw new CalendarError('invalid_event', 'Calendar event data is invalid.', 400);
  const input = value as Record<string, unknown>;
  const sourceType = parseSourceType(input.sourceType);
  const sourceId = parseSourceId(input.sourceId);
  const title = typeof input.title === 'string' ? input.title.trim() : '';
  const description = typeof input.description === 'string' ? input.description : '';
  if (!title || title.length > 200) throw new CalendarError('invalid_event', 'Calendar event title must be 1-200 characters.', 400);
  if (description.length > 4000) throw new CalendarError('invalid_event', 'Calendar event description is too long.', 400);
  if (!isValidTimeZone(input.timeZone)) throw new CalendarError('invalid_event', 'Calendar event time zone is invalid.', 400);
  const start = parseLocalDateTime(input.startDateTime);
  const end = parseLocalDateTime(input.endDateTime);
  if (start === null || end === null) {
    throw new CalendarError('invalid_event', 'Calendar event times must be local date-times (YYYY-MM-DDTHH:MM).', 400);
  }
  if (end <= start || end - start > 366 * 24 * 60 * 60_000) {
    throw new CalendarError('invalid_event', 'Calendar event must end after it starts and last at most 366 days.', 400);
  }
  return {
    sourceType,
    sourceId,
    title,
    description,
    startDateTime: String(input.startDateTime),
    endDateTime: String(input.endDateTime),
    timeZone: String(input.timeZone),
  };
}

/** Ownership is always checked against the authenticated user, never a caller-supplied user ID. */
const OWNERSHIP_CHECKS: Record<SourceType, ((userId: string, sourceId: string) => Promise<boolean>) | null> = {
  workout: async (userId, sourceId) => {
    const { data, error } = await admin()
      .schema('public')
      .from('workouts')
      .select('id')
      .eq('id', sourceId)
      .eq('user_id', userId)
      .maybeSingle();
    if (error) {
      if (error.code === '22P02') return false; // malformed id for the column type
      throw dbError('workout ownership');
    }
    return Boolean(data);
  },
  challenge: async (userId, sourceId) => {
    const { data, error } = await admin()
      .schema('public')
      .from('challenge_participants')
      .select('id')
      .eq('challenge_id', sourceId)
      .eq('user_id', userId)
      // Participant statuses are 'joined' | 'completed' | 'withdrawn' ('active' is a challenge status).
      .in('status', ['joined', 'completed'])
      .limit(1)
      .maybeSingle();
    if (error) {
      if (error.code === '22P02') return false;
      throw dbError('challenge participation ownership');
    }
    return Boolean(data);
  },
  goal: async (userId, sourceId) => {
    const { data, error } = await admin()
      .schema('public')
      .from('goals')
      .select('id')
      .eq('id', sourceId)
      .eq('user_id', userId)
      .maybeSingle();
    if (error) {
      if (error.code === '22P02') return false;
      throw dbError('goal ownership');
    }
    return Boolean(data);
  },
};

async function assertOwnsSource(userId: string, sourceType: SourceType, sourceId: string): Promise<void> {
  const check = OWNERSHIP_CHECKS[sourceType];
  if (!check) throw new CalendarError('unsupported_source', 'Calendar sync is not available for this item yet.', 400);
  if (!(await check(userId, sourceId))) {
    throw new CalendarError('source_not_found', 'This item was not found for your account.', 404);
  }
}

// ---------------------------------------------------------------------------
// Sync records
// ---------------------------------------------------------------------------

async function readSync(userId: string, sourceType: SourceType, sourceId: string): Promise<SyncRow | null> {
  const { data, error } = await admin()
    .from('calendar_event_sync')
    .select(SYNC_COLUMNS)
    .eq('user_id', userId)
    .eq('source_type', sourceType)
    .eq('source_id', sourceId)
    .maybeSingle();
  if (error) throw dbError('read sync');
  return data as SyncRow | null;
}

async function writeSync(
  userId: string,
  event: CalendarEventInput,
  fields: {
    googleEventId: string;
    calendarId: string;
    operation: SyncOperation;
    status: SyncStatus;
    attemptCount: number;
    error?: CalendarError | null;
  },
): Promise<void> {
  const now = new Date().toISOString();
  const { error } = await admin().from('calendar_event_sync').upsert({
    user_id: userId,
    source_type: event.sourceType,
    source_id: event.sourceId,
    google_calendar_id: fields.calendarId,
    google_event_id: fields.googleEventId,
    sync_operation: fields.operation,
    sync_status: fields.status,
    event_payload: event,
    attempt_count: fields.attemptCount,
    last_sync_error: fields.error?.message ?? null,
    last_error_code: fields.error?.code ?? null,
    last_attempt_at: now,
    ...(fields.status === 'synced' || fields.status === 'deleted' ? { last_synced_at: now } : {}),
    updated_at: now,
  }, { onConflict: 'user_id,source_type,source_id' });
  if (error) throw dbError('write sync');
}

function asCalendarError(cause: unknown): CalendarError {
  return cause instanceof CalendarError
    ? cause
    : new CalendarError('unexpected_error', 'Calendar sync failed. Please try again.', 500);
}

function syncView(row: SyncRow) {
  return {
    sourceType: row.source_type,
    sourceId: row.source_id,
    googleEventId: row.google_event_id,
    operation: row.sync_operation,
    status: row.sync_status,
    attemptCount: row.attempt_count,
    lastError: row.last_sync_error,
    lastErrorCode: row.last_error_code,
    lastAttemptAt: row.last_attempt_at,
    lastSyncedAt: row.last_synced_at,
    event: row.event_payload,
  };
}

// ---------------------------------------------------------------------------
// Operations
// ---------------------------------------------------------------------------

async function upsertEvent(userId: string, event: CalendarEventInput) {
  await assertOwnsSource(userId, event.sourceType, event.sourceId);
  const existing = await readSync(userId, event.sourceType, event.sourceId);
  const googleEventId = existing?.google_event_id
    ?? await sha256Hex(`${userId}:${event.sourceType}:${event.sourceId}`); // hex is valid base32hex
  const calendarId = existing?.google_calendar_id ?? 'primary';
  const attemptCount = (existing?.sync_status === 'synced' ? 0 : existing?.attempt_count ?? 0) + 1;
  const base = { googleEventId, calendarId, operation: 'upsert' as const, attemptCount };

  await writeSync(userId, event, { ...base, status: 'pending' });
  try {
    const saved = await writeGoogleEvent(
      userId,
      calendarId,
      googleEventId,
      event,
      existing?.sync_status === 'synced',
    );
    await writeSync(userId, event, { ...base, status: 'synced', attemptCount: 0 });
    return {
      sourceType: event.sourceType,
      sourceId: event.sourceId,
      googleEventId: saved.id ?? googleEventId,
      htmlLink: saved.htmlLink ?? null,
      status: 'synced' as const,
    };
  } catch (cause) {
    const failure = asCalendarError(cause);
    await writeSync(userId, event, { ...base, status: 'failed', error: failure });
    throw failure;
  }
}

async function deleteEvent(userId: string, sourceType: SourceType, sourceId: string) {
  // Ownership comes from the user-scoped sync record, so this still works after
  // the source row itself (e.g. the workout) has been deleted.
  const existing = await readSync(userId, sourceType, sourceId);
  if (!existing || existing.sync_status === 'deleted') return { deleted: true };

  const base = {
    googleEventId: existing.google_event_id,
    calendarId: existing.google_calendar_id,
    operation: 'delete' as const,
    attemptCount: (existing.sync_operation === 'delete' ? existing.attempt_count : 0) + 1,
  };
  await writeSync(userId, existing.event_payload, { ...base, status: 'pending' });
  try {
    const response = await googleFetch(
      userId,
      `/calendars/${encodeURIComponent(existing.google_calendar_id)}/events/${existing.google_event_id}`,
      { method: 'DELETE' },
    );
    if (!response.ok && response.status !== 404 && response.status !== 410) throw await googleFailure(response);
    await writeSync(userId, existing.event_payload, { ...base, status: 'deleted', attemptCount: 0 });
    return { deleted: true };
  } catch (cause) {
    const failure = asCalendarError(cause);
    await writeSync(userId, existing.event_payload, { ...base, status: 'failed', error: failure });
    throw failure;
  }
}

async function retrySync(userId: string, sourceType: SourceType, sourceId: string) {
  const existing = await readSync(userId, sourceType, sourceId);
  if (!existing || existing.sync_status === 'synced' || existing.sync_status === 'deleted') {
    return { retried: false, status: existing?.sync_status ?? null };
  }
  if (existing.sync_operation === 'delete') {
    await deleteEvent(userId, sourceType, sourceId);
    return { retried: true, status: 'deleted' };
  }
  try {
    await upsertEvent(userId, validateEvent(existing.event_payload));
    return { retried: true, status: 'synced' };
  } catch (cause) {
    // The source (e.g. workout) was deleted while its sync was pending: make sure
    // no orphan event is left in Google instead of retrying the upsert forever.
    if (cause instanceof CalendarError && cause.code === 'source_not_found') {
      await deleteEvent(userId, sourceType, sourceId);
      return { retried: true, status: 'deleted' };
    }
    throw cause;
  }
}

async function listEvents(userId: string, body: Record<string, unknown>) {
  const start = Date.parse(String(body.timeMin ?? ''));
  const end = Date.parse(String(body.timeMax ?? ''));
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || end - start > 366 * 24 * 60 * 60_000) {
    throw new CalendarError('invalid_range', 'Calendar date range is invalid.', 400);
  }
  const params = new URLSearchParams({
    timeMin: new Date(start).toISOString(),
    timeMax: new Date(end).toISOString(),
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: '250',
  });
  if (body.onlyAppEvents === true) params.set('privateExtendedProperty', `app=${APP_EVENT_MARKER}`);
  const response = await googleFetch(userId, `/calendars/primary/events?${params.toString()}`);
  if (!response.ok) throw await googleFailure(response);
  const data = await response.json();
  type GoogleTime = { dateTime?: string; date?: string; timeZone?: string };
  type GoogleEvent = {
    id: string; summary?: string; description?: string; htmlLink?: string;
    start?: GoogleTime; end?: GoogleTime;
    extendedProperties?: { private?: Record<string, string> };
  };
  return {
    events: ((data.items ?? []) as GoogleEvent[]).map((item) => ({
      googleEventId: item.id,
      title: item.summary ?? '',
      description: item.description ?? '',
      start: item.start?.dateTime ?? item.start?.date ?? null,
      end: item.end?.dateTime ?? item.end?.date ?? null,
      allDay: Boolean(item.start?.date && !item.start?.dateTime),
      timeZone: item.start?.timeZone ?? null,
      htmlLink: item.htmlLink ?? null,
      sourceType: item.extendedProperties?.private?.sourceType ?? null,
      sourceId: item.extendedProperties?.private?.sourceId ?? null,
    })),
  };
}

async function connectionStatus(userId: string) {
  const { data, error } = await admin()
    .from('calendar_connections')
    .select('google_email, scopes, connected_at')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw dbError('connection status');
  return {
    connected: Boolean(data),
    provider: 'google' as const,
    email: data?.google_email ?? null,
    connectedAt: data?.connected_at ?? null,
  };
}

async function disconnect(userId: string) {
  const db = admin();
  const { data, error } = await db
    .from('calendar_connections')
    .select('encrypted_refresh_token')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw dbError('read connection for disconnect');

  let revocationConfirmed = true;
  if (data?.encrypted_refresh_token) {
    try {
      // Revoking the refresh token also invalidates its access tokens.
      revocationConfirmed = await revokeToken(await decrypt(data.encrypted_refresh_token, refreshContext(userId)));
    } catch {
      revocationConfirmed = false;
    }
  }
  await deleteConnection(userId);
  await db.from('calendar_oauth_states').delete().eq('user_id', userId);
  // Sync records are kept so events can be updated/removed after reconnecting.
  return { disconnected: true, revocationConfirmed };
}

async function pendingSyncs(userId: string, body: Record<string, unknown>) {
  let query = admin()
    .from('calendar_event_sync')
    .select(SYNC_COLUMNS)
    .eq('user_id', userId)
    .in('sync_status', ['pending', 'failed'])
    .order('updated_at', { ascending: false })
    .limit(100);
  if (body.sourceType !== undefined) query = query.eq('source_type', parseSourceType(body.sourceType));
  const { data, error } = await query;
  if (error) throw dbError('pending syncs');
  return { items: ((data ?? []) as SyncRow[]).map(syncView) };
}

async function dispatch(userId: string, body: Record<string, unknown>) {
  switch (body.action) {
    case 'connect_start':
      return startConnection(userId, body);
    case 'connection_status':
      return connectionStatus(userId);
    case 'disconnect':
      return disconnect(userId);
    case 'event_upsert':
      return upsertEvent(userId, validateEvent(body.event));
    case 'event_delete':
      return deleteEvent(userId, parseSourceType(body.sourceType), parseSourceId(body.sourceId));
    case 'events_list':
      return listEvents(userId, body);
    case 'sync_status': {
      const row = await readSync(userId, parseSourceType(body.sourceType), parseSourceId(body.sourceId));
      return { item: row ? syncView(row) : null };
    }
    case 'pending_syncs':
      return pendingSyncs(userId, body);
    case 'retry_sync':
      return retrySync(userId, parseSourceType(body.sourceType), parseSourceId(body.sourceId));
    default:
      throw new CalendarError('invalid_action', 'Unsupported calendar operation.', 400);
  }
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

Deno.serve(async (request: Request): Promise<Response> => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  const url = new URL(request.url);
  if (request.method === 'GET' && url.pathname.replace(/\/+$/, '').endsWith('/oauth/callback')) {
    return handleOAuthCallback(url);
  }
  if (request.method !== 'POST') {
    return errorResponse(new CalendarError('method_not_allowed', 'Method not allowed.', 405));
  }

  try {
    const userId = await authenticatedUserId(request);
    const raw = await request.text();
    if (raw.length > MAX_BODY_BYTES) throw new CalendarError('payload_too_large', 'Request is too large.', 413);
    let body: unknown;
    try {
      body = JSON.parse(raw || '{}');
    } catch {
      throw new CalendarError('invalid_request', 'Request body must be JSON.', 400);
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new CalendarError('invalid_request', 'Request body must be a JSON object.', 400);
    }
    return json(await dispatch(userId, body as Record<string, unknown>));
  } catch (cause) {
    if (cause instanceof CalendarError) return errorResponse(cause);
    console.error('[calendar-integration] unexpected failure', cause instanceof Error ? cause.name : 'unknown');
    return errorResponse(new CalendarError('unexpected_error', 'Calendar operation failed. Please try again.', 500));
  }
});
