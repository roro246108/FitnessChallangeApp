// Rules for Steps and Distance private challenges: GPS distance maths and
// filters, the days of step history to read, and display text.

export interface GpsPoint {
  latitude: number;
  longitude: number;
  // Metres. Null when the phone does not say how accurate the point is.
  accuracy: number | null;
  // Milliseconds since 1970.
  timestamp: number;
}

export interface GpsSession {
  // The last point that was counted from. Null until a good point arrives.
  anchor: GpsPoint | null;
  // Metres per local day (YYYY-MM-DD).
  metersByDay: Record<string, number>;
}

// Points less accurate than this are ignored.
export const MAX_ACCURACY_M = 30;
// Faster than 45 km/h is not walking, running or cycling, or is a GPS error.
export const MAX_SPEED_MPS = 12.5;
// Smaller moves (or moves smaller than the points' accuracy) are GPS jitter
// while standing still. They are not lost: the distance keeps adding up
// from the same point until it is big enough.
export const MIN_MOVE_M = 8;
// The database accepts at most 50 km for one session.
export const MAX_SESSION_M = 50_000;
// The iPhone keeps the last 7 x 24 hours of steps. Today and the 6 days
// before it are complete inside that window. The 7th day back is only partly
// there, and saving it could replace a correct earlier total with a smaller one.
export const STEP_HISTORY_DAYS = 6;

const EARTH_RADIUS_M = 6_371_000;

// YYYY-MM-DD in the phone's time zone, like the rest of the app.
export function toDateKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return `${date.getFullYear()}-${month}-${day}`;
}

// Distance between two points on the Earth (haversine formula), in metres.
export function distanceBetween(a: GpsPoint, b: GpsPoint): number {
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const latitudeChange = toRadians(b.latitude - a.latitude);
  const longitudeChange = toRadians(b.longitude - a.longitude);
  const h =
    Math.sin(latitudeChange / 2) ** 2 +
    Math.cos(toRadians(a.latitude)) *
      Math.cos(toRadians(b.latitude)) *
      Math.sin(longitudeChange / 2) ** 2;

  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function createGpsSession(): GpsSession {
  return { anchor: null, metersByDay: {} };
}

export function getSessionMeters(session: GpsSession): number {
  return Object.values(session.metersByDay).reduce(
    (total, meters) => total + meters,
    0,
  );
}

// Adds one GPS point and returns the new session. The distance is counted on
// the day of the newer point, so a session after midnight is split by day.
export function addGpsPoint(session: GpsSession, point: GpsPoint): GpsSession {
  if (point.accuracy === null || point.accuracy > MAX_ACCURACY_M) {
    return session;
  }

  const { anchor } = session;

  if (!anchor) {
    return { ...session, anchor: point };
  }

  // An old or repeated point.
  if (point.timestamp <= anchor.timestamp) {
    return session;
  }

  const meters = distanceBetween(anchor, point);
  // With a weaker signal the points wander more, so a bigger move is needed.
  const minimumMove = Math.max(
    MIN_MOVE_M,
    ((anchor.accuracy ?? 0) + point.accuracy) / 2,
  );

  if (meters < minimumMove) {
    return session;
  }

  const seconds = (point.timestamp - anchor.timestamp) / 1000;

  // Too fast: start again from this point without counting the jump.
  if (meters / seconds > MAX_SPEED_MPS) {
    return { ...session, anchor: point };
  }

  const room = MAX_SESSION_M - getSessionMeters(session);
  const counted = Math.min(meters, Math.max(0, room));
  const day = toDateKey(new Date(point.timestamp));

  return {
    anchor: point,
    metersByDay: {
      ...session.metersByDay,
      [day]: (session.metersByDay[day] ?? 0) + counted,
    },
  };
}

// After a pause the next point starts fresh, so the time away is not counted.
export function pauseGpsSession(session: GpsSession): GpsSession {
  return { ...session, anchor: null };
}

export function isSessionFull(session: GpsSession): boolean {
  return getSessionMeters(session) >= MAX_SESSION_M;
}

// The whole metres to save for each day, leaving out days under 1 metre.
export function getMetersToSave(
  session: GpsSession,
): { day: string; meters: number }[] {
  return Object.entries(session.metersByDay)
    .map(([day, meters]) => ({ day, meters: Math.round(meters) }))
    .filter(({ meters }) => meters >= 1)
    .sort((a, b) => a.day.localeCompare(b.day));
}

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
export function formatElapsed(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = String(seconds % 60).padStart(2, '0');

  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}`
    : `${minutes}:${rest}`;
}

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
