import { supabase, getSupabaseConfigurationError } from '../services/supabase/supabaseClient';
import { GOAL_CATEGORIES, goalPeriodFromDatabase, goalPeriodToDatabase, validateGoalInput, type GoalCategory, type GoalPeriod } from '../domain/phase2';
import { getGoalDateState, isValidGoalDateRange } from '../domain/goals';
export type { GoalCategory, GoalPeriod };
export interface StoredGoal {
  id: string;
  title: string;
  category: GoalCategory;
  unit: string;
  target: number;
  current: number;
  period: GoalPeriod;
  startDate: string;
  endDate: string | null;
  isCompleted: boolean;
}
type GoalRow = {
  id: string; user_id: string; title: string | null; category: GoalCategory;
  target_value: number; progress_value: number; unit: string; period: string;
  start_date: string; end_date: string | null; is_completed: boolean;
};

function requireConfig() {
  const message = getSupabaseConfigurationError();
  if (message) throw new Error(message);
}
async function currentUserId() {
  requireConfig();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new Error('Sign in to access your goals.');
  return data.user.id;
}
function validDateKey(value: string | null): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}
function localTodayKey() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
function fromRow(row: GoalRow): StoredGoal | null {
  let period: GoalPeriod;
  try { period = goalPeriodFromDatabase(row.period); }
  catch { return null; }
  const target = Number(row.target_value); const current = Number(row.progress_value);
  if (!row.id || !row.title?.trim() || !GOAL_CATEGORIES.includes(row.category) || !Number.isSafeInteger(target) || target <= 0 || !Number.isSafeInteger(current) || current < 0 || current > target || !validDateKey(row.start_date) || (row.end_date !== null && !validDateKey(row.end_date)) || (row.end_date !== null && row.end_date < row.start_date)) {
    return null;
  }
  return { id: row.id, title: row.title, category: row.category, unit: row.unit,
    target, current, period,
    startDate: row.start_date, endDate: row.end_date, isCompleted: row.is_completed };
}
function toRow(goal: Omit<StoredGoal, 'id' | 'isCompleted'>, userId: string) {
  const validationError = validateGoalInput(goal);
  if (validationError) throw new Error(validationError);
  if (!Number.isSafeInteger(goal.current) || goal.current < 0 || goal.current > goal.target) throw new Error('Goal progress must be a nonnegative whole number no greater than its target.');
  if (!validDateKey(goal.startDate) || !isValidGoalDateRange(goal.startDate, goal.endDate)) throw new Error('The goal dates are invalid. Refresh the form and try again.');
  return { user_id: userId, title: goal.title.trim(), category: goal.category,
    target_value: goal.target, progress_value: goal.current, unit: goal.unit,
    period: goalPeriodToDatabase(goal.period), start_date: goal.startDate, end_date: goal.endDate,
    is_completed: goal.current >= goal.target };
}
function requiredRow(row: GoalRow): StoredGoal {
  const parsed = fromRow(row);
  if (!parsed) throw new Error('The saved goal response contains invalid fields. Refresh your goals and try again.');
  return parsed;
}
function friendly(error: unknown): Error {
  console.warn('Supabase goal operation failed:', error);
  if (error instanceof Error && /^(Sign in|Supabase is not configured|This goal|A saved goal|A goal)/.test(error.message)) return error;
  return new Error('Goals could not be saved or loaded. Check your connection and try again.');
}

export const goalRepository = {
  async getAll(): Promise<StoredGoal[]> {
    try {
      const userId = await currentUserId();
      const { data, error } = await supabase.from('goals').select('*').eq('user_id', userId).order('created_at', { ascending: false });
      if (error) throw error;
      const rows = ((data ?? []) as GoalRow[]).map(fromRow);
      const validRows = rows.filter((row): row is StoredGoal => row !== null);
      if (validRows.length !== rows.length) console.warn(`Skipped ${rows.length - validRows.length} malformed goal record(s).`);
      return validRows;
    } catch (error) { throw friendly(error); }
  },
  async create(goal: Omit<StoredGoal, 'id' | 'isCompleted'>): Promise<StoredGoal> {
    try {
      const userId = await currentUserId();
      const { data, error } = await supabase.from('goals').insert(toRow(goal, userId)).select('*').single();
      if (error) throw error;
      return requiredRow(data as GoalRow);
    } catch (error) { throw friendly(error); }
  },
  async update(id: string, goal: Omit<StoredGoal, 'id' | 'isCompleted'>): Promise<StoredGoal> {
    try {
      const userId = await currentUserId();
      const { data, error } = await supabase.from('goals').update(toRow(goal, userId)).eq('id', id).eq('user_id', userId).select('*').single();
      if (error) throw error;
      return requiredRow(data as GoalRow);
    } catch (error) { throw friendly(error); }
  },
  async updateProgress(id: string, current: number): Promise<StoredGoal> {
    try {
      const userId = await currentUserId();
      const existing = await supabase.from('goals').select('target_value,progress_value,start_date,end_date').eq('id', id).eq('user_id', userId).single();
      if (existing.error) throw existing.error;
      const state = getGoalDateState({
        startDate: existing.data.start_date,
        endDate: existing.data.end_date,
        current: Number(existing.data.progress_value),
        target: Number(existing.data.target_value),
        today: localTodayKey(),
      });
      if (state !== 'active') throw new Error('This goal cannot receive progress outside its active date window.');
      const progress = Math.max(0, Math.min(Number(existing.data.target_value), current));
      const { data, error } = await supabase.from('goals').update({ progress_value: progress, is_completed: progress >= Number(existing.data.target_value) }).eq('id', id).eq('user_id', userId).select('*').single();
      if (error) throw error;
      return requiredRow(data as GoalRow);
    } catch (error) { throw friendly(error); }
  },
  async remove(id: string): Promise<void> {
    try {
      const userId = await currentUserId();
      const { data, error } = await supabase.from('goals').delete().eq('id', id).eq('user_id', userId).select('id').maybeSingle();
      if (error) throw error;
      if (!data) throw new Error('This goal no longer exists. Refresh your goals and try again.');
    } catch (error) { throw friendly(error); }
  },
};
