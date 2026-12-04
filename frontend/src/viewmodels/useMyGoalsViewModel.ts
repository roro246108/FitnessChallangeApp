import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { goalRepository, type GoalCategory as StoredGoalCategory, type GoalPeriod, type StoredGoal } from '../repositories/goalRepository';

export type GoalRange = GoalPeriod;
export type GoalCategory = StoredGoalCategory;
export type GoalFilter = 'All' | 'Active' | 'Done';
export const GOAL_RANGES: GoalRange[] = ['Day', 'Week', 'Month'];
export const GOAL_CATEGORIES: GoalCategory[] = ['Steps', 'Cardio', 'Strength', 'Flexibility', 'Water'];
export const GOAL_FILTERS: GoalFilter[] = ['All', 'Active', 'Done'];
export const CATEGORY_UNIT: Record<GoalCategory, string> = { Steps: 'steps', Cardio: 'min', Strength: 'reps', Flexibility: 'min', Water: 'glasses' };
const CATEGORY_STEP: Record<GoalCategory, number> = { Steps: 1000, Cardio: 10, Strength: 10, Flexibility: 5, Water: 1 };

export type Goal = StoredGoal;
export interface NewGoalInput { title: string; category: GoalCategory; target: number; period: GoalRange }
interface RangeData {
  periodLabel: string; steps: { current: number; goal: number }; change: number; compareLabel: string;
  stats: { icon: string; value: string; label: string }[];
  chart: { labels: string[]; values: number[]; goalLine: number; unitLabel: string };
}

export const RANGE_DATA: Record<GoalRange, RangeData> = {
  Day: { periodLabel: 'Steps today', steps: { current: 6240, goal: 10000 }, change: 8, compareLabel: 'vs yesterday', stats: [{ icon: '🔥', value: '420', label: 'Calories' }, { icon: '🏃', value: '1', label: 'Workouts' }, { icon: '⏱', value: '48m', label: 'Active time' }], chart: { labels: ['6a', '9a', '12p', '3p', '6p', '9p'], values: [800, 1500, 900, 1200, 1400, 440], goalLine: 1700, unitLabel: 'Steps per 3 hours' } },
  Week: { periodLabel: 'Steps this week', steps: { current: 52400, goal: 70000 }, change: 12, compareLabel: 'vs last week', stats: [{ icon: '🔥', value: '2,940', label: 'Calories' }, { icon: '🏃', value: '5', label: 'Workouts' }, { icon: '⏱', value: '5h 20m', label: 'Active time' }], chart: { labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], values: [8200, 9100, 6400, 10300, 7800, 5600, 5000], goalLine: 10000, unitLabel: 'Steps per day' } },
  Month: { periodLabel: 'Steps this month', steps: { current: 214000, goal: 300000 }, change: 5, compareLabel: 'vs last month', stats: [{ icon: '🔥', value: '12,600', label: 'Calories' }, { icon: '🏃', value: '21', label: 'Workouts' }, { icon: '⏱', value: '22h', label: 'Active time' }], chart: { labels: ['W1', 'W2', 'W3', 'W4'], values: [48000, 56000, 61000, 49000], goalLine: 75000, unitLabel: 'Steps per week' } },
};
export const STREAK = { days: 12, best: 21, last7: [true, true, true, false, true, true, true], dayLabels: ['M', 'T', 'W', 'T', 'F', 'S', 'S'] };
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

export default function useMyGoalsViewModel() {
  const [range, setRange] = useState<GoalRange>('Day');
  const [filter, setFilter] = useState<GoalFilter>('All');
  const [goals, setGoals] = useState<Goal[]>([]);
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

  useEffect(() => {
    let active = true;
    goalRepository.getAll().then((stored) => {
      if (active) setGoals(stored);
    }).catch((e: unknown) => { if (active) setError(friendly(e)); })
      .finally(() => { if (active) { setLoaded(true); setLoading(false); } });
    return () => { active = false; };
  }, []);

  const runOperation = useCallback(async (operation: () => Promise<void>) => {
    if (operationLock.current) return false;
    operationLock.current = true; setOperationBusy(true); setError(''); setMessage('');
    try { await operation(); return true; }
    catch (e) { setError(friendly(e)); return false; }
    finally { operationLock.current = false; setOperationBusy(false); }
  }, []);

  const data = RANGE_DATA[range];
  const percent = Math.min(Math.round((data.steps.current / data.steps.goal) * 100), 100);
  const rangeGoals = useMemo(() => goals.filter((g) => g.period === range), [goals, range]);
  const visibleGoals = useMemo(() => filter === 'Active' ? rangeGoals.filter((g) => g.current < g.target) : filter === 'Done' ? rangeGoals.filter((g) => g.current >= g.target) : rangeGoals, [rangeGoals, filter]);
  const completedCount = rangeGoals.filter((g) => g.current >= g.target).length;

  const addProgress = async (id: string) => {
    const goal = goals.find((g) => g.id === id);
    if (!goal || goal.current >= goal.target) { setError('This goal cannot receive more progress.'); return; }
    const nextValue = Math.min(goal.current + CATEGORY_STEP[goal.category], goal.target);
    const success = await runOperation(async () => { const updated = await goalRepository.updateProgress(id, nextValue); setGoals((current) => current.map((g) => g.id === id ? updated : g)); });
    if (success) { setMessage('Progress updated.'); if (nextValue >= goal.target) setCelebrate({ ...goal, current: nextValue, isCompleted: true }); }
  };
  const toggleComplete = async (id: string) => {
    const goal = goals.find((g) => g.id === id);
    if (!goal) { setError('Goal not found. Refresh and try again.'); return; }
    const current = goal.current >= goal.target ? 0 : goal.target;
    const success = await runOperation(async () => { const updated = await goalRepository.updateProgress(id, current); setGoals((items) => items.map((g) => g.id === id ? updated : g)); });
    if (success) { setMessage(current ? 'Goal completed.' : 'Goal reopened.'); if (current) setCelebrate({ ...goal, current, isCompleted: true }); }
  };
  const deleteGoal = async (id: string) => {
    if (!goals.some((g) => g.id === id)) { setError('Goal not found.'); return; }
    if (await runOperation(async () => { await goalRepository.remove(id); setGoals((items) => items.filter((g) => g.id !== id)); })) setMessage('Goal deleted.');
  };
  const validate = (input: NewGoalInput) => {
    if (!input.title.trim() || input.title.trim().length < 2) return 'Give your goal a name (at least 2 characters).';
    if (!GOAL_CATEGORIES.includes(input.category) || !GOAL_RANGES.includes(input.period)) return 'Choose a valid goal category and period.';
    if (!Number.isFinite(input.target) || !Number.isInteger(input.target) || input.target <= 0) return 'Enter a whole target number greater than 0.';
    return '';
  };
  const saveGoal = async (input: NewGoalInput) => {
    const invalid = validate(input); if (invalid) { setError(invalid); return false; }
    if (editing) {
      if (!goals.some((g) => g.id === editing.id)) { setError('This goal no longer exists. Refresh and try again.'); return false; }
      const data = { title: input.title.trim(), category: input.category, unit: CATEGORY_UNIT[input.category], target: input.target, current: Math.min(editing.current, input.target), period: input.period, ...datesFor(input.period) };
      const success = await runOperation(async () => { const updated = await goalRepository.update(editing.id, data); setGoals((items) => items.map((g) => g.id === editing.id ? updated : g)); });
      if (!success) return false;
    } else {
      const data = { title: input.title.trim(), category: input.category, unit: CATEGORY_UNIT[input.category], target: input.target, current: 0, period: input.period, ...datesFor(input.period) };
      const success = await runOperation(async () => { const created = await goalRepository.create(data); setGoals((items) => [created, ...items]); });
      if (!success) return false;
    }
    setRange(input.period); setFilter('All'); setMessage(editing ? 'Goal updated.' : 'Goal created.'); setFormVisible(false); setEditing(null); return true;
  };
  const refresh = useCallback(async () => {
    if (operationLock.current) return;
    setRefreshing(true); setError('');
    try { setGoals(await goalRepository.getAll()); }
    catch (e) { setError(friendly(e)); }
    finally { setLoading(false); setRefreshing(false); }
  }, []);
  return {
    range, setRange, filter, setFilter, data, percent, visibleGoals, rangeGoalsCount: rangeGoals.length, completedCount,
    addProgress, toggleComplete, deleteGoal, saveGoal, refresh, formVisible, editing, loaded, loading, refreshing, operationBusy, error, message,
    dismissFeedback: () => { setError(''); setMessage(''); },
    openForm: () => { setError(''); setEditing(null); setFormVisible(true); },
    openEdit: (goal: Goal) => { setError(''); setEditing(goal); setFormVisible(true); },
    closeForm: () => { setFormVisible(false); setEditing(null); },
    celebrate, dismissCelebrate: () => setCelebrate(null),
  };
}
