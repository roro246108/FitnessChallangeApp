import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../services/supabase/supabaseClient';
import {
  getActiveLiveLocationChallenge,
  isLiveLocationTaskRunning,
  listActiveChallengeLocations,
  startLiveLocationSharing,
  stopLiveLocationSharing,
  subscribeToChallengeLocations,
  type SharedChallengeLocation,
} from '../services/supabase/liveLocationService';

export default function useLiveLocationViewModel(challengeId: string, canShare: boolean) {
  const [locations, setLocations] = useState<SharedChallengeLocation[]>([]);
  const [sharing, setSharing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const lock = useRef(false);

  const refresh = useCallback(async () => {
    if (!challengeId || !canShare) { setLocations([]); return; }
    try {
      const [next, activeChallenge, taskRunning, auth] = await Promise.all([
        listActiveChallengeLocations(challengeId), getActiveLiveLocationChallenge(), isLiveLocationTaskRunning(), supabase.auth.getUser(),
      ]);
      setLocations(next);
      setSharing(taskRunning && activeChallenge === challengeId && next.some((item) => item.userId === auth.data.user?.id));
      setError('');
    } catch (cause) {
      console.warn('Live challenge locations could not be refreshed:', cause);
      setError('Live locations could not be loaded. Check your connection and retry.');
    }
  }, [challengeId, canShare]);

  useEffect(() => {
    if (!canShare || !challengeId) {
      void Promise.resolve().then(async () => {
        setLocations([]); setSharing(false);
        if (!challengeId || await getActiveLiveLocationChallenge() !== challengeId) return;
        try { await stopLiveLocationSharing(challengeId); }
        catch (cause) { console.warn('Live sharing could not stop after challenge access changed:', cause); }
      });
      return;
    }
    const channel = subscribeToChallengeLocations(challengeId, () => { void refresh(); });
    const timer = setInterval(() => { void refresh(); }, 30_000);
    void Promise.resolve().then(refresh);
    return () => { clearInterval(timer); void channel.unsubscribe(); };
  }, [canShare, challengeId, refresh]);

  const start = useCallback(async () => {
    if (!canShare || lock.current) return false;
    lock.current = true; setBusy(true); setError(''); setMessage('');
    try {
      const previous = await getActiveLiveLocationChallenge();
      if (previous && previous !== challengeId) await stopLiveLocationSharing(previous);
      await startLiveLocationSharing(challengeId);
      setSharing(true); setMessage('Live location sharing started for joined challenge participants.');
      await refresh(); return true;
    } catch (cause) {
      console.warn('Live location sharing could not start:', cause);
      setError(cause instanceof Error ? cause.message : 'Live location sharing could not start. Try again.');
      return false;
    } finally { setBusy(false); lock.current = false; }
  }, [canShare, challengeId, refresh]);

  const stop = useCallback(async () => {
    if (lock.current) return false;
    lock.current = true; setBusy(true); setError(''); setMessage('');
    try {
      await stopLiveLocationSharing(challengeId);
      const { data } = await supabase.auth.getUser();
      setSharing(false); setLocations((items) => items.filter((item) => item.challengeId !== challengeId || item.userId !== data.user?.id));
      setMessage('Live location sharing stopped and the latest coordinate was deleted.');
      await refresh(); return true;
    } catch (cause) {
      console.warn('Live location sharing could not stop cleanly:', cause);
      setError(cause instanceof Error ? cause.message : 'Live location sharing could not be stopped. Try again.');
      return false;
    } finally { setBusy(false); lock.current = false; }
  }, [challengeId, refresh]);

  return { locations, sharing, busy, error, message, refresh, start, stop };
}
