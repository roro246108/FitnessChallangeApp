import {
  CalendarServiceError,
  RECONNECT_ERROR_CODES,
  workoutToCalendarEvent,
  type CalendarConnectionStatus,
  type CalendarEvent,
  type CalendarEventDraft,
  type CalendarSourceType,
  type CalendarSyncRecord,
  type CalendarSyncResult,
  type WorkoutEventOptions,
} from '../models/CalendarEventModel';
import type { Workout } from '../models/WorkoutModel';
import { calendarService, type CalendarListOptions } from '../services/calendar/calendarService';

/**
 * Calendar entry point for ViewModels:
 *   Screen -> ViewModel -> calendarRepository -> calendarService -> Edge Function -> Google Calendar API
 *
 * Generic methods work for any CalendarSourceType; feature helpers (workouts
 * today, challenges/goals later) build the event draft and delegate to them.
 * Errors are always CalendarServiceError with a stable `code`.
 */

function toCalendarError(cause: unknown): CalendarServiceError {
  if (cause instanceof CalendarServiceError) return cause;
  return new CalendarServiceError('unexpected_error', cause instanceof Error ? cause.message : 'Calendar request failed.');
}

async function run<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (cause) {
    throw toCalendarError(cause);
  }
}

export const calendarRepository = {
  // --- Connection -----------------------------------------------------------

  connect: (): Promise<void> => run(() => calendarService.connect()),

  getConnectionStatus: (): Promise<CalendarConnectionStatus> => run(() => calendarService.getConnectionStatus()),

  disconnect: () => run(() => calendarService.disconnect()),

  /** True when the error means the user has to connect (or reconnect) Google Calendar. */
  needsReconnect(error: unknown): boolean {
    return error instanceof CalendarServiceError && RECONNECT_ERROR_CODES.includes(error.code);
  },

  // --- Generic events (any source type) ---------------------------------------

  upsertEvent: (event: CalendarEventDraft): Promise<CalendarSyncResult> => run(() => calendarService.upsertEvent(event)),

  deleteEvent: (sourceType: CalendarSourceType, sourceId: string): Promise<void> =>
    run(() => calendarService.deleteEvent(sourceType, sourceId)),

  listEvents: (options: CalendarListOptions): Promise<CalendarEvent[]> => run(() => calendarService.listEvents(options)),

  getSyncRecord: (sourceType: CalendarSourceType, sourceId: string): Promise<CalendarSyncRecord | null> =>
    run(() => calendarService.getSyncRecord(sourceType, sourceId)),

  getPendingSyncs: (sourceType?: CalendarSourceType): Promise<CalendarSyncRecord[]> =>
    run(() => calendarService.getPendingSyncs(sourceType)),

  retrySync: (sourceType: CalendarSourceType, sourceId: string) =>
    run(() => calendarService.retrySync(sourceType, sourceId)),

  retryPendingSyncs: async (): Promise<{ total: number; succeeded: number; failed: number }> => {
    const records = await run(() => calendarService.getPendingSyncs());
    const results = await Promise.allSettled(records.map((record) =>
      run(() => calendarService.retrySync(record.sourceType, record.sourceId))));
    const succeeded = results.filter((result) => result.status === 'fulfilled').length;
    return { total: records.length, succeeded, failed: records.length - succeeded };
  },

  // --- Workouts ---------------------------------------------------------------

  /**
   * Create or update the calendar event for a saved workout. `startTime` ("HH:MM")
   * is required because workouts only store a date.
   */
  syncWorkout: (workout: Workout, options: WorkoutEventOptions): Promise<CalendarSyncResult> =>
    run(() => calendarService.upsertEvent(workoutToCalendarEvent(workout, options))),

  /** Remove a workout's event (works after the workout row has been deleted). */
  removeWorkoutEvent: (workoutId: string): Promise<void> =>
    run(() => calendarService.deleteEvent('workout', workoutId)),

  getWorkoutSyncRecord: (workoutId: string): Promise<CalendarSyncRecord | null> =>
    run(() => calendarService.getSyncRecord('workout', workoutId)),
};
