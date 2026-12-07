export function utcDateKey(date: Date = new Date()): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
}

function dateFromKey(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return date;
}

export function challengeElapsedUtcDays(startDate: string | null, today: string, durationDays: number): number {
  const start = startDate ? dateFromKey(startDate) : null;
  const current = dateFromKey(today);
  if (!start || !current || !Number.isSafeInteger(durationDays) || durationDays < 1) return 0;
  const daysSinceStart = Math.floor((current.getTime() - start.getTime()) / 86_400_000) + 1;
  return Math.max(0, Math.min(durationDays, daysSinceStart));
}

/**
 * The status the app should act on. The admin sets the stored status, but the dates also count:
 * an "upcoming" challenge whose start date has arrived is running, and an "active" one whose
 * end date has passed is over.
 */
export function effectiveChallengeStatus(status: string, startDate: string | null, endDate: string | null, today: string = utcDateKey()): string {
  if (status === 'cancelled' || status === 'completed') return status;
  if (endDate && endDate < today) return 'completed';
  if (status === 'upcoming' && startDate && startDate <= today) return 'active';
  return status;
}

export function isChallengeDayEligible(startDate: string | null, dayNumber: number, today: string, durationDays: number): boolean {
  return Number.isSafeInteger(dayNumber)
    && dayNumber >= 1
    && dayNumber <= durationDays
    && dayNumber <= challengeElapsedUtcDays(startDate, today, durationDays);
}
