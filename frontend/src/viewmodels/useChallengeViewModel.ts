import { useCallback, useEffect, useState } from 'react';
import type { Challenge, ChallengeTab } from '../models/challenge';
import { challengeRepository, type CloudChallenge } from '../repositories/challengeRepository';
import { getCurrentLocation } from '../services/locationService';
import type { MapCoordinate } from '../components/ChallengeMap.types';
import { calendarRepository } from '../repositories/calendarRepository';
import { buildLocalTimeRange, getDeviceTimeZone, type CalendarSyncRecord } from '../models/CalendarEventModel';
import type { CalendarEditorValues } from '../components/CalendarEventEditor';

export type DetailsTab = ChallengeTab | 'Community';
export const CHALLENGE_TABS: readonly DetailsTab[] = ['Rules', 'Details', 'Rewards', 'Community'];
const EMPTY_CHALLENGE: Challenge = { category: 'Steps', title: '', durationDays: 1, level: '', participants: 0, description: '', endsIn: { days: 0, hours: 0, minutes: 0 }, elapsedDays: 0, target: '', reward: '', rules: [], details: [], rewards: [] };
function toScreenChallenge(source: CloudChallenge): Challenge {
  const now = new Date(); const end = source.endDate ? new Date(`${source.endDate}T23:59:59`) : now; const start = source.startDate ? new Date(`${source.startDate}T00:00:00`) : now;
  const remaining = Math.max(0, end.getTime() - now.getTime());
  const rules = source.rules.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const validLocation = source.latitude !== null && source.longitude !== null && Number.isFinite(source.latitude) && Number.isFinite(source.longitude) && Math.abs(source.latitude) <= 90 && Math.abs(source.longitude) <= 180;
  return {
    category: source.category, title: source.title, description: source.description,
    imageUrl: source.imageUrl,
    startDate: source.startDate, endDate: source.endDate,
    durationDays: Math.max(1, source.durationDays), level: source.category, participants: source.participantCount,
    endsIn: { days: Math.floor(remaining / 86400000), hours: Math.floor((remaining % 86400000) / 3600000), minutes: Math.floor((remaining % 3600000) / 60000) },
    elapsedDays: Math.max(0, Math.min(source.durationDays, Math.floor((now.getTime() - start.getTime()) / 86400000) + 1)),
    target: `${source.goalValue} ${source.goalUnit}`, reward: `${source.rewardPoints} pts`, rules: rules.length ? rules : [source.description],
    details: [{ icon: 'calendar-outline', title: 'Duration', subtitle: `${source.durationDays} days` }, { icon: 'speedometer-outline', title: 'Goal', subtitle: `${source.goalValue} ${source.goalUnit}` }, { icon: 'people-outline', title: 'Participants', subtitle: `${source.participantCount} joined` }, ...(source.locationName ? [{ icon: 'location-outline' as const, title: 'Location', subtitle: source.locationName }] : [])],
    rewards: [{ icon: 'trophy-outline', title: 'Challenge reward', subtitle: `${source.rewardPoints} points` }],
    ...(validLocation ? { location: { latitude: source.latitude!, longitude: source.longitude!, label: source.locationName ?? undefined } } : {}),
  };
}
export function useChallengeViewModel(challengeId?: string) {
  const key = challengeId?.trim() ?? '';
  const [tab, setTab] = useState<DetailsTab>('Rules'); const [challenge, setChallenge] = useState(EMPTY_CHALLENGE);
  const [resolvedChallengeId, setResolvedChallengeId] = useState('');
  const [joined, setJoined] = useState(false); const [days, setDays] = useState<number[]>([]); const [loadedKey, setLoadedKey] = useState('');
  const [isCompleted, setIsCompleted] = useState(false);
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
    if (joined && isCompleted) { setError('Completed challenges cannot be withdrawn.'); return false; }
    setBusy(true); setError(''); setMessage('');
    try { if (joined) { await challengeRepository.withdraw(key); setJoined(false); setIsCompleted(false); setMessage('You have withdrawn. Your saved progress will remain if you rejoin.'); } else { await challengeRepository.join(key); setJoined(true); setIsCompleted(false); setMessage('You joined the challenge.'); } return true; }
    catch (e) { console.warn('Challenge enrollment update failed:', e); setError(e instanceof Error ? e.message : 'Your enrollment could not be updated. Try again.'); return false; }
    finally { setBusy(false); }
  }, [ready, busy, key, joined, isCompleted]);
  const toggleSaved = useCallback(async () => {
    if (!ready || busy) return false;
    setBusy(true); setError(''); setMessage('');
    try { await challengeRepository.setSaved(key, !saved); setSaved(!saved); setMessage(saved ? 'Challenge removed from saved.' : 'Challenge saved.'); return true; }
    catch (e) { console.warn('Challenge saved state update failed:', e); setError(e instanceof Error ? e.message : 'This challenge could not be saved. Please try again.'); return false; }
    finally { setBusy(false); }
  }, [ready, busy, key, saved]);
  const toggleDay = useCallback(async (day: number) => {
    if (!ready || !joined || busy || !Number.isInteger(day) || day < 1 || day > challenge.durationDays || day > challenge.elapsedDays) { setError('That progress update is not available yet.'); return; }
    const completed = !days.includes(day); setBusy(true); setError(''); setMessage('');
    try {
      await challengeRepository.setDayProgress(key, day, completed);
      const next = completed ? [...days, day].sort((a, b) => a - b) : days.filter((value) => value !== day);
      setDays(next); setIsCompleted(next.length >= challenge.durationDays); setMessage('Progress updated.');
    }
    catch (e) { console.warn('Challenge progress update failed:', e); setError(e instanceof Error ? e.message : 'Progress could not be saved. Try again.'); }
    finally { setBusy(false); }
  }, [ready, joined, busy, challenge.durationDays, challenge.elapsedDays, days, key]);
  const saveCalendarEvent = useCallback(async (values: CalendarEditorValues) => {
    if (!ready || !joined || !resolvedChallengeId || !challenge.startDate || !challenge.endDate || calendarBusy) return false;
    setCalendarBusy(true); setCalendarError('');
    try {
      const range = buildLocalTimeRange(values.date, values.startTime, values.durationMinutes, 366 * 24 * 60);
      const details = values.description.replace(/\n\nChallenge dates: .*$/s, '').trim();
      const description = `${details}\n\nChallenge dates: ${challenge.startDate} to ${challenge.endDate}`.trim();
      await calendarRepository.upsertEvent({ sourceType: 'challenge', sourceId: resolvedChallengeId, title: values.title.trim(), description, ...range, timeZone: getDeviceTimeZone() });
      setCalendarRecord(await calendarRepository.getSyncRecord('challenge', resolvedChallengeId));
      return true;
    } catch (cause) { setCalendarError(cause instanceof Error ? cause.message : 'Challenge event could not be synchronized.'); return false; }
    finally { setCalendarBusy(false); }
  }, [ready, joined, resolvedChallengeId, challenge.startDate, challenge.endDate, calendarBusy]);
  const deleteCalendarEvent = useCallback(async () => {
    if (!resolvedChallengeId || calendarBusy) return false;
    setCalendarBusy(true); setCalendarError('');
    try { await calendarRepository.deleteEvent('challenge', resolvedChallengeId); setCalendarRecord(await calendarRepository.getSyncRecord('challenge', resolvedChallengeId)); return true; }
    catch (cause) { setCalendarError(cause instanceof Error ? cause.message : 'Challenge event could not be deleted.'); return false; }
    finally { setCalendarBusy(false); }
  }, [resolvedChallengeId, calendarBusy]);
  const retryCalendarEvent = useCallback(async () => {
    if (!resolvedChallengeId || calendarBusy) return false;
    setCalendarBusy(true); setCalendarError('');
    try { await calendarRepository.retrySync('challenge', resolvedChallengeId); setCalendarRecord(await calendarRepository.getSyncRecord('challenge', resolvedChallengeId)); return true; }
    catch (cause) { setCalendarError(cause instanceof Error ? cause.message : 'Challenge event sync could not be retried.'); return false; }
    finally { setCalendarBusy(false); }
  }, [resolvedChallengeId, calendarBusy]);
  const requestCurrentLocation = useCallback(async () => {
    setLocationLoading(true); setLocationError('');
    try { setCurrentLocation(await getCurrentLocation()); }
    catch (e) { console.warn('Current location lookup failed:', e); setLocationError(e instanceof Error ? e.message : 'Your current location is unavailable. Check GPS and try again.'); }
    finally { setLocationLoading(false); }
  }, []);
  return { challenge, resolvedChallengeId, joined, isCompleted, toggleJoin, saved, toggleSaved, tab, setTab, days, toggleDay, ready, loading, busy, error, message, dismissFeedback: () => { setError(''); setMessage(''); }, refresh, currentLocation, requestCurrentLocation, locationLoading, locationError, calendarRecord, calendarBusy, calendarError, saveCalendarEvent, deleteCalendarEvent, retryCalendarEvent };
}
