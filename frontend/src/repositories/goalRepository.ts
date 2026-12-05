import { supabase, getSupabaseConfigurationError } from '../services/supabase/supabaseClient';

export type GoalCategory = 'Steps' | 'Cardio' | 'Strength' | 'Flexibility' | 'Water';
export type GoalPeriod = 'Day' | 'Week' | 'Month';
export interface StoredGoal {
  id: string;
  title: string;
  category: GoalCategory;
  unit: string;
  target: number;
  current: number;
  period: GoalPeriod;
  startDate: string;
  endDate: string;
  isCompleted: boolean;
}
type GoalRow = {
  id: string; user_id: string; title: string; category: GoalCategory;
  target_value: number; progress_value: number; unit: string; period: GoalPeriod;
  start_date: string; end_date: string; is_completed: boolean;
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
function fromRow(row: GoalRow): StoredGoal {
  const categories = ['Steps', 'Cardio', 'Strength', 'Flexibility', 'Water'];
  const periods = ['Day', 'Week', 'Month'];
  const target = Number(row.target_value); const current = Number(row.progress_value);
  if (!row.id || !row.title?.trim() || !categories.includes(row.category) || !periods.includes(row.period) || !Number.isFinite(target) || target <= 0 || !Number.isFinite(current) || current < 0) {
    throw new Error('A saved goal has invalid fields. Refresh after correcting the goal data.');
  }
  return { id: row.id, title: row.title, category: row.category, unit: row.unit,
    target, current, period: row.period,
    startDate: row.start_date, endDate: row.end_date, isCompleted: row.is_completed };
}
function toRow(goal: Omit<StoredGoal, 'id' | 'isCompleted'>, userId: string) {
  return { user_id: userId, title: goal.title.trim(), category: goal.category,
    target_value: goal.target, progress_value: goal.current, unit: goal.unit,
    period: goal.period, start_date: goal.startDate, end_date: goal.endDate,
    is_completed: goal.current >= goal.target };
}
function friendly(error: unknown): Error {
  console.warn('Supabase goal operation failed:', error);
  if (error instanceof Error && /^(Sign in|Supabase is not configured|This goal|A saved goal)/.test(error.message)) return error;
  return new Error('Goals could not be saved or loaded. Check your connection and try again.');
}

export const goalRepository = {
  async getAll(): Promise<StoredGoal[]> {
    try {
      const userId = await currentUserId();
      const { data, error } = await supabase.from('goals').select('*').eq('user_id', userId).order('created_at', { ascending: false });
      if (error) throw error;
      return ((data ?? []) as GoalRow[]).map(fromRow);
    } catch (error) { throw friendly(error); }
  },
  async create(goal: Omit<StoredGoal, 'id' | 'isCompleted'>): Promise<StoredGoal> {
    try {
      const userId = await currentUserId();
      const { data, error } = await supabase.from('goals').insert(toRow(goal, userId)).select('*').single();
      if (error) throw error;
      return fromRow(data as GoalRow);
    } catch (error) { throw friendly(error); }
  },
  async update(id: string, goal: Omit<StoredGoal, 'id' | 'isCompleted'>): Promise<StoredGoal> {
    try {
      const userId = await currentUserId();
      const { data, error } = await supabase.from('goals').update(toRow(goal, userId)).eq('id', id).eq('user_id', userId).select('*').single();
      if (error) throw error;
      return fromRow(data as GoalRow);
    } catch (error) { throw friendly(error); }
  },
  async updateProgress(id: string, current: number): Promise<StoredGoal> {
    try {
      const userId = await currentUserId();
      const existing = await supabase.from('goals').select('target_value').eq('id', id).eq('user_id', userId).single();
      if (existing.error) throw existing.error;
      const progress = Math.max(0, Math.min(Number(existing.data.target_value), current));
      const { data, error } = await supabase.from('goals').update({ progress_value: progress, is_completed: progress >= Number(existing.data.target_value) }).eq('id', id).eq('user_id', userId).select('*').single();
      if (error) throw error;
      return fromRow(data as GoalRow);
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
