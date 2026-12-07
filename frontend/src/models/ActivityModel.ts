export interface ActivityData {
  steps: number;
  stepsGoal: number;
  calories: number;
  caloriesGoal: number;
  workoutMinutes: number;
  workoutGoal: number;
  weeklyWorkouts: number;
  weeklyWorkoutGoal: number;
  activityLabel: string;
  streak: number;
}

export interface Challenge {
  id: string;
  title: string;
  description: string;
  category: string;
  duration: number;
  day: number;
  totalDays: number;
  progress: number;
  reward: number;
  participants: string;
  icon: string;
  popular: boolean;
  imageUrl?: string | null;
  location?: { latitude: number; longitude: number; label?: string };
}

export type ChallengeCategory =
  | 'Steps'
  | 'Cardio'
  | 'Strength'
  | 'Flexibility';

export interface Achievement {
  id: string;
  icon: string;
  title: string;
}
