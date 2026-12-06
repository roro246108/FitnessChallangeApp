import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Challenge, ChallengeTab } from '../models/challenge';
import { challengeRepository, type CloudChallenge } from '../repositories/challengeRepository';
import { getCurrentLocation } from '../services/locationService';
import type { MapCoordinate } from '../components/ChallengeMap.types';
import { normalizeCompletedDays } from '../domain/phase2';
import { challengeElapsedUtcDays, utcDateKey } from '../domain/challengeDay';
import { calendarRepository } from '../repositories/calendarRepository';
import { buildLocalTimeRange, getDeviceTimeZone, type CalendarSyncRecord } from '../models/CalendarEventModel';
import type { CalendarEditorValues } from '../components/CalendarEventEditor';

export type DetailsTab = ChallengeTab | 'Community';
export const CHALLENGE_TABS: readonly DetailsTab[] = ['Rules', 'Details', 'Rewards', 'Community'];
function toScreenChallenge(source: CloudChallenge): Challenge {
  const now = new Date();
  const endExclusive = source.endDate ? Date.parse(`${source.endDate}T00:00:00.000Z`) + 86_400_000 : now.getTime();
  const remaining = Math.max(0, endExclusive - now.getTime());
  const rules = source.rules.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const goalLabel = source.goalValue === null ? 'Goal not specified' : `${source.goalValue}${source.goalUnit ? ` ${source.goalUnit}` : ''}`;
  const validLocation = source.latitude !== null && source.longitude !== null && Number.isFinite(source.latitude) && Number.isFinite(source.longitude) && Math.abs(source.latitude) <= 90 && Math.abs(source.longitude) <= 180;
  return {
    category: source.category, title: source.title, description: source.description,
    imageUrl: source.imageUrl,
    startDate: source.startDate, endDate: source.endDate,
    durationDays: Math.max(1, source.durationDays), level: source.category, participants: source.participantCount,
    endsIn: { days: Math.floor(remaining / 86400000), hours: Math.floor((remaining % 86400000) / 3600000), minutes: Math.floor((remaining % 3600000) / 60000) },
    elapsedDays: challengeElapsedUtcDays(source.startDate, utcDateKey(now), source.durationDays),
    target: goalLabel, reward: `${source.rewardPoints} pts`, rules: rules.length ? rules : [source.description ?? 'No additional rules provided.'],
    details: [{ icon: 'calendar-outline', title: 'Duration', subtitle: `${source.durationDays} days` }, { icon: 'speedometer-outline', title: 'Goal', subtitle: goalLabel }, { icon: 'people-outline', title: 'Participants', subtitle: source.participantCount === null ? 'Total unavailable under current privacy policy' : `${source.participantCount} joined` }, ...(source.locationName ? [{ icon: 'location-outline' as const, title: 'Location', subtitle: source.locationName }] : [])],
    rewards: [{ icon: 'trophy-outline', title: 'Challenge reward', subtitle: `${source.rewardPoints} points` }],
    ...(validLocation ? { location: { latitude: source.latitude!, longitude: source.longitude!, label: source.locationName ?? undefined } } : {}),
  };
}
export function useChallengeViewModel(challengeId?: string) {
  const key = challengeId?.trim() ?? '';
  const [tab, setTab] = useState<DetailsTab>('Rules'); const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [resolvedChallengeId, setResolvedChallengeId] = useState('');
  const [joined, setJoined] = useState(false); const [days, setDays] = useState<number[]>([]); const [loadedKey, setLoadedKey] = useState('');
  const [isCompleted, setIsCompleted] = useState(false);
const [challengeStatus, setChallengeStatus] = useState('');
const loadRequest = useRef(0);
const lastResolvedChallengeId = useRef('');
const activeKey = useRef(key);

useLayoutEffect(() => {
  activeKey.current = key;
}, [key]);

const ready = loadedKey === key && !!key;
const loading = !!key && loadedKey !== key;

const [busy, setBusy] = useState(false);
const [error, setError] = useState('');
const [message, setMessage] = useState('');
const [saved, setSaved] = useState(false);
  const [currentLocation, setCurrentLocation] = useState<MapCoordinate | null>(null); const [locationLoading, setLocationLoading] = useState(false); const [locationError, setLocationError] = useState('');
  const refresh = useCallback(async (): Promise<boolean> => {
    const requestId = ++loadRequest.current;
    setBusy(false);
    setError(''); setMessage('');
    if (!key) { setError('This challenge is unavailable.'); setResolvedChallengeId(''); setChallenge(null); setJoined(false); setDays([]); setSaved(false); setTab('Rules'); setLoadedKey(key); return false; }
    try {
      const [source, participation, isSaved] = await Promise.all([challengeRepository.getChallenge(key), challengeRepository.getParticipation(key), challengeRepository.getSaved(key)]);
      if (requestId !== loadRequest.current) return false;
      const completedDays = normalizeCompletedDays(participation?.completedDays ?? [], source.durationDays);
      if (lastResolvedChallengeId.current && lastResolvedChallengeId.current !== source.id) {
        setTab('Rules'); setCurrentLocation(null); setLocationError('');
      }
      lastResolvedChallengeId.current = source.id;
      setChallengeStatus(source.status);
      setChallenge(toScreenChallenge(source)); setResolvedChallengeId(source.id); setJoined(participation?.status === 'joined' || participation?.status === 'completed'); setIsCompleted(participation?.status === 'completed');
      setDays(completedDays); setIsCompleted(participation?.status === 'completed' || completedDays.length >= source.durationDays); setSaved(isSaved);
      return true;
    } catch (e) {
      console.warn('Challenge details load failed:', e);
      if (requestId === loadRequest.current) {
        setError(e instanceof Error ? e.message : 'Challenge information could not be loaded. Try again.');
        setResolvedChallengeId('');
        setChallenge(null);
      }
      return false;
    }
    finally { if (requestId === loadRequest.current) setLoadedKey(key); }

  const ready = loadedKey === key && !!key; const loading = !!key && loadedKey !== key; const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [message, setMessage] = useState(''); const [saved, setSaved] = useState(false);
  const [currentLocation, setCurrentLocation] = useState<MapCoordinate | null>(null); const [locationLoading, setLocationLoading] = useState(false); const [locationError, setLocationError] = useState('');
  const [calendarRecord, setCalendarRecord] = useState<CalendarSyncRecord | null>(null); const [calendarBusy, setCalendarBusy] = useState(false); const [calendarError, setCalendarError] = useState('');
  const refresh = useCallback(async () => {
    if (!key) { setError('This challenge is unavailable.'); setLoadedKey(key); return; }
    setError(''); setCalendarError('');
    try {
      const [source, participation, isSaved] = await Promise.all([challengeRepository.getChallenge(key), challengeRepository.getParticipation(key), challengeRepository.getSaved(key)]);
      const isJoined = participation?.status === 'active' || participation?.status === 'completed';
      setChallenge(toScreenChallenge(source)); setResolvedChallengeId(source.id); setJoined(isJoined); setIsCompleted(participation?.status === 'completed');
      if (isJoined) {
        try { setCalendarRecord(await calendarRepository.getSyncRecord('challenge', source.id)); }
        catch (calendarCause) { setCalendarRecord(null); setCalendarError(calendarCause instanceof Error ? calendarCause.message : 'Calendar sync status is unavailable.'); }
      } else setCalendarRecord(null);
      setDays(participation?.completedDays.filter((day) => day <= source.durationDays) ?? []); setSaved(isSaved);
    } catch (e) { console.warn('Challenge details load failed:', e); setError(e instanceof Error ? e.message : 'Challenge information could not be loaded. Try again.'); }
    finally { setLoadedKey(key); }

  }, [key]);
  useEffect(() => { void Promise.resolve().then(refresh); }, [refresh]);
  const toggleJoin = useCallback(async () => {
    if (!ready || busy) return false;
    if (challengeStatus === 'cancelled' || challengeStatus === 'completed') { setError('This challenge is no longer open for participation changes.'); return false; }
    if (joined && isCompleted) { setError('Completed challenges cannot be withdrawn.'); return false; }
    const actionKey = key;
    setBusy(true); setError(''); setMessage('');
    try { if (joined) { await challengeRepository.withdraw(actionKey); if (actionKey !== activeKey.current) return false; setJoined(false); setIsCompleted(false); setMessage('You have withdrawn. Your saved progress will remain if you rejoin.'); } else { await challengeRepository.join(actionKey); if (actionKey !== activeKey.current) return false; setJoined(true); setIsCompleted(false); setMessage('You joined the challenge.'); } return true; }
    catch (e) { console.warn('Challenge enrollment update failed:', e); if (actionKey === activeKey.current) setError(e instanceof Error ? e.message : 'Your enrollment could not be updated. Try again.'); return false; }
    finally { if (actionKey === activeKey.current) setBusy(false); }
  }, [ready, busy, key, joined, isCompleted, challengeStatus]);
  const toggleSaved = useCallback(async () => {
    if (!ready || busy) return false;
    const actionKey = key;
    setBusy(true); setError(''); setMessage('');
    try { await challengeRepository.setSaved(actionKey, !saved); if (actionKey !== activeKey.current) return false; setSaved(!saved); setMessage(saved ? 'Challenge removed from saved.' : 'Challenge saved.'); return true; }
    catch (e) { console.warn('Challenge saved state update failed:', e); if (actionKey === activeKey.current) setError(e instanceof Error ? e.message : 'This challenge could not be saved. Please try again.'); return false; }
    finally { if (actionKey === activeKey.current) setBusy(false); }
  }, [ready, busy, key, saved]);
  const toggleDay = useCallback(async (day: number) => {
    const actionKey = key;
    const currentChallenge = challenge;
    if (!ready || !currentChallenge || busy) return;
    if (!joined) { setError('Join this challenge before updating progress.'); return; }
    if (isCompleted) { setError('This challenge is already complete.'); return; }
    if (challengeStatus !== 'active') { setError('Progress is available only while this challenge is active.'); return; }
    if (!Number.isInteger(day) || day < 1 || day > currentChallenge.durationDays || day > currentChallenge.elapsedDays) {
      setError('You can only update progress for a challenge day that has started.');
      return;
    }
    const completed = !days.includes(day); setBusy(true); setError(''); setMessage('');
    try {
      await challengeRepository.setDayProgress(key, day, completed);
      if (actionKey !== activeKey.current) return;
      const next = completed ? [...days, day].sort((a, b) => a - b) : days.filter((value) => value !== day);
      const normalizedNext = normalizeCompletedDays(next, currentChallenge.durationDays);
      setDays(normalizedNext); setIsCompleted(normalizedNext.length >= currentChallenge.durationDays); setMessage('Progress updated.');
    }
    catch (e) {
      console.warn('Challenge progress update failed:', e);
      if (actionKey !== activeKey.current) return;

      const refreshed = await refresh();
      const detail =
        e instanceof Error ? e.message : 'Progress could not be saved.';

      setError(
        refreshed
          ? `The progress operation may have partially saved. The latest challenge data was reloaded. ${detail}`
          : `The progress operation may have partially saved. Refresh before retrying. ${detail}`
      );
    } finally {
      if (actionKey === activeKey.current) setBusy(false);
    }
  }, [
    ready,
    challenge,
    joined,
    isCompleted,
    challengeStatus,
    busy,
    days,
    key,
    refresh,
  ]);

  const saveCalendarEvent = useCallback(
    async (values: CalendarEditorValues) => {
      if (
        !ready ||
        !joined ||
        !resolvedChallengeId ||
        !challenge.startDate ||
        !challenge.endDate ||
        calendarBusy
      ) {
        return false;
      }

      setCalendarBusy(true);
      setCalendarError('');

      try {
        const range = buildLocalTimeRange(
          values.date,
          values.startTime,
          values.durationMinutes,
          366 * 24 * 60
        );

        const details = values.description
          .replace(/\n\nChallenge dates: .*$/s, '')
          .trim();

        const description =
          `${details}\n\nChallenge dates: ${challenge.startDate} to ${challenge.endDate}`.trim();

        await calendarRepository.upsertEvent({
          sourceType: 'challenge',
          sourceId: resolvedChallengeId,
          title: values.title.trim(),
          description,
          ...range,
          timeZone: getDeviceTimeZone(),
        });

        setCalendarRecord(
          await calendarRepository.getSyncRecord(
            'challenge',
            resolvedChallengeId
          )
        );

        return true;
      } catch (cause) {
        setCalendarError(
          cause instanceof Error
            ? cause.message
            : 'Challenge event could not be synchronized.'
        );
        return false;
      } finally {
        setCalendarBusy(false);
      }
    },
    [
      ready,
      joined,
      resolvedChallengeId,
      challenge.startDate,
      challenge.endDate,
      calendarBusy,
    ]
  );

  const deleteCalendarEvent = useCallback(async () => {
    if (!resolvedChallengeId || calendarBusy) return false;

    setCalendarBusy(true);
    setCalendarError('');

    try {
      await calendarRepository.deleteEvent(
        'challenge',
        resolvedChallengeId
      );

      setCalendarRecord(
        await calendarRepository.getSyncRecord(
          'challenge',
          resolvedChallengeId
        )
      );

      return true;
    } catch (cause) {
      setCalendarError(
        cause instanceof Error
          ? cause.message
          : 'Challenge event could not be deleted.'
      );
      return false;
    } finally {
      setCalendarBusy(false);
    }
  }, [resolvedChallengeId, calendarBusy]);

  const retryCalendarEvent = useCallback(async () => {
    if (!resolvedChallengeId || calendarBusy) return false;

    setCalendarBusy(true);
    setCalendarError('');

    try {
      await calendarRepository.retrySync(
        'challenge',
        resolvedChallengeId
      );

      setCalendarRecord(
        await calendarRepository.getSyncRecord(
          'challenge',
          resolvedChallengeId
        )
      );

      return true;
    } catch (cause) {
      setCalendarError(
        cause instanceof Error
          ? cause.message
          : 'Challenge event sync could not be retried.'
      );
      return false;
    } finally {
      setCalendarBusy(false);
    }
  }, [resolvedChallengeId, calendarBusy]);
  const requestCurrentLocation = useCallback(async () => {
    const requestKey = key;
    setLocationLoading(true); setLocationError('');
try {
      const location = await getCurrentLocation();

      if (requestKey === activeKey.current) {
        setCurrentLocation(location);
      }
    } catch (e) {
      console.warn('Current location lookup failed:', e);

      if (requestKey === activeKey.current) {
        setLocationError(
          e instanceof Error
            ? e.message
            : 'Your current location is unavailable. Check GPS and try again.'
        );
      }
    } finally {
      if (requestKey === activeKey.current) {
        setLocationLoading(false);
      }
    }
  }, [key]);

  return {
    challenge,
    resolvedChallengeId,
    challengeStatus,
    joined,
    isCompleted,
    toggleJoin,
    saved,
    toggleSaved,
    tab,
    setTab,
    days,
    toggleDay,
    ready,
    loading,
    busy,
    error,
    message,
    dismissFeedback: () => {
      setError('');
      setMessage('');
    },
    refresh,
    currentLocation,
    requestCurrentLocation,
    locationLoading,
    locationError,
    calendarRecord,
    calendarBusy,
    calendarError,
    saveCalendarEvent,
    deleteCalendarEvent,
    retryCalendarEvent,
  };

}
