import { supabase } from '../services/supabase/supabaseClient';
import type { Workout } from '../models/WorkoutModel';
import { workoutRepository } from './workoutRepository';

// Error codes Supabase returns when the daily_activity table does not exist yet.
const TABLE_MISSING = ['PGRST205', '42P01'];

export interface GoalStatsSource {
  workouts: Workout[];
  // Saved step total per day (YYYY-MM-DD), from the daily_activity table.
  stepsByDay: Record<string, number>;
  // False when the steps table is not set up in Supabase.
  stepsAvailable: boolean;
}

function dateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

// Saved step totals per day between two dates (YYYY-MM-DD, inclusive).
// `available` is false when the daily_activity table is not set up yet.
export async function fetchStepsByDay(
  userId: string,
  from: string,
  to: string,
): Promise<{ stepsByDay: Record<string, number>; available: boolean }> {
  const { data, error } = await supabase
    .from('daily_activity')
    .select('day, steps')
    .eq('user_id', userId)
    .eq('source', 'pedometer')
    .gte('day', from)
    .lte('day', to);

  if (error) {
    if (TABLE_MISSING.includes(error.code ?? '')) return { stepsByDay: {}, available: false };
    console.warn('Step history load failed:', error);
    throw new Error('Your step history could not be loaded. Pull down to try again.');
  }

  const stepsByDay: Record<string, number> = {};
  for (const row of (data ?? []) as { day: string; steps: number | null }[]) {
    const day = String(row.day).slice(0, 10);
    stepsByDay[day] = (stepsByDay[day] ?? 0) + (Number(row.steps) || 0);
  }
  return { stepsByDay, available: true };
}

export const goalStatsRepository = {
  // Loads everything the My Goals summary needs: the user's workouts and the
  // step totals of the current and previous month.
  async fetchSource(): Promise<GoalStatsSource> {
    const { data: auth, error: authError } = await supabase.auth.getUser();
    if (authError || !auth.user) throw new Error('Sign in to see your activity.');

    const from = new Date();
    from.setDate(1);
    from.setMonth(from.getMonth() - 1);

    const [workouts, steps] = await Promise.all([
      workoutRepository.fetchWorkouts(),
      fetchStepsByDay(auth.user.id, dateKey(from), dateKey(new Date())),
    ]);

    return { workouts, stepsByDay: steps.stepsByDay, stepsAvailable: steps.available };
  },
};
