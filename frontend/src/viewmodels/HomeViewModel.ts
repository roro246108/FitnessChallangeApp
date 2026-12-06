import { useCallback, useEffect, useState } from 'react';
import type { ActivityData, Achievement, Challenge } from '../models/ActivityModel';
import { dashboardRepository } from '../repositories/dashboardRepository';

const EMPTY_ACTIVITY: ActivityData = {
  steps: 0,
  stepsGoal: 10000,
  calories: 0,
  caloriesGoal: 500,
  workoutMinutes: 0,
  workoutGoal: 60,
  weeklyWorkouts: 0,
  weeklyWorkoutGoal: 5,
  activityLabel: 'No workout logged today',
  streak: 0,
};

export default function useHomeViewModel() {
  const [darkMode, setDarkMode] = useState<boolean>(true);
  const [history, setHistory] = useState<string[]>(['Home']);
  const [activity, setActivity] = useState<ActivityData>(EMPTY_ACTIVITY);
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const activeScreen = history[history.length - 1];

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const dashboard = await dashboardRepository.fetchDashboard();
      setActivity(dashboard.activity);
      setChallenges(dashboard.challenges);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Your dashboard could not be loaded. Retry.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void Promise.resolve().then(refresh); }, [refresh]);

  const toggleTheme = (): void => {
    setDarkMode((current) => !current);
  };

  const navigateTo = (screen: string): void => {
    if (screen === 'Home') {
      setHistory(['Home']);
      return;
    }

    setHistory((current) =>
      current[current.length - 1] === screen
        ? current
        : [...current, screen],
    );
  };

  const goHome = (): void => {
    setHistory(['Home']);
  };

  const goBack = (): void => {
    setHistory((current) =>
      current.length > 1 ? current.slice(0, -1) : ['Home'],
    );
  };

  return {
    darkMode,
    toggleTheme,
    activeScreen,
    navigateTo,
    goHome,
    goBack,
    activity,
    challenges,
    activeChallenges: challenges,
    achievements: [] as Achievement[],
    loading,
    error,
    refresh,
  };
}
