import type { Workout } from './WorkoutModel';

/**
 * Shared Calendar model used by every feature (Record Workout, Home, My Challenges,
 * Goals, ...). Keep the event shape in sync with CalendarEventInput in
 * supabase/functions/calendar-integration/index.ts.
 */

/** App records that can own a calendar event. The server only enables a type once its ownership check exists. */
export type CalendarSourceType = 'workout' | 'challenge' | 'goal';

export type CalendarSyncOperation = 'upsert' | 'delete';
export type CalendarSyncStatus = 'pending' | 'synced' | 'failed' | 'deleted';

/**
 * Event sent to the server. Date-times are local wall-clock times
 * (YYYY-MM-DDTHH:MM:SS, no UTC offset) interpreted in `timeZone`, so Google
 * applies daylight-saving rules for that zone.
 */
export interface CalendarEventDraft {
  sourceType: CalendarSourceType;
  sourceId: string;
  title: string;
  description: string;
  startDateTime: string;
  endDateTime: string;
  /** IANA time zone of the device, e.g. "Africa/Cairo". */
  timeZone: string;
}

export interface CalendarConnectionStatus {
  connected: boolean;
  provider: 'google';
  email: string | null;
  connectedAt: string | null;
}

/** Result of creating/updating an event. */
export interface CalendarSyncResult {
  sourceType: CalendarSourceType;
  sourceId: string;
  googleEventId: string;
  htmlLink: string | null;
  status: 'synced';
}

/** Server-side record mapping an app record to a Google event; used for retry. */
export interface CalendarSyncRecord {
  sourceType: CalendarSourceType;
  sourceId: string;
  googleEventId: string;
  operation: CalendarSyncOperation;
  status: CalendarSyncStatus;
  attemptCount: number;
  lastError: string | null;
  lastErrorCode: string | null;
  lastAttemptAt: string | null;
  lastSyncedAt: string | null;
  event: CalendarEventDraft;
}

/** An event read back from Google Calendar. */
export interface CalendarEvent {
  googleEventId: string;
  title: string;
  description: string;
  /** RFC 3339 date-time, or YYYY-MM-DD for all-day events. */
  start: string | null;
  end: string | null;
  allDay: boolean;
  timeZone: string | null;
  htmlLink: string | null;
  /** Set only for events created by this app. */
  sourceType: CalendarSourceType | null;
  sourceId: string | null;
}

/** Error with a stable `code` so ViewModels can react (e.g. show "Connect" for `not_connected`). */
export class CalendarServiceError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
    this.name = 'CalendarServiceError';
  }
}

/** Error codes after which the user must (re)connect Google Calendar. */
export const RECONNECT_ERROR_CODES = ['not_connected', 'reauthorization_required', 'insufficient_permission'];

// ---------------------------------------------------------------------------
// Date/time helpers
// ---------------------------------------------------------------------------

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** Device IANA time zone, falling back to UTC when the runtime cannot provide one. */
export function getDeviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

/** True for a 24-hour "HH:MM" string. */
export function isValidStartTime(value: string): boolean {
  return TIME_PATTERN.test(value);
}

const pad = (value: number) => String(value).padStart(2, '0');

/**
 * Combines a YYYY-MM-DD date and HH:MM time into a local date-time, and returns
 * it plus `durationMinutes` later. Arithmetic is on wall-clock fields (via UTC),
 * so the result never depends on the device's offset.
 */
export function buildLocalTimeRange(
  date: string,
  startTime: string,
  durationMinutes: number,
  maxDurationMinutes = 24 * 60,
): { startDateTime: string; endDateTime: string } {
  const dateMatch = DATE_PATTERN.exec(date);
  const timeMatch = TIME_PATTERN.exec(startTime);
  if (!dateMatch) throw new CalendarServiceError('invalid_event', 'The workout date must be in YYYY-MM-DD format.');
  if (!timeMatch) throw new CalendarServiceError('invalid_event', 'Enter a start time in 24-hour HH:MM format.');
  if (!Number.isFinite(durationMinutes) || durationMinutes < 1 || durationMinutes > maxDurationMinutes) {
    throw new CalendarServiceError('invalid_event', `The event duration must be between 1 minute and ${Math.floor(maxDurationMinutes / 60)} hours.`);
  }

  const [year, month, day] = dateMatch.slice(1).map(Number);
  const [hours, minutes] = timeMatch.slice(1).map(Number);
  const start = Date.UTC(year, month - 1, day, hours, minutes);
  const startCheck = new Date(start);
  if (startCheck.getUTCFullYear() !== year || startCheck.getUTCMonth() !== month - 1 || startCheck.getUTCDate() !== day) {
    throw new CalendarServiceError('invalid_event', 'The workout date is not a real calendar date.');
  }

  const format = (ms: number) => {
    const d = new Date(ms);
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:00`;
  };
  return { startDateTime: format(start), endDateTime: format(start + durationMinutes * 60_000) };
}

// ---------------------------------------------------------------------------
// Workout -> Calendar event
// ---------------------------------------------------------------------------

export interface WorkoutEventOptions {
  /**
   * Required "HH:MM" start time. The workouts table stores only a date
   * (workout_date at 12:00 UTC), so the caller must supply the time.
   */
  startTime: string;
  /** Defaults to the device time zone. */
  timeZone?: string;
}

/** Converts a saved workout (it must already have its database id) into a calendar event. */
export function workoutToCalendarEvent(workout: Workout, options: WorkoutEventOptions): CalendarEventDraft {
  if (!workout.id) throw new CalendarServiceError('invalid_event', 'Save the workout before adding it to the calendar.');
  const { startDateTime, endDateTime } = buildLocalTimeRange(workout.date, options.startTime, workout.duration);
  const notes = workout.notes.trim();
  const details = [
    `Type: ${workout.type}`,
    `Duration: ${workout.duration} minutes`,
    `Effort: ${workout.effort}`,
    `Estimated calories: ${workout.calories}`,
    notes ? `Notes: ${notes}` : '',
  ].filter(Boolean).join('\n');
  const description = `${details}\n\nAdded by MoveWell`;

  return {
    sourceType: 'workout',
    sourceId: workout.id,
    title: `${workout.type} workout`,
    description,
    startDateTime,
    endDateTime,
    timeZone: options.timeZone ?? getDeviceTimeZone(),
  };
}
