import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { challengeRepository } from '../repositories/challengeRepository';
import { calendarRepository } from '../repositories/calendarRepository';
import { buildLocalTimeRange, getDeviceTimeZone } from '../models/CalendarEventModel';

export type MyChallengeFilter = 'All' | 'Active' | 'Completed';
export type JoinedChallenge = { id: string; title: string; description: string; category: string; imageUrl: string | null; durationDays: number; participants: string; reward: number; completedDays: number; progress: number; daysLeft: number; isCompleted: boolean; startDate: string | null; endDate: string | null };
function friendly(error: unknown) { console.warn('My Challenges operation failed:', error); return error instanceof Error ? error.message : 'Your challenges could not be loaded. Check your connection and try again.'; }
export default function useMyChallengesViewModel() {
  const [items, setItems] = useState<JoinedChallenge[]>([]); const [filter, setFilterState] = useState<MyChallengeFilter>('All');
  const [loading, setLoading] = useState(true); const [error, setError] = useState(''); const [refreshing, setRefreshing] = useState(false); const lock = useRef(false);
  const [calendarStatuses, setCalendarStatuses] = useState<Record<string, string>>({});
  const refresh = useCallback(async () => {
    if (lock.current) return;
    lock.current = true; setRefreshing(true); setLoading(true); setError('');
    try {
      const rows = await challengeRepository.getMyChallenges();
      setItems(rows.map(({ challenge, status, completedDays }) => {
        const durationDays = Math.max(1, challenge.durationDays);
        const validDays = [...new Set(completedDays.filter((day) => Number.isInteger(day) && day >= 1 && day <= durationDays))];
        const isCompleted = status === 'completed' || validDays.length >= durationDays;
        return { id: challenge.id, title: challenge.title, description: challenge.description, category: challenge.category, imageUrl: challenge.imageUrl, durationDays, participants: String(challenge.participantCount), reward: challenge.rewardPoints, completedDays: validDays.length, progress: Math.min(100, Math.round(validDays.length / durationDays * 100)), daysLeft: Math.max(0, durationDays - validDays.length), isCompleted, startDate: challenge.startDate, endDate: challenge.endDate };
      }));
      const syncRecords = await Promise.allSettled(rows.map(({ challenge }) => calendarRepository.getSyncRecord('challenge', challenge.id)));
      setCalendarStatuses(Object.fromEntries(syncRecords.flatMap((result, index) => result.status === 'fulfilled' && result.value ? [[rows[index].challenge.id, result.value.status]] : [])));
    } catch (e) { setError(friendly(e)); }
    finally { setLoading(false); setRefreshing(false); lock.current = false; }
  }, []);
  useEffect(() => { void Promise.resolve().then(refresh); }, [refresh]);
  const setFilter = useCallback((next: MyChallengeFilter) => { if (!['All', 'Active', 'Completed'].includes(next)) { setError('Choose a valid challenge filter.'); return; } setFilterState(next); }, []);
  const challenges = useMemo(() => items.filter((item) => filter === 'All' || (filter === 'Active' ? !item.isCompleted : item.isCompleted)), [items, filter]);
  const addCalendarEvent = useCallback(async (challenge: JoinedChallenge) => {
    if (!challenge.startDate || !challenge.endDate) {
      setError(`Calendar event unavailable for ${challenge.title}: challenge dates are not configured.`);
      return false;
    }
    setCalendarStatuses((current) => ({ ...current, [challenge.id]: 'pending' }));
    try {
      const start = new Date(`${challenge.startDate}T00:00:00Z`);
      const end = new Date(`${challenge.endDate}T00:00:00Z`);
      const durationMinutes = Math.round((end.getTime() - start.getTime()) / 60000) + 24 * 60;
      const range = buildLocalTimeRange(challenge.startDate, '09:00', durationMinutes, 366 * 24 * 60);
      await calendarRepository.upsertEvent({ sourceType: 'challenge', sourceId: challenge.id, title: `${challenge.title} challenge`, description: `${challenge.description}\nChallenge dates: ${challenge.startDate} to ${challenge.endDate}`, ...range, timeZone: getDeviceTimeZone() });
      setCalendarStatuses((current) => ({ ...current, [challenge.id]: 'synced' }));
      return true;
    } catch (cause) {
      setCalendarStatuses((current) => ({ ...current, [challenge.id]: 'failed' }));
      setError(cause instanceof Error ? cause.message : `Could not sync ${challenge.title} to Google Calendar.`);
      return false;
    }
  }, []);
  const retryCalendarEvent = useCallback(async (challengeId: string) => {
    setCalendarStatuses((current) => ({ ...current, [challengeId]: 'pending' }));
    try {
      await calendarRepository.retrySync('challenge', challengeId);
      const record = await calendarRepository.getSyncRecord('challenge', challengeId);
      setCalendarStatuses((current) => ({ ...current, [challengeId]: record?.status ?? 'unknown' }));
      return true;
    } catch (cause) {
      setCalendarStatuses((current) => ({ ...current, [challengeId]: 'failed' }));
      setError(cause instanceof Error ? cause.message : 'Challenge calendar sync could not be retried.');
      return false;
    }
  }, []);
  const activeCount = items.filter((item) => !item.isCompleted).length; const completedCount = items.filter((item) => item.isCompleted).length;
  return { filter, setFilter, challenges, activeCount, completedCount, totalCount: items.length, loading, refreshing, error, calendarStatuses, addCalendarEvent, retryCalendarEvent, dismissError: () => setError(''), refresh };
}
