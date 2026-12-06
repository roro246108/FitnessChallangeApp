import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import {
  FunctionsFetchError,
  FunctionsHttpError,
  FunctionsRelayError,
} from '@supabase/supabase-js';
import { supabase } from '../supabase/supabaseClient';
import {
  CalendarServiceError,
  type CalendarConnectionStatus,
  type CalendarEvent,
  type CalendarEventDraft,
  type CalendarSourceType,
  type CalendarSyncRecord,
  type CalendarSyncResult,
} from '../../models/CalendarEventModel';
import type { CalendarListOptions, CalendarService } from './calendarService';

/**
 * Google implementation of CalendarService.
 *
 * Every call goes to the `calendar-integration` Supabase Edge Function with the
 * user's Supabase session (added automatically by supabase.functions.invoke).
 * This file never sees Google tokens or the Google client secret, and never
 * calls the Google Calendar API directly.
 */

const FUNCTION_NAME = 'calendar-integration';
const GOOGLE_AUTH_ORIGIN = 'https://accounts.google.com';
const WEB_CALLBACK_MESSAGE = 'movewell.calendar.oauth.callback';

/** Native deep link or same-origin callback path in the current Expo Web origin. */
export const CALENDAR_CALLBACK_URL = Linking.createURL('calendar/callback');

const CALLBACK_MESSAGES: Record<string, string> = {
  access_denied: 'Google Calendar access was not granted.',
  scope_denied: 'Calendar permission was not granted. Allow access to your calendar events to continue.',
  expired_state: 'The connection request expired. Please try again.',
  invalid_state: 'The connection request was invalid or already used. Please try again.',
  invalid_callback: 'Google returned an incomplete response. Please try again.',
  authorization_failed: 'Google Calendar authorization failed. Please try again.',
  identity_verification_failed: 'Google could not verify the calendar account email. No connection was saved.',
  connection_failed: 'Google Calendar could not be connected. Please try again.',
};

const CALLBACK_CODES = new Set(Object.keys(CALLBACK_MESSAGES));

/** A web callback runs in the popup and returns only the server result to its same-origin opener. */
function completeWebCalendarCallback(): void {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || !window.opener) return;
  try {
    const current = new URL(window.location.href);
    const expected = new URL(CALENDAR_CALLBACK_URL);
    if (current.origin !== expected.origin || current.pathname !== expected.pathname) return;
    window.opener.postMessage(
      { type: WEB_CALLBACK_MESSAGE, callbackUrl: current.toString() },
      current.origin,
    );
    window.close();
  } catch {
    // A normal app page or malformed URL should not affect the main app session.
  }
}

completeWebCalendarCallback();

function openWebCalendarPopup(): Window {
  if (typeof window === 'undefined') throw new CalendarServiceError('unsupported_platform', 'Calendar sign-in is unavailable in this browser.');
  const popup = window.open('about:blank', 'MoveWellGoogleCalendar', 'popup,width=500,height=650');
  if (!popup) throw new CalendarServiceError('popup_blocked', 'Allow popups for this site to connect Google Calendar.');
  return popup;
}

function openWebCalendarAuthSession(
  popup: Window,
  authorizationUrl: string,
  callbackUrl: string,
): Promise<string> {
  const expected = new URL(callbackUrl);
  return new Promise((resolve, reject) => {
    let settled = false;
    const cleanup = (closePopup: boolean) => {
      if (settled) return;
      settled = true;
      window.removeEventListener('message', onMessage);
      window.clearInterval(closeCheck);
      window.clearTimeout(timeout);
      if (closePopup && !popup.closed) popup.close();
    };
    const fail = (error: CalendarServiceError) => {
      cleanup(true);
      reject(error);
    };
    const onMessage = (event: MessageEvent<unknown>) => {
      if (!event.isTrusted || event.origin !== expected.origin || event.source !== popup) return;
      if (!event.data || typeof event.data !== 'object') return;
      const data = event.data as { type?: unknown; callbackUrl?: unknown };
      if (data.type !== WEB_CALLBACK_MESSAGE || typeof data.callbackUrl !== 'string') return;
      let returned: URL;
      try { returned = new URL(data.callbackUrl); }
      catch { fail(new CalendarServiceError('invalid_response', 'Google Calendar returned an invalid callback.')); return; }
      if (returned.origin !== expected.origin || returned.pathname !== expected.pathname) {
        fail(new CalendarServiceError('invalid_response', 'Google Calendar returned an unexpected callback address.'));
        return;
      }
      const keys = [...returned.searchParams.keys()];
      const status = returned.searchParams.get('status');
      const code = returned.searchParams.get('code');
      if (keys.some((key) => key !== 'status' && key !== 'code')
        || (status !== 'connected' && status !== 'error')
        || (code !== null && !CALLBACK_CODES.has(code))) {
        fail(new CalendarServiceError('invalid_response', 'Google Calendar returned an invalid sign-in result.'));
        return;
      }
      cleanup(false);
      resolve(returned.toString());
    };
    window.addEventListener('message', onMessage);
    const closeCheck = window.setInterval(() => {
      if (popup.closed) fail(new CalendarServiceError('cancelled', 'Google Calendar connection was cancelled.'));
    }, 500);
    const timeout = window.setTimeout(() => {
      fail(new CalendarServiceError('timeout', 'Google Calendar sign-in timed out. Please try again.'));
    }, 10 * 60_000);

    try {
      popup.location.replace(authorizationUrl);
    } catch {
      fail(new CalendarServiceError('authorization_failed', 'Google Calendar sign-in could not be opened.'));
    }
  });
}

async function invoke<T>(action: string, payload: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.functions.invoke(FUNCTION_NAME, { body: { action, ...payload } });
  if (!error) return data as T;

  if (error instanceof FunctionsHttpError) {
    const response = error.context as Response;
    const body = await response.clone().json().catch(() => null) as { error?: { code?: string; message?: string } } | null;
    if (body?.error?.code && body.error.message) {
      throw new CalendarServiceError(body.error.code, body.error.message);
    }
    if (response.status === 404) {
      throw new CalendarServiceError('service_unavailable', 'Calendar service is not available yet.');
    }
    throw new CalendarServiceError('service_unavailable', 'Calendar service is unavailable. Please try again later.');
  }
  if (error instanceof FunctionsFetchError) {
    throw new CalendarServiceError('network_error', 'Network error. Check your connection and try again.');
  }
  if (error instanceof FunctionsRelayError) {
    throw new CalendarServiceError('service_unavailable', 'Calendar service is unavailable. Please try again later.');
  }
  throw new CalendarServiceError('unexpected_error', 'Calendar request failed. Please try again.');
}

export const googleCalendarService: CalendarService = {
  provider: 'google',

  async connect(): Promise<void> {
    // Open the web popup synchronously in the click handler, before awaiting the
    // Edge Function. Browsers may block a popup opened after an async request.
    const webPopup = Platform.OS === 'web' ? openWebCalendarPopup() : null;
    let result: { type: string; url?: string };
    try {
      const { authorizationUrl } = await invoke<{ authorizationUrl: string }>('connect_start', {
        redirectUrl: CALENDAR_CALLBACK_URL,
      });
      if (typeof authorizationUrl !== 'string' || !authorizationUrl.startsWith(`${GOOGLE_AUTH_ORIGIN}/`)) {
        throw new CalendarServiceError('invalid_response', 'Calendar service returned an invalid sign-in address.');
      }
      result = webPopup
        ? { type: 'success', url: await openWebCalendarAuthSession(webPopup, authorizationUrl, CALENDAR_CALLBACK_URL) }
        : await WebBrowser.openAuthSessionAsync(authorizationUrl, CALENDAR_CALLBACK_URL);
    } catch (cause) {
      if (webPopup && !webPopup.closed) webPopup.close();
      throw cause;
    }
    if (result.type !== 'success') {
      throw new CalendarServiceError('cancelled', 'Google Calendar connection was cancelled.');
    }

    const { queryParams } = Linking.parse(result.url ?? '');
    if (queryParams?.status === 'connected') return;
    const code = typeof queryParams?.code === 'string' ? queryParams.code : 'connection_failed';
    throw new CalendarServiceError(code, CALLBACK_MESSAGES[code] ?? CALLBACK_MESSAGES.connection_failed);
  },

  getConnectionStatus: () => invoke<CalendarConnectionStatus>('connection_status'),

  disconnect: () => invoke<{ disconnected: boolean; revocationConfirmed: boolean }>('disconnect'),

  upsertEvent: (event: CalendarEventDraft) => invoke<CalendarSyncResult>('event_upsert', { event }),

  async deleteEvent(sourceType: CalendarSourceType, sourceId: string): Promise<void> {
    await invoke<{ deleted: boolean }>('event_delete', { sourceType, sourceId });
  },

  async listEvents(options: CalendarListOptions): Promise<CalendarEvent[]> {
    const { events } = await invoke<{ events: CalendarEvent[] }>('events_list', {
      timeMin: options.timeMin,
      timeMax: options.timeMax,
      onlyAppEvents: options.onlyAppEvents ?? false,
    });
    return events;
  },

  async getSyncRecord(sourceType: CalendarSourceType, sourceId: string): Promise<CalendarSyncRecord | null> {
    const { item } = await invoke<{ item: CalendarSyncRecord | null }>('sync_status', { sourceType, sourceId });
    return item;
  },

  async getPendingSyncs(sourceType?: CalendarSourceType): Promise<CalendarSyncRecord[]> {
    const { items } = await invoke<{ items: CalendarSyncRecord[] }>('pending_syncs', sourceType ? { sourceType } : {});
    return items;
  },

  retrySync: (sourceType: CalendarSourceType, sourceId: string) =>
    invoke<{ retried: boolean; status: string | null }>('retry_sync', { sourceType, sourceId }),
};
