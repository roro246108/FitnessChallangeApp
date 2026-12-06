export const CALENDAR_EVENT_DURATIONS_MINUTES = [15, 30, 45, 60] as const;
export const CALENDAR_EVENT_REMINDERS_MINUTES = [0, 5, 10, 30, 60] as const;

export interface CalendarEventInput {
  title: string;
  startAt: Date;
  durationMinutes: number;
  reminderMinutes: number;
}

export function validateCalendarEventInput(input: CalendarEventInput): string | null {
  if (!input.title.trim()) return 'A reminder title is required.';
  if (!Number.isFinite(input.startAt.getTime())) return 'Choose a valid event date and time.';
  if (!CALENDAR_EVENT_DURATIONS_MINUTES.includes(input.durationMinutes as (typeof CALENDAR_EVENT_DURATIONS_MINUTES)[number])) return 'Choose a supported event duration.';
  if (!CALENDAR_EVENT_REMINDERS_MINUTES.includes(input.reminderMinutes as (typeof CALENDAR_EVENT_REMINDERS_MINUTES)[number])) return 'Choose a supported reminder time.';
  return null;
}
