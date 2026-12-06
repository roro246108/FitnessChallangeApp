import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { challengeRepository } from '../repositories/challengeRepository';
import { normalizeCompletedDays } from '../domain/phase2';

export type MyChallengeFilter = 'All' | 'Active' | 'Completed' | 'Cancelled' | 'Withdrawn';
export type JoinedChallenge = { id: string; title: string; description: string; category: string; durationDays: number; participants: string; reward: number; completedDays: number; progress: number; isCompleted: boolean; state: 'active' | 'completed' | 'cancelled' | 'withdrawn' };
function friendly(error: unknown) { console.warn('My Challenges operation failed:', error); return error instanceof Error ? error.message : 'Your challenges could not be loaded. Check your connection and try again.'; }
export default function useMyChallengesViewModel() {
  const [items, setItems] = useState<JoinedChallenge[]>([]); const [filter, setFilterState] = useState<MyChallengeFilter>('All');
  const [loading, setLoading] = useState(true); const [error, setError] = useState(''); const [refreshing, setRefreshing] = useState(false); const lock = useRef(false);
  const refresh = useCallback(async () => {
    if (lock.current) return;
    lock.current = true; setRefreshing(true); setLoading(true); setError('');
    try {
      const rows = await challengeRepository.getMyChallenges();
      setItems(rows.map(({ challenge, status, completedDays }) => {
        const durationDays = Math.max(1, challenge.durationDays);
        const validDays = normalizeCompletedDays(completedDays, durationDays);
        const isCompleted = status === 'completed' || validDays.length >= durationDays;
        const state = challenge.status === 'cancelled' ? 'cancelled' : status === 'withdrawn' ? 'withdrawn' : isCompleted ? 'completed' : 'active';
        return { id: challenge.id, title: challenge.title, description: challenge.description ?? '', category: challenge.category, durationDays, participants: challenge.participantCount === null ? 'Participant total unavailable' : `${challenge.participantCount} joined`, reward: challenge.rewardPoints, completedDays: validDays.length, progress: Math.min(100, Math.round(validDays.length / durationDays * 100)), isCompleted, state };
      }));
    } catch (e) { setError(friendly(e)); }
    finally { setLoading(false); setRefreshing(false); lock.current = false; }
  }, []);
  useEffect(() => { void Promise.resolve().then(refresh); }, [refresh]);
  const setFilter = useCallback((next: MyChallengeFilter) => { if (!['All', 'Active', 'Completed', 'Cancelled', 'Withdrawn'].includes(next)) { setError('Choose a valid challenge filter.'); return; } setFilterState(next); }, []);
  const challenges = useMemo(() => items.filter((item) => filter === 'All' || item.state === filter.toLowerCase()), [items, filter]);
  const activeCount = items.filter((item) => item.state === 'active').length; const completedCount = items.filter((item) => item.state === 'completed').length;
  return { filter, setFilter, challenges, activeCount, completedCount, totalCount: items.length, loading, refreshing, error, dismissError: () => setError(''), refresh };
}
