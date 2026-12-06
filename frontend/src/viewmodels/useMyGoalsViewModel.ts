import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { goalRepository, type GoalCategory as StoredGoalCategory, type StoredGoal } from '../repositories/goalRepository';
import { validateGoalInput } from '../domain/phase2';
import { CATEGORY_UNIT, GOAL_CATEGORIES, GOAL_FILTERS, GOAL_RANGES, MANUAL_PROGRESS_AMOUNT, getGoalDateState, isValidGoalDateRange, type GoalDateState, type GoalFilter, type GoalPeriod, type NewGoalInput } from '../domain/goals';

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

  useEffect(() => {
    let active = true;
    goalRepository.getAll().then((stored) => {
      if (active) setGoals(stored);
    }).catch((e: unknown) => { if (active) setError(friendly(e)); })
      .finally(() => { if (active) { setLoaded(true); setLoading(false); } });
    return () => { active = false; };
  }, []);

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
    if (await runOperation(async () => { await goalRepository.remove(id); setGoals((items) => items.filter((g) => g.id !== id)); })) setMessage('Goal deleted.');
  };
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
    try { setGoals(await goalRepository.getAll()); }
    catch (e) { setError(friendly(e)); }
    finally { setLoading(false); setRefreshing(false); }
  }, []);
  return {
    range, setRange, filter, setFilter, visibleGoals, rangeGoalsCount: rangeGoals.length, completedCount, statusFor,
    addProgress, deleteGoal, saveGoal, refresh, formVisible, editing, loaded, loading, refreshing, operationBusy, error, message,
    dismissFeedback: () => { setError(''); setMessage(''); },
    openForm: () => { setError(''); setEditing(null); setFormVisible(true); },
    openEdit: (goal: Goal) => { setError(''); setEditing(goal); setFormVisible(true); },
    closeForm: () => { setFormVisible(false); setEditing(null); },
    celebrate, dismissCelebrate: () => setCelebrate(null),
  };
}
