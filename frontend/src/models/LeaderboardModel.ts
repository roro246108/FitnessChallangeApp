import type { ImageSourcePropType } from 'react-native';

import type { ProfileWorkout } from './ProfileModel';

export type RankingPeriod = 'Weekly' | 'Monthly' | 'All Time';

export type LeaderboardFilter =
  | 'Everyone'
  | 'Friends'
  | '30-Day Challenge';

export interface LeaderboardEntry {
  id: string;
  name: string;
  username: string;
  initials: string;
  avatarColor: string;
  avatar?: ImageSourcePropType;
  points: number;
  streak: number;
  rank: number;
  isCurrentUser?: boolean;
}

export interface Achievement {
  id: string;
  title: string;
  description: string;
  icon: string;
  unlocked: boolean;
  // 0-100.
  progress: number;
  points: number;
  // Short text for the badge tile, for example "40%" or "Not tracked".
  statusLabel: string;
  // Longer text for the details, for example "4 of 10 workouts".
  progressLabel: string;
}

export interface Reward {
  id: string;
  title: string;
  description: string;
  cost: number;
  icon: string;
  // Null means there is no stock limit.
  stock: number | null;
}

export interface LevelTier {
  level: number;
  title: string;
  minPoints: number;
  maxPoints: number;
}

export interface AchievementCriteria {
  type: string;
  target: number;
}

// The user's own records that achievements are measured with.
export interface AchievementRecords {
  workouts: ProfileWorkout[];
  workoutCount: number;
  completedChallenges: number;
  // Null when the value cannot be read or worked out here.
  totalSteps: number | null;
  morningWorkouts: number | null;
}

export const rankingPeriods: RankingPeriod[] = [
  'Weekly',
  'Monthly',
  'All Time',
];

export const leaderboardFilters: LeaderboardFilter[] = [
  'Everyone',
  'Friends',
  '30-Day Challenge',
];

// The values the database function expects.
export const periodKeys: Record<RankingPeriod, string> = {
  Weekly: 'weekly',
  Monthly: 'monthly',
  'All Time': 'all',
};

export const filterKeys: Record<LeaderboardFilter, string> = {
  Everyone: 'everyone',
  Friends: 'friends',
  '30-Day Challenge': 'challenge',
};

export const levelTiers: LevelTier[] = [
  { level: 1, title: 'Rookie', minPoints: 0, maxPoints: 500 },
  { level: 2, title: 'Starter', minPoints: 500, maxPoints: 1000 },
  { level: 3, title: 'Mover', minPoints: 1000, maxPoints: 1500 },
  { level: 4, title: 'Challenger', minPoints: 1500, maxPoints: 2500 },
  { level: 5, title: 'Elite', minPoints: 2500, maxPoints: 4000 },
  { level: 6, title: 'Legend', minPoints: 4000, maxPoints: 6000 },
];

const ACHIEVEMENT_ICONS: Record<string, string> = {
  workouts: '🏅',
  streak: '⭐',
  challenges: '🏆',
  steps: '👟',
  morning_workouts: '🌅',
  workout_types: '🧭',
  calories: '🔥',
  active_days: '📅',
};

export function getAchievementIcon(type: string): string {
  return ACHIEVEMENT_ICONS[type] ?? '🎖';
}

const plural = (count: number, word: string): string =>
  `${count.toLocaleString()} ${word}${count === 1 ? '' : 's'}`;

// Used when the database row has no description.
export function describeAchievement({ type, target }: AchievementCriteria): string {
  switch (type) {
    case 'workouts':
      return `Complete ${plural(target, 'workout')}`;
    case 'streak':
      return `Work out ${plural(target, 'day')} in a row`;
    case 'challenges':
      return `Complete ${plural(target, 'public challenge')}`;
    case 'steps':
      return `Reach ${plural(target, 'step')} synced from an iPhone`;
    case 'morning_workouts':
      return `Record ${plural(target, 'workout')} between 5:00 and 10:00 on the day you do them`;
    case 'workout_types':
      return `Try ${plural(target, 'different workout type')}`;
    case 'calories':
      return `Burn ${target.toLocaleString()} calories`;
    case 'active_days':
      return `Work out on ${plural(target, 'different day')}`;
    default:
      return 'Keep moving to earn this badge';
  }
}

// The longest run of days in a row with at least one workout.
export function getBestStreak(workouts: ProfileWorkout[]): number {
  const days = [...new Set(workouts.map((workout) => workout.date))].sort();
  let best = 0;
  let run = 0;

  days.forEach((day, index) => {
    const isNextDay =
      index > 0 && Date.parse(day) - Date.parse(days[index - 1]) === 86_400_000;

    run = isNextDay ? run + 1 : 1;
    best = Math.max(best, run);
  });

  return best;
}

// Null means the app does not record what this achievement measures.
// Uses the same rules as the database function that awards the badges.
export function getAchievementValue(
  type: string,
  records: AchievementRecords,
): number | null {
  switch (type) {
    case 'workouts':
      return records.workoutCount;
    case 'streak':
      return getBestStreak(records.workouts);
    case 'challenges':
      return records.completedChallenges;
    case 'steps':
      return records.totalSteps;
    case 'morning_workouts':
      return records.morningWorkouts;
    case 'workout_types':
      return new Set(
        records.workouts.map((workout) => workout.type.trim().toLowerCase()),
      ).size;
    case 'calories':
      return records.workouts.reduce(
        (total, workout) => total + workout.calories,
        0,
      );
    case 'active_days':
      return new Set(records.workouts.map((workout) => workout.date)).size;
    default:
      return null;
  }
}

export function getAchievementProgress(
  criteria: AchievementCriteria,
  unlocked: boolean,
  records: AchievementRecords,
): Pick<Achievement, 'progress' | 'statusLabel' | 'progressLabel'> {
  if (unlocked) {
    return { progress: 100, statusLabel: 'Earned', progressLabel: 'Unlocked' };
  }

  const value = getAchievementValue(criteria.type, records);

  if (value === null || criteria.target <= 0) {
    return {
      progress: 0,
      statusLabel: 'Not tracked',
      progressLabel: 'The app does not record this activity yet.',
    };
  }

  const progress = Math.min(100, Math.floor((value / criteria.target) * 100));
  const counted = `${Math.min(value, criteria.target).toLocaleString()} of ${criteria.target.toLocaleString()}`;

  return {
    progress,
    statusLabel: `${progress}%`,
    progressLabel:
      value >= criteria.target
        ? `${counted} · goal reached, waiting to be awarded`
        : `${counted} · ${progress}% complete`,
  };
}

// Equal points share a rank: 1, 1, 3.
export function rankEntries(
  rows: Omit<LeaderboardEntry, 'rank'>[],
): LeaderboardEntry[] {
  const sorted = [...rows].sort(
    (a, b) => b.points - a.points || a.name.localeCompare(b.name),
  );

  return sorted.map((row, index) => ({
    ...row,
    rank:
      index > 0 && sorted[index - 1].points === row.points
        ? sorted.findIndex((other) => other.points === row.points) + 1
        : index + 1,
  }));
}
