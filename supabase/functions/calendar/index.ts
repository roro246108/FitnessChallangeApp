import { createClient } from 'npm:@supabase/supabase-js@2';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const CLIENT_ID = Deno.env.get('GOOGLE_CALENDAR_CLIENT_ID')!;
const CLIENT_SECRET = Deno.env.get('GOOGLE_CALENDAR_CLIENT_SECRET')!;
const GOOGLE_REDIRECT = Deno.env.get('GOOGLE_CALENDAR_REDIRECT_URI')!;
const ENCRYPTION_KEY = Deno.env.get('CALENDAR_TOKEN_ENCRYPTION_KEY')!;
const supabaseAdmin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
const scopes = ['https://www.googleapis.com/auth/calendar.events'];
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info, x-supabase-api-version', 'access-control-allow-methods': 'POST, GET, OPTIONS' } });
const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromB64 = (value: string) => Uint8Array.from(atob(value), (character) => character.charCodeAt(0));

async function key() {
  const raw = fromB64(ENCRYPTION_KEY);
  if (raw.length !== 32) throw new Error('Calendar token encryption key must be a base64 encoded 32-byte key.');
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
async function encrypt(value: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(), new TextEncoder().encode(value));
  return `${b64(iv)}.${b64(new Uint8Array(ciphertext))}`;
}
async function decrypt(value: string) {
  const [iv, ciphertext] = value.split('.');
  const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(iv) }, await key(), fromB64(ciphertext));
  return new TextDecoder().decode(plaintext);
}
async function hash(value: string) {
  return b64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))));
}
function randomToken(size = 32) { return b64(crypto.getRandomValues(new Uint8Array(size))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', ''); }
async function authenticate(request: Request) {
  const authorization = request.headers.get('authorization') ?? '';
  const token = authorization.replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const { data } = await supabaseAdmin.auth.getUser(token);
  return data.user ?? null;
}
async function exchangeToken(parameters: URLSearchParams) {
  const response = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: parameters });
  const result = await response.json();
  if (!response.ok) throw new Error('Google Calendar authorization failed. Reconnect your account and try again.');
  return result as { access_token: string; refresh_token?: string; expires_in: number };
}
async function userToken(userId: string) {
  const { data, error } = await supabaseAdmin.from('calendar_connections').select('encrypted_access_token,encrypted_refresh_token,access_token_expires_at').eq('user_id', userId).maybeSingle();
  if (error || !data) throw new Error('Connect Google Calendar before managing reminders.');
  const expired = !data.encrypted_access_token || !data.access_token_expires_at || new Date(data.access_token_expires_at).getTime() <= Date.now() + 60_000;
  if (!expired) return decrypt(data.encrypted_access_token);
  const refreshToken = await decrypt(data.encrypted_refresh_token);
  const token = await exchangeToken(new URLSearchParams({ client_id: CLIENT_ID, client_secret: CLIENT_SECRET, refresh_token: refreshToken, grant_type: 'refresh_token' }));
  const expiresAt = new Date(Date.now() + token.expires_in * 1000).toISOString();
  const { error: updateError } = await supabaseAdmin.from('calendar_connections').update({ encrypted_access_token: await encrypt(token.access_token), access_token_expires_at: expiresAt, last_refreshed_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq('user_id', userId);
  if (updateError) throw new Error('Google Calendar access could not be refreshed. Reconnect and try again.');
  return token.access_token;
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return json(200, { ok: true });
  const endpoint = new URL(request.url);
  if (endpoint.searchParams.get('action') === 'callback') {
    const code = endpoint.searchParams.get('code');
    const state = endpoint.searchParams.get('state');
    if (!code || !state) return json(400, { error: 'Google authorization was incomplete.' });
    const stateHash = await hash(state);
    // Consume the short-lived state atomically before exchanging the code so a
    // callback replay cannot reuse it.
    const { data: stateRow, error: stateError } = await supabaseAdmin.from('calendar_oauth_states').delete()
      .eq('state_hash', stateHash).gt('expires_at', new Date().toISOString()).select('*').maybeSingle();
    if (stateError || !stateRow?.user_id) return json(400, { error: 'This Calendar authorization expired. Start again in the app.' });
    try {
      const verifier = await decrypt(stateRow.encrypted_code_verifier);
      const token = await exchangeToken(new URLSearchParams({ code, client_id: CLIENT_ID, client_secret: CLIENT_SECRET, redirect_uri: GOOGLE_REDIRECT, grant_type: 'authorization_code', code_verifier: verifier }));
      const prior = await supabaseAdmin.from('calendar_connections').select('encrypted_refresh_token').eq('user_id', stateRow.user_id).maybeSingle();
      const refreshToken = token.refresh_token ? await encrypt(token.refresh_token) : prior.data?.encrypted_refresh_token;
      if (!refreshToken) throw new Error('Google did not return Calendar refresh authorization. Reconnect and approve ongoing access.');
      const { error } = await supabaseAdmin.from('calendar_connections').upsert({ user_id: stateRow.user_id, provider: 'google', encrypted_refresh_token: refreshToken, encrypted_access_token: await encrypt(token.access_token), access_token_expires_at: new Date(Date.now() + token.expires_in * 1000).toISOString(), scopes, connected_at: new Date().toISOString(), last_refreshed_at: new Date().toISOString(), updated_at: new Date().toISOString() });
      if (error) throw new Error('Google Calendar connection could not be saved securely.');
      const returnUrl = new URL(stateRow.app_redirect_url); returnUrl.searchParams.set('calendar', 'connected');
      return Response.redirect(returnUrl.toString(), 302);
    } catch (error) {
      const returnUrl = new URL(stateRow.app_redirect_url); returnUrl.searchParams.set('calendar', 'error');
      return Response.redirect(returnUrl.toString(), 302);
    }
  }

  const user = await authenticate(request);
  if (!user) return json(401, { error: 'Sign in to manage Google Calendar reminders.' });
  try {
    const input = request.method === 'GET' ? {} : await request.json();
    const action = endpoint.searchParams.get('action') ?? input.action;
    if (action === 'start') {
      const appRedirectUrl = String(input.appRedirectUrl ?? 'movewell://calendar-callback');
      const validNativeRedirect = appRedirectUrl === 'movewell://calendar-callback';
      let validWebRedirect = false;
      try {
        const redirect = new URL(appRedirectUrl);
        const allowedOrigins = (Deno.env.get('CALENDAR_APP_WEB_ORIGINS') ?? '').split(',').map((item) => item.trim()).filter(Boolean);
        const localDevelopment = redirect.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(redirect.hostname);
        validWebRedirect = localDevelopment || (redirect.protocol === 'https:' && allowedOrigins.includes(redirect.origin));
      } catch { /* reject malformed redirect */ }
      if (!validNativeRedirect && !validWebRedirect) return json(400, { error: 'The Calendar return URL is not allowed for this app.' });
      const state = randomToken(); const verifier = randomToken(48); const challenge = b64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
      const { error } = await supabaseAdmin.from('calendar_oauth_states').insert({ state_hash: await hash(state), user_id: user.id, app_redirect_url: appRedirectUrl, encrypted_code_verifier: await encrypt(verifier), expires_at: new Date(Date.now() + 10 * 60_000).toISOString() });
      if (error) throw new Error('Calendar authorization could not be started. Try again.');
      const auth = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      auth.search = new URLSearchParams({ client_id: CLIENT_ID, redirect_uri: GOOGLE_REDIRECT, response_type: 'code', scope: scopes.join(' '), access_type: 'offline', prompt: 'consent', state, code_challenge: challenge, code_challenge_method: 'S256' }).toString();
      return json(200, { authorizationUrl: auth.toString() });
    }
    if (action === 'disconnect') {
      const { data, error: connectionReadError } = await supabaseAdmin.from('calendar_connections').select('encrypted_refresh_token').eq('user_id', user.id).maybeSingle();
      if (connectionReadError) throw new Error('Google Calendar connection could not be checked. Retry disconnecting.');
      if (data?.encrypted_refresh_token) {
        const refresh = await decrypt(data.encrypted_refresh_token);
        const response = await fetch('https://oauth2.googleapis.com/revoke', {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ token: refresh }),
        });
        if (!response.ok) throw new Error('Google did not confirm Calendar token revocation. Retry disconnecting.');
      }
      const { error: connectionError } = await supabaseAdmin.from('calendar_connections').delete().eq('user_id', user.id);
      if (connectionError) throw new Error('Google Calendar credentials could not be removed. Retry disconnecting.');
      const { error: stateError } = await supabaseAdmin.from('calendar_oauth_states').delete().eq('user_id', user.id);
      if (stateError) throw new Error('Pending Calendar authorization could not be cleared. Retry disconnecting.');
      return json(200, { ok: true });
    }
    if (action === 'status') {
      const { data, error: connectionError } = await supabaseAdmin.from('calendar_connections').select('google_email,connected_at').eq('user_id', user.id).maybeSingle();
      if (connectionError) throw new Error('Google Calendar status could not be loaded. Retry.');
      let event = null;
      if (input.sourceType && input.sourceId) {
        const { data: association, error: associationError } = await supabaseAdmin.from('calendar_event_sync').select('google_event_id,sync_status,event_payload').eq('user_id', user.id).eq('source_type', input.sourceType).eq('source_id', input.sourceId).maybeSingle();
        if (associationError) throw new Error('Calendar reminder status could not be loaded. Retry.');
        if (association?.sync_status !== 'deleted') event = association?.event_payload ?? null;
        return json(200, { connected: !!data, email: data?.google_email ?? null, event, syncStatus: association?.sync_status ?? null });
      }
      return json(200, { connected: !!data, email: data?.google_email ?? null, event, syncStatus: null });
    }
    const sourceType = input.sourceType as string;
    const sourceId = input.sourceId as string;
    if (!['goal', 'challenge'].includes(sourceType) || !sourceId) return json(400, { error: 'A valid goal or challenge association is required.' });
    if (sourceType === 'goal') {
      const { data: goal, error: goalError } = await supabaseAdmin.from('goals').select('id').eq('id', sourceId).eq('user_id', user.id).maybeSingle();
      if (goalError) throw new Error('Goal ownership could not be checked. Retry.');
      if (!goal) return json(404, { error: 'That goal is not available to your account.' });
    } else {
      const { data: challenge, error: challengeError } = await supabaseAdmin.from('challenges').select('id').eq('id', sourceId).maybeSingle();
      if (challengeError) throw new Error('Challenge availability could not be checked. Retry.');
      if (!challenge) return json(404, { error: 'That challenge is not available.' });
      const { data: participation, error: participationError } = await supabaseAdmin.from('challenge_participants')
        .select('status').eq('challenge_id', sourceId).eq('user_id', user.id).in('status', ['joined', 'completed']).maybeSingle();
      if (participationError) throw new Error('Challenge access could not be checked. Retry.');
      if (!participation) {
        // A participant who withdrew must still be able to remove their own
        // previously-created Google event, but cannot create or edit one.
        const { data: association, error: associationError } = await supabaseAdmin.from('calendar_event_sync').select('google_event_id')
          .eq('user_id', user.id).eq('source_type', sourceType).eq('source_id', sourceId).maybeSingle();
        if (associationError) throw new Error('Challenge reminder access could not be checked. Retry.');
        if (action !== 'delete' || !association) return json(404, { error: 'That challenge is not available to your account.' });
      }
    }
    const accessToken = await userToken(user.id);
    const existing = await supabaseAdmin.from('calendar_event_sync').select('google_calendar_id,google_event_id,sync_status').eq('user_id', user.id).eq('source_type', sourceType).eq('source_id', sourceId).maybeSingle();
    if (existing.error) throw existing.error;
    const calendarId = encodeURIComponent(existing.data?.google_calendar_id ?? 'primary');
    const storedEventId = existing.data?.sync_status === 'deleted' ? null : existing.data?.google_event_id;
    const eventUrl = `https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events${storedEventId ? `/${encodeURIComponent(storedEventId)}` : ''}`;
    if (action === 'delete') {
      if (storedEventId) {
        const response = await fetch(eventUrl, { method: 'DELETE', headers: { authorization: `Bearer ${accessToken}` } });
        if (!response.ok && response.status !== 404) throw new Error('The Google Calendar reminder could not be deleted. Retry or reconnect Calendar.');
      }
      const { error: associationError } = await supabaseAdmin.from('calendar_event_sync').upsert({ user_id: user.id, source_type: sourceType, source_id: sourceId, google_calendar_id: 'primary', google_event_id: storedEventId ?? existing.data?.google_event_id ?? 'deleted', sync_operation: 'delete', sync_status: 'deleted', event_payload: {}, attempt_count: 0, updated_at: new Date().toISOString() });
      if (associationError) throw new Error('The Google event was deleted, but its local association did not update. Retry to finish cleanup.');
      return json(200, { ok: true });
    }
    if (!['create', 'update'].includes(action)) return json(400, { error: 'Unsupported Calendar operation.' });
    const startAt = new Date(input.startAt); const endAt = new Date(input.endAt);
    if (!input.title || !Number.isFinite(startAt.getTime()) || !Number.isFinite(endAt.getTime()) || endAt <= startAt || endAt.getTime() - startAt.getTime() > 24 * 60 * 60_000) return json(400, { error: 'Choose a valid date, time, and duration for the reminder.' });
    const event = { summary: String(input.title).slice(0, 120), description: String(input.description ?? '').slice(0, 1000), start: { dateTime: startAt.toISOString() }, end: { dateTime: endAt.toISOString() }, reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: Math.max(0, Math.min(10080, Number(input.reminderMinutes) || 0)) }] } };
    const method = storedEventId ? 'PATCH' : 'POST';
    const response = await fetch(eventUrl, { method, headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' }, body: JSON.stringify(event) });
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) throw new Error('Google Calendar authorization expired or was revoked. Reconnect Calendar and retry.');
      throw new Error('Google Calendar could not save this reminder. Check your connection and retry.');
    }
    const result = await response.json();
    const { error: associationError } = await supabaseAdmin.from('calendar_event_sync').upsert({ user_id: user.id, source_type: sourceType, source_id: sourceId, google_calendar_id: 'primary', google_event_id: result.id, sync_operation: 'upsert', sync_status: 'synced', event_payload: event, attempt_count: 0, last_synced_at: new Date().toISOString(), updated_at: new Date().toISOString() });
    if (associationError) {
      if (method === 'POST' && result.id) {
        try { await fetch(`${eventUrl}/${encodeURIComponent(result.id)}`, { method: 'DELETE', headers: { authorization: `Bearer ${accessToken}` } }); }
        catch { console.error('Calendar event association rollback could not reach Google.'); }
      }
      throw new Error('The Calendar association could not be saved securely. Retry the reminder operation.');
    }
    return json(200, { ok: true, eventId: result.id });
  } catch (error) {
    console.error('Calendar operation failed:', error instanceof Error ? error.message : 'unknown error');
    return json(400, { error: error instanceof Error ? error.message : 'Google Calendar could not complete this operation.' });
  }
});
