import type { Workout } from '../models/WorkoutModel';

export type StatsRange = 'Day' | 'Week' | 'Month';

export const DEFAULT_DAILY_STEPS_GOAL = 10_000;

export interface GoalStats {
  periodLabel: string;
  steps: { current: number; goal: number };
  percent: number;
  // Percent change against the previous period; null when there is nothing to compare with.
  change: number | null;
  compareLabel: string;
  stats: { icon: string; value: string; label: string }[];
  chart: { labels: string[]; values: number[]; goalLine: number; unitLabel: string };
  streak: { days: number; best: number; last7: boolean[]; dayLabels: string[] };
}

const DAY_MS = 86_400_000;
const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEKDAY_INITIAL = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

function dateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12);
}

function daysBetween(start: Date, end: Date): Date[] {
  const days: Date[] = [];
  for (let d = startOfDay(start); d <= end; d = addDays(d, 1)) days.push(d);
  return days;
}

function sumSteps(days: Date[], stepsByDay: Record<string, number>): number {
  return days.reduce((total, day) => total + (stepsByDay[dateKey(day)] ?? 0), 0);
}

function formatMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours}h ${rest}m` : `${hours}h`;
}

function periodBounds(range: StatsRange, today: Date) {
  if (range === 'Day') {
    return { start: today, end: today, prevStart: addDays(today, -1), prevEnd: addDays(today, -1), length: 1 };
  }
  if (range === 'Week') {
    const start = addDays(today, -((today.getDay() + 6) % 7));
    return { start, end: addDays(start, 6), prevStart: addDays(start, -7), prevEnd: addDays(start, -1), length: 7 };
  }
  const start = new Date(today.getFullYear(), today.getMonth(), 1, 12);
  const end = new Date(today.getFullYear(), today.getMonth() + 1, 0, 12);
  const prevStart = new Date(today.getFullYear(), today.getMonth() - 1, 1, 12);
  const prevEnd = new Date(today.getFullYear(), today.getMonth(), 0, 12);
  return { start, end, prevStart, prevEnd, length: end.getDate() };
}

function workoutStreaks(workouts: Workout[], today: Date) {
  const dates = new Set(workouts.map((workout) => workout.date));

  let current = 0;
  let cursor = dates.has(dateKey(today)) ? today : addDays(today, -1);
  while (dates.has(dateKey(cursor))) {
    current += 1;
    cursor = addDays(cursor, -1);
  }

  const sorted = [...dates].sort();
  let best = 0;
  let run = 0;
  sorted.forEach((day, index) => {
    const isNextDay = index > 0 && Date.parse(day) - Date.parse(sorted[index - 1]) === DAY_MS;
    run = isNextDay ? run + 1 : 1;
    best = Math.max(best, run);
  });

  const last7Days = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  return {
    days: current,
    best: Math.max(best, current),
    last7: last7Days.map((day) => dates.has(dateKey(day))),
    dayLabels: last7Days.map((day) => WEEKDAY_INITIAL[day.getDay()]),
  };
}

// Builds the My Goals summary from real saved data. `stepsGoal` is the user's
// own Steps goal for the period, or null to use 10,000 steps per day.
export function computeGoalStats(
  range: StatsRange,
  workouts: Workout[],
  stepsByDay: Record<string, number>,
  stepsGoal: number | null,
  now: Date = new Date(),
): GoalStats {
  const today = startOfDay(now);
  const { start, end, prevStart, prevEnd, length } = periodBounds(range, today);
  const goal = stepsGoal && stepsGoal > 0 ? stepsGoal : DEFAULT_DAILY_STEPS_GOAL * length;

  const current = sumSteps(daysBetween(start, today < end ? today : end), stepsByDay);
  const previous = sumSteps(daysBetween(prevStart, prevEnd), stepsByDay);
  const change = previous > 0 ? Math.round(((current - previous) / previous) * 100) : null;

  const startKey = dateKey(start);
  const endKey = dateKey(end);
  const periodWorkouts = workouts.filter((w) => w.date >= startKey && w.date <= endKey);
  const calories = periodWorkouts.reduce((total, w) => total + w.calories, 0);
  const minutes = periodWorkouts.reduce((total, w) => total + w.duration, 0);

  let chart: GoalStats['chart'];
  if (range === 'Day') {
    const days = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
    chart = {
      labels: days.map((day) => WEEKDAY_SHORT[day.getDay()]),
      values: days.map((day) => stepsByDay[dateKey(day)] ?? 0),
      goalLine: goal,
      unitLabel: 'Steps · last 7 days',
    };
  } else if (range === 'Week') {
    const days = daysBetween(start, end);
    chart = {
      labels: days.map((day) => WEEKDAY_SHORT[day.getDay()]),
      values: days.map((day) => stepsByDay[dateKey(day)] ?? 0),
      goalLine: Math.round(goal / 7),
      unitLabel: 'Steps per day',
    };
  } else {
    const weeks = Math.ceil(length / 7);
    const labels: string[] = [];
    const values: number[] = [];
    for (let w = 0; w < weeks; w += 1) {
      const weekStart = addDays(start, w * 7);
      const weekEnd = addDays(weekStart, 6) > end ? end : addDays(weekStart, 6);
      labels.push(`W${w + 1}`);
      values.push(sumSteps(daysBetween(weekStart, weekEnd), stepsByDay));
    }
    chart = { labels, values, goalLine: Math.round((goal / length) * 7), unitLabel: 'Steps per week' };
  }

  return {
    periodLabel: range === 'Day' ? 'Steps today' : range === 'Week' ? 'Steps this week' : 'Steps this month',
    steps: { current, goal },
    percent: Math.min(100, Math.round((current / goal) * 100)),
    change,
    compareLabel: range === 'Day' ? 'vs yesterday' : range === 'Week' ? 'vs last week' : 'vs last month',
    stats: [
      { icon: '🔥', value: calories.toLocaleString('en-US'), label: 'Calories' },
      { icon: '🏃', value: String(periodWorkouts.length), label: 'Workouts' },
      { icon: '⏱', value: formatMinutes(minutes), label: 'Active time' },
    ],
    chart,
    streak: workoutStreaks(workouts, today),
  };
}
