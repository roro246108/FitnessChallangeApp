// Step history window used by step challenges.
// The iPhone keeps the last 7 x 24 hours of steps. Today and the 6 days
// before it are complete inside that window. The 7th day back is only partly
// there, and saving it could replace a correct earlier total with a smaller one.
export const STEP_HISTORY_DAYS = 6;

// YYYY-MM-DD in the phone's time zone, like the rest of the app.
export function toDateKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return `${date.getFullYear()}-${month}-${day}`;
}

// Distance between two points on the Earth (haversine formula), in metres.
export interface StepDay {
  day: string;
  start: Date;
  end: Date;
}

// Today (up to now) and the 6 days before it, oldest first.
export function getStepSyncDays(now: Date): StepDay[] {
  const days: StepDay[] = [];

  for (let back = STEP_HISTORY_DAYS; back >= 0; back -= 1) {
    const start = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - back,
    );
    const nextDay = new Date(
      start.getFullYear(),
      start.getMonth(),
      start.getDate() + 1,
    );

    days.push({
      day: toDateKey(start),
      start,
      end: back === 0 ? now : nextDay,
    });
  }

  return days;
}

// 12431 -> "12,431".
export function formatWholeNumber(value: number): string {
  return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

// 850 -> "850 m", 1240 -> "1.24 km", 12400 -> "12.4 km".
export function formatDistance(meters: number): string {
  if (meters < 1000) {
    return `${Math.round(meters)} m`;
  }

  return `${(meters / 1000).toFixed(meters < 10_000 ? 2 : 1)} km`;
}

// 75 -> "1:15", 3725 -> "1:02:05".
const MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

// "Synced today, 14:30", "Synced yesterday, 09:05", "Synced 3 Dec".
export function formatLastSynced(savedAt: string | null, now: Date): string {
  if (!savedAt) {
    return 'Not synced yet';
  }

  const date = new Date(savedAt);
  const time = `${String(date.getHours()).padStart(2, '0')}:${String(
    date.getMinutes(),
  ).padStart(2, '0')}`;
  const yesterday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - 1,
  );

  if (toDateKey(date) === toDateKey(now)) {
    return `Synced today, ${time}`;
  }

  if (toDateKey(date) === toDateKey(yesterday)) {
    return `Synced yesterday, ${time}`;
  }

  return `Synced ${date.getDate()} ${MONTHS[date.getMonth()]}`;
}
