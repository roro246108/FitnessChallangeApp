import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  goalRepository,
  type GoalCategory as StoredGoalCategory,
  type GoalPeriod,
  type StoredGoal,
} from '../repositories/goalRepository';

import { validateGoalInput } from '../domain/phase2';

import {
  CATEGORY_UNIT,
  GOAL_CATEGORIES,
  GOAL_FILTERS,
  GOAL_RANGES,
  MANUAL_PROGRESS_AMOUNT,
  getGoalDateState,
  isValidGoalDateRange,
  type GoalDateState,
  type GoalFilter,
  type NewGoalInput,
} from '../domain/goals';

import { calendarRepository } from '../repositories/calendarRepository';

import {
  buildLocalTimeRange,
  getDeviceTimeZone,
  type CalendarSyncRecord,
} from '../models/CalendarEventModel';

import type { CalendarEditorValues } from '../components/CalendarEventEditor';

import { imageRepository } from '../repositories/imageRepository';
import { goalStatsRepository, type GoalStatsSource } from '../repositories/goalStatsRepository';
import { computeGoalStats } from '../domain/goalStats';

export type GoalRange = GoalPeriod;
export type GoalCategory = StoredGoalCategory;
export { GOAL_RANGES, GOAL_CATEGORIES };
export { CATEGORY_UNIT, GOAL_FILTERS, MANUAL_PROGRESS_AMOUNT };

export type Goal = StoredGoal;
export type { NewGoalInput };

const friendly = (error: unknown) => { console.warn('Goal operation failed:', error); return error instanceof Error ? error.message : 'Goals could not be saved. Check your connection and try again.'; };
function datesFor(period: GoalRange) {
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  if (period === 'Day') end.setDate(end.getDate());
  else if (period === 'Week') end.setDate(end.getDate() + 6);
  else { end.setMonth(end.getMonth() + 1); end.setDate(0); }
  const localKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  return { startDate: localKey(start), endDate: localKey(end) };
}
const dateKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

export default function useMyGoalsViewModel() {
  const goalImageUrls = useMemo(() => imageRepository.getGoalImageUrls(), []);
  const [range, setRange] = useState<GoalRange>('Day');
  const [filter, setFilter] = useState<GoalFilter>('All');
  const [goals, setGoals] = useState<Goal[]>([]);
  const [today, setToday] = useState(() => dateKey(new Date()));
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [operationBusy, setOperationBusy] = useState(false);
  const operationLock = useRef(false);
  const [formVisible, setFormVisible] = useState(false);
  const [editing, setEditing] = useState<Goal | null>(null);
  const [celebrate, setCelebrate] = useState<Goal | null>(null);
  const [calendarRecords, setCalendarRecords] = useState<Record<string, CalendarSyncRecord | null>>({});
  const [calendarErrors, setCalendarErrors] = useState<Record<string, string>>({});
  const [calendarBusyIds, setCalendarBusyIds] = useState<Record<string, boolean>>({});
  const [statsSource, setStatsSource] = useState<GoalStatsSource>({ workouts: [], stepsByDay: {}, stepsAvailable: true });
  const [statsError, setStatsError] = useState('');

  const loadStats = useCallback(async () => {
    try { setStatsSource(await goalStatsRepository.fetchSource()); setStatsError(''); }
    catch (e) { console.warn('Goal summary load failed:', e); setStatsError(e instanceof Error ? e.message : 'Your activity summary could not be loaded.'); }
  }, []);

  const loadCalendarRecords = useCallback(async (items: Goal[]) => {
    const results = await Promise.allSettled(items.map((goal) => calendarRepository.getSyncRecord('goal', goal.id)));
    setCalendarRecords(Object.fromEntries(results.map((result, index) => [items[index].id, result.status === 'fulfilled' ? result.value : null])));
  }, []);

  useEffect(() => {
    let active = true;
    goalRepository.getAll().then((stored) => {
      if (active) { setGoals(stored); void loadCalendarRecords(stored); }
    }).catch((e: unknown) => { if (active) setError(friendly(e)); })
      .finally(() => { if (active) { setLoaded(true); setLoading(false); } });
    void loadStats();
    return () => { active = false; };
  }, [loadCalendarRecords, loadStats]);

  useEffect(() => {
    const timer = setInterval(() => setToday(dateKey(new Date())), 60_000);
    return () => clearInterval(timer);
  }, []);

  const runOperation = useCallback(async (operation: () => Promise<void>) => {
    if (operationLock.current) return false;
    operationLock.current = true; setOperationBusy(true); setError(''); setMessage('');
    try { await operation(); return true; }
    catch (e) { setError(friendly(e)); return false; }
    finally { operationLock.current = false; setOperationBusy(false); }
  }, []);

  const statusFor = useCallback((goal: Goal): GoalDateState => getGoalDateState({
    startDate: goal.startDate, endDate: goal.endDate, current: goal.current, target: goal.target, today,
  }), [today]);
  const rangeGoals = useMemo(() => goals.filter((g) => g.period === range), [goals, range]);
  // The user's own Steps goal for the current period, if they set one.
  const stepsGoal = useMemo(() => {
    const targets = rangeGoals
      .filter((g) => g.category === 'Steps' && g.startDate <= today && (!g.endDate || g.endDate >= today))
      .map((g) => g.target);
    return targets.length ? Math.max(...targets) : null;
  }, [rangeGoals, today]);
  const data = useMemo(
    // Uses `today` so the summary moves to the new day at midnight.
    () => computeGoalStats(range, statsSource.workouts, statsSource.stepsByDay, stepsGoal, new Date(`${today}T12:00:00`)),
    [range, statsSource, stepsGoal, today],
  );
  const percent = data.percent;
  const visibleGoals = useMemo(() => filter === 'All'
    ? rangeGoals
    : rangeGoals.filter((goal) => statusFor(goal) === filter.toLowerCase()), [rangeGoals, filter, statusFor]);
  const completedCount = rangeGoals.filter((goal) => statusFor(goal) === 'completed').length;

  const addProgress = async (id: string) => {
    const goal = goals.find((g) => g.id === id);
    if (!goal || statusFor(goal) !== 'active') { setError('Progress can only be added while this goal is active.'); return; }
    const nextValue = Math.min(goal.current + MANUAL_PROGRESS_AMOUNT[goal.category], goal.target);
    const success = await runOperation(async () => { const updated = await goalRepository.updateProgress(id, nextValue); setGoals((current) => current.map((g) => g.id === id ? updated : g)); });
    if (success) { setMessage('Progress updated.'); if (nextValue >= goal.target) setCelebrate({ ...goal, current: nextValue, isCompleted: true }); }
  };
  const deleteGoal = async (id: string) => {
    if (!goals.some((g) => g.id === id)) { setError('Goal not found.'); return; }
    if (await runOperation(async () => { await goalRepository.remove(id); setGoals((items) => items.filter((g) => g.id !== id)); })) {
      setMessage('Goal deleted.');
      if (calendarRecords[id] && calendarRecords[id]?.status !== 'deleted') {
        try { await calendarRepository.deleteEvent('goal', id); setCalendarRecords((items) => ({ ...items, [id]: calendarRecords[id] ? { ...calendarRecords[id]!, operation: 'delete', status: 'deleted' } : null })); }
        catch (cause) { setCalendarErrors((items) => ({ ...items, [id]: cause instanceof Error ? cause.message : 'Goal reminder could not be deleted.' })); }
      }
    }
  };
  const saveReminder = useCallback(async (goal: Goal, values: CalendarEditorValues) => {
    if (calendarBusyIds[goal.id]) return false;
    setCalendarBusyIds((items) => ({ ...items, [goal.id]: true })); setCalendarErrors((items) => ({ ...items, [goal.id]: '' }));
    try {
      const range = buildLocalTimeRange(values.date, values.startTime, values.durationMinutes);
      await calendarRepository.upsertEvent({ sourceType: 'goal', sourceId: goal.id, title: values.title.trim(), description: values.description.trim(), ...range, timeZone: getDeviceTimeZone() });
      const record = await calendarRepository.getSyncRecord('goal', goal.id);
      setCalendarRecords((items) => ({ ...items, [goal.id]: record }));
      return true;
    } catch (cause) {
      setCalendarErrors((items) => ({ ...items, [goal.id]: cause instanceof Error ? cause.message : 'Goal reminder could not be synchronized.' }));
      try { const record = await calendarRepository.getSyncRecord('goal', goal.id); setCalendarRecords((items) => ({ ...items, [goal.id]: record })); } catch { /* retain last known status */ }
      return false;
    } finally { setCalendarBusyIds((items) => ({ ...items, [goal.id]: false })); }
  }, [calendarBusyIds]);
  const deleteReminder = useCallback(async (goalId: string) => {
    if (calendarBusyIds[goalId]) return false;
    setCalendarBusyIds((items) => ({ ...items, [goalId]: true })); setCalendarErrors((items) => ({ ...items, [goalId]: '' }));
    try {
      await calendarRepository.deleteEvent('goal', goalId);
      const record = await calendarRepository.getSyncRecord('goal', goalId);
      setCalendarRecords((items) => ({ ...items, [goalId]: record }));
      return true;
    } catch (cause) { setCalendarErrors((items) => ({ ...items, [goalId]: cause instanceof Error ? cause.message : 'Goal reminder could not be deleted.' })); return false; }
    finally { setCalendarBusyIds((items) => ({ ...items, [goalId]: false })); }
  }, [calendarBusyIds]);
  const retryReminder = useCallback(async (goalId: string) => {
    if (calendarBusyIds[goalId]) return false;
    setCalendarBusyIds((items) => ({ ...items, [goalId]: true })); setCalendarErrors((items) => ({ ...items, [goalId]: '' }));
    try { await calendarRepository.retrySync('goal', goalId); const record = await calendarRepository.getSyncRecord('goal', goalId); setCalendarRecords((items) => ({ ...items, [goalId]: record })); return true; }
    catch (cause) { setCalendarErrors((items) => ({ ...items, [goalId]: cause instanceof Error ? cause.message : 'Goal reminder sync could not be retried.' })); return false; }
    finally { setCalendarBusyIds((items) => ({ ...items, [goalId]: false })); }
  }, [calendarBusyIds]);
  const saveGoal = async (input: NewGoalInput) => {
    const invalid = validateGoalInput(input); if (invalid) { setError(invalid); return false; }
    const window = datesFor(input.period);
    if (!isValidGoalDateRange(window.startDate, window.endDate)) { setError('The goal date range is invalid. Choose a valid period and try again.'); return false; }
    if (editing) {
      if (!goals.some((g) => g.id === editing.id)) { setError('This goal no longer exists. Refresh and try again.'); return false; }
      const data = { title: input.title.trim(), category: input.category, unit: CATEGORY_UNIT[input.category], target: input.target, current: Math.min(editing.current, input.target), period: input.period, ...window };
      const success = await runOperation(async () => { const updated = await goalRepository.update(editing.id, data); setGoals((items) => items.map((g) => g.id === editing.id ? updated : g)); });
      if (!success) return false;
    } else {
      const data = { title: input.title.trim(), category: input.category, unit: CATEGORY_UNIT[input.category], target: input.target, current: 0, period: input.period, ...window };
      const success = await runOperation(async () => { const created = await goalRepository.create(data); setGoals((items) => [created, ...items]); });
      if (!success) return false;
    }
    setRange(input.period); setFilter('All'); setMessage(editing ? 'Goal updated.' : 'Goal created.'); setFormVisible(false); setEditing(null); return true;
  };
  const refresh = useCallback(async () => {
    if (operationLock.current) return;
    setRefreshing(true); setError('');
    try {
      const [stored] = await Promise.all([goalRepository.getAll(), loadStats()]);
      setGoals(stored); void loadCalendarRecords(stored);
    }
    catch (e) { setError(friendly(e)); }
    finally { setLoading(false); setRefreshing(false); }
  }, [loadCalendarRecords, loadStats]);
  return {
  range,
    setRange,
    filter,
    setFilter,
    data,
    percent,
    stepsAvailable: statsSource.stepsAvailable,
    statsError,
    visibleGoals,
    goalImageUrls,
    rangeGoalsCount: rangeGoals.length,
    completedCount,
    statusFor,
    addProgress,
    deleteGoal,
    saveGoal,
    refresh,
    formVisible,
    editing,
    loaded,
    loading,
    refreshing,
    operationBusy,
    error,
    message,
    calendarRecords,
    calendarErrors,
    calendarBusyIds,
    saveReminder,
    deleteReminder,
    retryReminder,
    dismissFeedback: () => { setError(''); setMessage(''); },
    openForm: () => { setError(''); setEditing(null); setFormVisible(true); },
    openEdit: (goal: Goal) => { setError(''); setEditing(goal); setFormVisible(true); },
    closeForm: () => { setFormVisible(false); setEditing(null); },
    celebrate, dismissCelebrate: () => setCelebrate(null),
  };
}
