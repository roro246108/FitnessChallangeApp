import { WORKOUT_IMAGE_PATHS, type WorkoutType } from '../models/WorkoutModel';
import type { GoalCategory } from './goalRepository';
import { getSupabaseConfigurationError, supabase } from '../services/supabase/supabaseClient';

export const GOAL_IMAGE_PATHS: Record<GoalCategory, string | null> = {
  Steps: 'steps.jpg',
  Cardio: 'Cardio.jpg',
  Strength: 'Strength.jpg',
  Flexibility: 'flexibility.jpg',
  Water: null,
};

function publicWorkoutPhotoUrl(path: string): string | null {
  if (getSupabaseConfigurationError()) return null;
  const { data } = supabase.storage.from('workout-photos').getPublicUrl(path);
  return data.publicUrl || null;
}

export const imageRepository = {
  getWorkoutImageUrls(): Record<WorkoutType, string | null> {
    return Object.fromEntries(
      Object.entries(WORKOUT_IMAGE_PATHS).map(([type, path]) => [type, publicWorkoutPhotoUrl(path)]),
    ) as Record<WorkoutType, string | null>;
  },

  getOnboardingImageUrl(): string | null {
    return publicWorkoutPhotoUrl('running.jpg');
  },

  getGoalImageUrls(): Record<GoalCategory, string | null> {
    return Object.fromEntries(
      Object.entries(GOAL_IMAGE_PATHS).map(([category, path]) => [
        category,
        path ? publicWorkoutPhotoUrl(path) : null,
      ]),
    ) as Record<GoalCategory, string | null>;
  },

  getPublicWorkoutPhotoUrl(path: string): string | null {
    return publicWorkoutPhotoUrl(path);
  },
};
