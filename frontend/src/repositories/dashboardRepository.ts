import type { ActivityData, Challenge } from '../models/ActivityModel';
import { getTodayDate } from '../models/WorkoutModel';
import { challengeRepository } from './challengeRepository';
import { workoutRepository } from './workoutRepository';
import { fetchStepsByDay } from './goalStatsRepository';
import { supabase } from '../services/supabase/supabaseClient';

const DEFAULT_STEPS_GOAL = 10_000;
const DEFAULT_CALORIES_GOAL = 500;
const DEFAULT_WORKOUT_GOAL_MINUTES = 60;
const DEFAULT_WEEKLY_WORKOUT_GOAL = 5;

function dateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function startOfWeek(dateKeyValue: string): string {
  const date = new Date(`${dateKeyValue}T12:00:00`);
  const daysSinceMonday = (date.getDay() + 6) % 7;
  date.setDate(date.getDate() - daysSinceMonday);
  return dateKey(date);
}

function workoutStreak(workoutDates: Set<string>, today: string): number {
  const date = new Date(`${today}T12:00:00`);
  if (!workoutDates.has(today)) date.setDate(date.getDate() - 1);

  let streak = 0;
  while (workoutDates.has(dateKey(date))) {
    streak += 1;
    date.setDate(date.getDate() - 1);
  }
  return streak;
}

function mapChallenge(
  participation: Awaited<ReturnType<typeof challengeRepository.getMyChallenges>>[number],
): Challenge {
  const challenge = participation.challenge;
  const totalDays = Math.max(1, challenge.durationDays);
  const completedDays = Math.min(totalDays, participation.completedDays.length);

  return {
    id: challenge.id,
    title: challenge.title,
    description: challenge.description,
    category: challenge.category,
    duration: totalDays,
    day: Math.min(totalDays, completedDays + 1),
    totalDays,
    progress: Math.min(100, Math.round((completedDays / totalDays) * 100)),
    reward: challenge.rewardPoints,
    participants:
      challenge.participantCount === null
        ? 'Participant total unavailable'
        : `${challenge.participantCount} participants`,
    icon: '🏆',
    popular: false,
    ...(challenge.latitude !== null && challenge.longitude !== null
      ? {
          location: {
            latitude: challenge.latitude,
            longitude: challenge.longitude,
            ...(challenge.locationName ? { label: challenge.locationName } : {}),
          },
        }
      : {}),
  };
}

export const dashboardRepository = {
  async fetchDashboard(): Promise<{
    activity: ActivityData;
    challenges: Challenge[];
  }> {
    const today = getTodayDate();
    const { data: auth } = await supabase.auth.getUser();
    const [workouts, participations, steps] = await Promise.all([
      workoutRepository.fetchWorkouts(),
      challengeRepository.getMyChallenges(),
      auth.user
        ? fetchStepsByDay(auth.user.id, today, today).catch(() => ({ stepsByDay: {} as Record<string, number>, available: false }))
        : Promise.resolve({ stepsByDay: {} as Record<string, number>, available: false }),
    ]);

    const weekStart = startOfWeek(today);
    const todayWorkouts = workouts.filter((workout) => workout.date === today);
    const weeklyWorkouts = workouts.filter(
      (workout) => workout.date >= weekStart && workout.date <= today,
    );
    const workoutDates = new Set(workouts.map((workout) => workout.date));
    const latestTodayWorkout = todayWorkouts[0];

    const activity: ActivityData = {
      // Today's steps saved from the phone's step counter (daily_activity).
      steps: steps.stepsByDay[today] ?? 0,
      stepsGoal: DEFAULT_STEPS_GOAL,
      calories: todayWorkouts.reduce((total, workout) => total + workout.calories, 0),
      caloriesGoal: DEFAULT_CALORIES_GOAL,
      workoutMinutes: todayWorkouts.reduce((total, workout) => total + workout.duration, 0),
      workoutGoal: DEFAULT_WORKOUT_GOAL_MINUTES,
      weeklyWorkouts: weeklyWorkouts.length,
      weeklyWorkoutGoal: DEFAULT_WEEKLY_WORKOUT_GOAL,
      activityLabel: latestTodayWorkout
        ? `${latestTodayWorkout.type} - ${todayWorkouts.reduce((total, workout) => total + workout.duration, 0)} min today`
        : 'No workout logged today',
      streak: workoutStreak(workoutDates, today),
    };

    const challenges = participations
      .filter((participation) => participation.status === 'joined')
      .filter(
        (participation) =>
          !['draft', 'completed', 'cancelled'].includes(participation.challenge.status),
      )
      .map(mapChallenge);

    return { activity, challenges };
  },
};
