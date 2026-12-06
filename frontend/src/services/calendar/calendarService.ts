import type {
  CalendarConnectionStatus,
  CalendarEvent,
  CalendarEventDraft,
  CalendarSourceType,
  CalendarSyncRecord,
  CalendarSyncResult,
} from '../../models/CalendarEventModel';
import { googleCalendarService } from './googleCalendarService';

export interface CalendarListOptions {
  /** RFC 3339 / ISO date-time (inclusive). */
  timeMin: string;
  /** RFC 3339 / ISO date-time (exclusive). At most 366 days after timeMin. */
  timeMax: string;
  /** Only events created by this app. */
  onlyAppEvents?: boolean;
}

/**
 * Provider-neutral calendar contract. Implementations must talk to a server
 * component (never to the provider's API directly) and must not hold provider
 * tokens on the device.
 */
export interface CalendarService {
  readonly provider: 'google';
  /** Opens the provider consent screen and resolves once the server stored the connection. */
  connect(): Promise<void>;
  getConnectionStatus(): Promise<CalendarConnectionStatus>;
  disconnect(): Promise<{ disconnected: boolean; revocationConfirmed: boolean }>;
  /** Create or update the event for a source record (idempotent, safe to retry). */
  upsertEvent(event: CalendarEventDraft): Promise<CalendarSyncResult>;
  /** Remove the event for a source record; a no-op if it was never synced. */
  deleteEvent(sourceType: CalendarSourceType, sourceId: string): Promise<void>;
  listEvents(options: CalendarListOptions): Promise<CalendarEvent[]>;
  getSyncRecord(sourceType: CalendarSourceType, sourceId: string): Promise<CalendarSyncRecord | null>;
  getPendingSyncs(sourceType?: CalendarSourceType): Promise<CalendarSyncRecord[]>;
  retrySync(sourceType: CalendarSourceType, sourceId: string): Promise<{ retried: boolean; status: string | null }>;
}

/** The active calendar provider. Swap here to support another provider later. */
export const calendarService: CalendarService = googleCalendarService;
