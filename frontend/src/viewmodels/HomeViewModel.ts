import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ActivityData, Challenge } from '../models/ActivityModel';
import { getTodayDate, type Workout } from '../models/WorkoutModel';
import { challengeRepository } from '../repositories/challengeRepository';
import { workoutRepository } from '../repositories/workoutRepository';
import { calendarRepository } from '../repositories/calendarRepository';
import type { CalendarEvent } from '../models/CalendarEventModel';

function workoutStreak(workouts: Workout[], today: string): number {
  const activeDates = new Set(workouts.map((workout) => workout.date));
  const cursor = new Date(`${today}T12:00:00`);
  if (!activeDates.has(today)) cursor.setDate(cursor.getDate() - 1);
  let count = 0;
  while (activeDates.has(`${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`)) {
    count += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return count;
}

function dashboardActivity(workouts: Workout[]): ActivityData {
  const today = getTodayDate();
  const todayWorkouts = workouts.filter((workout) => workout.date === today);
  const weekStart = new Date(`${today}T12:00:00`);
  weekStart.setDate(weekStart.getDate() - 6);
  const weekStartKey = `${weekStart.getFullYear()}-${String(weekStart.getMonth() + 1).padStart(2, '0')}-${String(weekStart.getDate()).padStart(2, '0')}`;
  const weeklyWorkouts = workouts.filter((workout) => workout.date >= weekStartKey && workout.date <= today).length;

  return {
    // Step counts are not stored by this app and device tracking is outside this task.
    steps: 0,
    stepsGoal: 10000,
    calories: todayWorkouts.reduce((total, workout) => total + workout.calories, 0),
    caloriesGoal: 500,
    workoutMinutes: todayWorkouts.reduce((total, workout) => total + workout.duration, 0),
    workoutGoal: 60,
    weeklyWorkouts,
    weeklyWorkoutGoal: 5,
    activityLabel: todayWorkouts.length ? 'Workout recorded' : 'No workout yet',
    streak: workoutStreak(workouts, today),
  };
}

export default function useHomeViewModel() {
  const [darkMode, setDarkMode] = useState<boolean>(true);
  const [history, setHistory] = useState<string[]>(['Home']);
  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [upcomingEvents, setUpcomingEvents] = useState<CalendarEvent[]>([]);
  const [calendarState, setCalendarState] = useState<'loading' | 'ready' | 'disconnected' | 'error'>('loading');
  const [calendarError, setCalendarError] = useState('');
  const requestLock = useRef(false);

  const activeScreen = history[history.length - 1];
  const activity = useMemo(() => dashboardActivity(workouts), [workouts]);
  const activeChallenges = useMemo(() => challenges, [challenges]);
  const achievements = useMemo(() => [], []);

  const refreshUpcomingEvents = useCallback(async (): Promise<void> => {
    setCalendarState('loading'); setCalendarError('');
    try {
      const status = await calendarRepository.getConnectionStatus();
      if (!status.connected) { setUpcomingEvents([]); setCalendarState('disconnected'); return; }
      const start = new Date();
      const end = new Date(start);
      end.setDate(end.getDate() + 90);
      const events = await calendarRepository.listEvents({ timeMin: start.toISOString(), timeMax: end.toISOString(), onlyAppEvents: true });
      const seen = new Set<string>();
      const todayKey = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}`;
      const upcoming = events.filter((event) => {
        if (!event.googleEventId || seen.has(event.googleEventId)) return false;
        seen.add(event.googleEventId);
        if (!event.start) return false;
        const eventTime = event.allDay ? new Date(`${event.start}T00:00:00`).getTime() : Date.parse(event.start);
        return Number.isFinite(eventTime) && (event.allDay ? event.start >= todayKey : eventTime >= start.getTime());
      }).sort((a, b) => Date.parse(a.start ?? '') - Date.parse(b.start ?? ''));
      setUpcomingEvents(upcoming); setCalendarState('ready');
    } catch (cause) {
      setUpcomingEvents([]); setCalendarState('error');
      setCalendarError(cause instanceof Error ? cause.message : 'Upcoming events could not be loaded.');
    }
  }, []);

  const refresh = useCallback(async (): Promise<void> => {
    if (requestLock.current) return;
    requestLock.current = true;
    setIsLoading(true);
    setError('');
    const [workoutResult, challengeResult] = await Promise.allSettled([
      workoutRepository.fetchWorkouts(),
      challengeRepository.getMyChallenges(),
    ]);

    const errors: string[] = [];
    if (workoutResult.status === 'fulfilled') {
      setWorkouts(workoutResult.value);
    } else {
      errors.push(workoutResult.reason instanceof Error ? workoutResult.reason.message : 'Activity could not be loaded. Check your connection and try again.');
    }
    if (challengeResult.status === 'fulfilled') {
      const today = getTodayDate();
      setChallenges(challengeResult.value
        .filter((item) => item.status === 'active')
        .map(({ challenge, completedDays, progress }) => {
          const totalDays = Math.max(1, challenge.durationDays);
          const start = challenge.startDate ? new Date(`${challenge.startDate}T12:00:00`) : null;
          const elapsedDays = start ? Math.max(1, Math.floor((new Date(`${today}T12:00:00`).getTime() - start.getTime()) / 86400000) + 1) : Math.max(1, completedDays.length);
          return {
            id: challenge.id,
            title: challenge.title,
            description: challenge.description,
            category: challenge.category,
            imageUrl: challenge.imageUrl,
            duration: totalDays,
            day: Math.min(totalDays, elapsedDays),
            totalDays,
            progress: Math.min(100, Math.max(0, Math.round(progress / totalDays * 100))),
            reward: challenge.rewardPoints,
            participants: String(challenge.participantCount),
            icon: '🏆',
            popular: false,
          };
        }));
    } else {
      errors.push(challengeResult.reason instanceof Error ? challengeResult.reason.message : 'Challenges could not be loaded. Check your connection and try again.');
    }
    setError(errors.join('\n'));
    setIsLoading(false);
    requestLock.current = false;
  }, []);

  useEffect(() => {
    if (activeScreen !== 'Home') return undefined;
    const timer = setTimeout(() => { void refresh(); }, 0);
    return () => clearTimeout(timer);
  }, [activeScreen, refresh]);

  useEffect(() => {
    if (activeScreen !== 'Home') return undefined;
    const timer = setTimeout(() => { void refreshUpcomingEvents(); }, 0);
    return () => clearTimeout(timer);
  }, [activeScreen, refreshUpcomingEvents]);

  const toggleTheme = (): void => setDarkMode((current) => !current);
  const navigateTo = (screen: string): void => {
    if (!screen.trim()) return;
    if (screen === 'Home') { setHistory(['Home']); return; }
    setHistory((current) => current[current.length - 1] === screen ? current : [...current, screen]);
  };
  const goHome = (): void => setHistory(['Home']);
  const goBack = (): void => setHistory((current) => current.length > 1 ? current.slice(0, -1) : ['Home']);

  return { darkMode, toggleTheme, activeScreen, navigateTo, goHome, goBack, activity, challenges, activeChallenges, achievements, isLoading, error, refresh, upcomingEvents, calendarState, calendarError, refreshUpcomingEvents };
}
