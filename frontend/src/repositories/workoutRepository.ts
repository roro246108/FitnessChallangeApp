import type {
  EffortLevel,
  Workout,
  WorkoutDraft,
  WorkoutType,
} from '../models/WorkoutModel';
import { supabase } from '../services/supabase/supabaseClient';

type DatabaseEffort = 'Low' | 'Moderate' | 'High';

interface WorkoutRow {
  id: string;
  user_id: string;
  workout_type: string;
  effort_level: DatabaseEffort | null;
  duration_minutes: number;
  calories_burned: number | null;
  workout_date: string;
  start_time: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

const WORKOUT_COLUMNS =
  'id, user_id, workout_type, effort_level, duration_minutes, calories_burned, workout_date, start_time, notes, created_at, updated_at';

const effortToDatabase: Record<EffortLevel, DatabaseEffort> = {
  Easy: 'Low',
  Moderate: 'Moderate',
  Intense: 'High',
};

const effortFromDatabase: Record<DatabaseEffort, EffortLevel> = {
  Low: 'Easy',
  Moderate: 'Moderate',
  High: 'Intense',
};

function getDatabaseEffort(value: string | null): EffortLevel {
  if (value === null) return 'Moderate';
  if (!Object.prototype.hasOwnProperty.call(effortFromDatabase, value)) {
    throw new Error('A saved workout has an unsupported effort level.');
  }
  return effortFromDatabase[value as DatabaseEffort];
}

function dateToTimestamp(date: string): string {
  // Store the chosen calendar day at midday UTC so timezone conversion does
  // not move its displayed date to the preceding or following day.
  return new Date(`${date}T12:00:00.000Z`).toISOString();
}

function rowToWorkout(row: WorkoutRow): Workout {
  const workoutType = row.workout_type as WorkoutType;
  if (!['Running', 'Strength', 'Cardio', 'Yoga'].includes(workoutType)) {
    throw new Error('A saved workout has an unsupported workout type.');
  }
  return {
    id: row.id,
    type: workoutType,
    duration: row.duration_minutes,
    date: row.workout_date.slice(0, 10),
    startTime: row.start_time?.slice(0, 5) ?? null,
    notes: row.notes ?? '',
    effort: getDatabaseEffort(row.effort_level),
    calories: row.calories_burned ?? 0,
  };
}

async function requireAuthenticatedUserId(): Promise<string> {
  const { data, error } = await supabase.auth.getUser();
  if (error) {
    if (error.status === 401) {
      throw new Error('Your session expired. Please log in again.');
    }
    const message = error.message.toLowerCase();
    if (message.includes('fetch') || message.includes('network')) {
      throw new Error('Network error. Check your connection and try again.');
    }
    throw new Error('Unable to verify your account. Please try again.');
  }
  if (!data.user) {
    throw new Error('You must be logged in to manage workouts.');
  }
  return data.user.id;
}

function repositoryError(error: { code?: string; message?: string }, action: string): Error {
  if (error.code === '42501') {
    return new Error('Your account is not allowed to access this workout.');
  }
  if (error.code === '23503') {
    return new Error('Your account profile is not ready for workout records.');
  }
  if (error.code === 'PGRST116') {
    return new Error('This workout is no longer available. Refresh and try again.');
  }
  const message = error.message?.toLowerCase() ?? '';
  if (message.includes('fetch') || message.includes('network')) {
    return new Error('Network error. Check your connection and try again.');
  }
  return new Error(`Unable to ${action} workout. Please try again.`);
}

function toDatabaseValues(workout: WorkoutDraft) {
  return {
    workout_type: workout.type,
    effort_level: effortToDatabase[workout.effort],
    duration_minutes: workout.duration,
    calories_burned: workout.calories,
    workout_date: dateToTimestamp(workout.date),
    start_time: workout.startTime,
    notes: workout.notes.trim() || null,
  };
}

export const workoutRepository = {
  async fetchWorkouts(): Promise<Workout[]> {
    const userId = await requireAuthenticatedUserId();
    const { data, error } = await supabase
      .schema('public')
      .from('workouts')
      .select(WORKOUT_COLUMNS)
      .eq('user_id', userId)
      .order('workout_date', { ascending: false });

    if (error) throw repositoryError(error, 'load');
    return ((data ?? []) as WorkoutRow[]).map(rowToWorkout);
  },

  async createWorkout(workout: WorkoutDraft): Promise<Workout> {
    const userId = await requireAuthenticatedUserId();
    const { data, error } = await supabase
      .schema('public')
      .from('workouts')
      .insert({ user_id: userId, ...toDatabaseValues(workout) })
      .select(WORKOUT_COLUMNS)
      .single();

    if (error) throw repositoryError(error, 'save');
    return rowToWorkout(data as WorkoutRow);
  },

  async updateWorkout(id: string, workout: WorkoutDraft): Promise<Workout> {
    const userId = await requireAuthenticatedUserId();
    const { data, error } = await supabase
      .schema('public')
      .from('workouts')
      .update({
        ...toDatabaseValues(workout),
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .eq('user_id', userId)
      .select(WORKOUT_COLUMNS)
      .single();

    if (error) throw repositoryError(error, 'update');
    return rowToWorkout(data as WorkoutRow);
  },

  async deleteWorkout(id: string): Promise<void> {
    const userId = await requireAuthenticatedUserId();
    const { error, count } = await supabase
      .schema('public')
      .from('workouts')
      .delete({ count: 'exact' })
      .eq('id', id)
      .eq('user_id', userId);

    if (error) throw repositoryError(error, 'delete');
    if (count === 0) throw new Error('This workout is no longer available.');
  },
};
