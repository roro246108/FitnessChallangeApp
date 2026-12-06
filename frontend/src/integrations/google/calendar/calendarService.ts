import { Platform } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { supabase } from '../../../services/supabase/supabaseClient';

export type CalendarSourceType = 'goal' | 'challenge';
export interface CalendarEventDraft {
  title: string;
  description: string;
  startAt: string;
  endAt: string;
  reminderMinutes: number;
}
export interface CalendarEventPayload {
  summary?: string;
  description?: string;
  start?: { dateTime?: string };
  end?: { dateTime?: string };
  reminders?: { overrides?: { minutes?: number }[] };
}

export type CalendarSyncStatus = 'synced' | 'failed' | 'pending' | 'deleted' | null;

async function invoke(action: string, payload: Record<string, unknown> = {}) {
  const { data, error } = await supabase.functions.invoke(`calendar?action=${encodeURIComponent(action)}`, { body: { ...payload, action } });
  if (error) {
    const message = typeof data?.error === 'string' ? data.error : error.message;
    throw new Error(message || 'Google Calendar is unavailable. Try again.');
  }
  if (data?.error) throw new Error(String(data.error));
  return data as Record<string, unknown>;
}

export async function connectGoogleCalendar(): Promise<void> {
  const appRedirectUrl = Platform.OS === 'web'
    ? window.location.origin
    : 'movewell://calendar-callback';
  const result = await invoke('start', { appRedirectUrl });
  const authorizationUrl = String(result.authorizationUrl ?? '');
  if (!authorizationUrl.startsWith('https://accounts.google.com/')) throw new Error('Calendar authorization URL was invalid.');
  const browser = await WebBrowser.openAuthSessionAsync(authorizationUrl, appRedirectUrl);
  if (browser.type !== 'success' || !browser.url.includes('calendar=connected')) {
    if (browser.type === 'cancel' || browser.type === 'dismiss') throw new Error('Google Calendar connection was cancelled.');
    throw new Error('Google Calendar connection did not finish. Check the OAuth redirect configuration and retry.');
  }
}

export async function getCalendarStatus(sourceType: CalendarSourceType, sourceId: string) {
  const data = await invoke('status', { sourceType, sourceId });
  return {
    connected: data.connected === true,
    email: typeof data.email === 'string' ? data.email : null,
    event: (data.event as CalendarEventPayload | null) ?? null,
    syncStatus: (typeof data.syncStatus === 'string' ? data.syncStatus : null) as CalendarSyncStatus,
  };
}

export async function saveCalendarEvent(sourceType: CalendarSourceType, sourceId: string, draft: CalendarEventDraft, existing: boolean) {
  await invoke(existing ? 'update' : 'create', { sourceType, sourceId, ...draft });
}

export async function deleteCalendarEvent(sourceType: CalendarSourceType, sourceId: string) {
  await invoke('delete', { sourceType, sourceId });
}

export async function disconnectGoogleCalendar() {
  await invoke('disconnect');
}
