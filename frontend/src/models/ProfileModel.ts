import { levelTiers, type LevelTier } from './LeaderboardModel';

export const genderOptions = [
  'Female',
  'Male',
  'Prefer not to say',
] as const;

export type Gender = (typeof genderOptions)[number];

export interface ProfileData {
  fullName: string;
  username: string;
  email: string;
  age: string;
  gender: Gender | '';
}

// The email belongs to the login account, so it is not editable here.
export type ProfileTextField = 'fullName' | 'username' | 'age';

// Everything a member must have before using the app.
export type AccountDetails = Omit<ProfileData, 'email'>;

export type RequiredDetail = keyof AccountDetails;

export type ProfileFieldErrors = Partial<Record<RequiredDetail, string>>;

export const fitnessActivities = [
  'Walking',
  'Running',
  'Cycling',
  'Strength Training',
  'Cardio',
  'Yoga',
  'Swimming',
] as const;

export type FitnessActivity = (typeof fitnessActivities)[number];

export const challengeTypes = [
  'Daily Challenges',
  'Weekly Challenges',
  '30-Day Challenges',
  'Steps Challenges',
  'Workout Challenges',
] as const;

export type ChallengeType = (typeof challengeTypes)[number];

export interface FitnessPreferences {
  activities: FitnessActivity[];
  challengeTypes: ChallengeType[];
}

export interface FitnessGoal {
  id: 'steps' | 'workout-minutes' | 'weekly-workouts';
  icon: string;
  label: string;
  currentLabel: string;
  // Missing when there is no real target to compare with.
  targetLabel?: string;
  progress?: number;
}

export interface ProfileWorkout {
  type: string;
  minutes: number;
  calories: number;
  date: string; // YYYY-MM-DD
}

export interface ProfileChallenge {
  id: string;
  title: string;
  category: string;
  durationDays: number;
  rewardPoints: number;
  joinedOn: string; // YYYY-MM-DD
  isActive: boolean;
  isCompleted: boolean;
}

export interface ProfileBadge {
  id: string;
  title: string;
  points: number;
  criteriaType: string;
  unlocked: boolean;
}

// The user's own records, exactly as saved in the database.
export interface ProfileRecords {
  workoutCount: number;
  workouts: ProfileWorkout[]; // newest first, never in the future
  challenges: ProfileChallenge[];
  badges: ProfileBadge[];
}

export interface ProfileStats {
  totalPoints: number;
  streak: number;
  workoutsThisWeek: number;
  minutesToday: number;
  caloriesToday: number;
  todayLabel: string;
}

export interface ProfileLevel {
  level: LevelTier;
  nextLevel?: LevelTier;
  progress: number;
  pointsLabel: string;
  pointsToNextLevel: number;
}

const USERNAME_PATTERN = /^[a-z0-9._]{3,20}$/;
const MIN_AGE = 13;
const MAX_AGE = 120;
const POINTS_PER_WORKOUT = 10;

// Usernames are saved in lowercase, so "Sara" and "sara" cannot both exist.
export function cleanProfile<T extends AccountDetails>(draft: T): T {
  return {
    ...draft,
    fullName: draft.fullName.trim().replace(/\s+/g, ' '),
    username: draft.username.trim().replace(/^@/, '').toLowerCase(),
    age: draft.age.trim(),
  };
}

// Expects a profile that went through cleanProfile().
export function validateProfile(profile: AccountDetails): ProfileFieldErrors {
  const errors: ProfileFieldErrors = {};

  if (profile.fullName.length < 2) {
    errors.fullName = 'Enter your full name (at least 2 characters).';
  } else if (profile.fullName.length > 60) {
    errors.fullName = 'Use 60 characters or fewer.';
  }

  if (profile.username.length === 0) {
    errors.username = 'Enter a username.';
  } else if (!USERNAME_PATTERN.test(profile.username)) {
    errors.username = 'Use 3-20 letters, numbers, dots, or underscores.';
  }

  if (profile.age.length === 0) {
    errors.age = 'Enter your age.';
  } else if (!/^\d+$/.test(profile.age)) {
    errors.age = 'Age must be a whole number.';
  } else if (Number(profile.age) < MIN_AGE || Number(profile.age) > MAX_AGE) {
    errors.age = `Age must be between ${MIN_AGE} and ${MAX_AGE}.`;
  }

  if (!profile.gender) {
    errors.gender = 'Choose your gender.';
  }

  return errors;
}

const REQUIRED_DETAILS: RequiredDetail[] = [
  'fullName',
  'username',
  'age',
  'gender',
];

export function getMissingDetails(details: AccountDetails): RequiredDetail[] {
  return REQUIRED_DETAILS.filter((field) => details[field].trim() === '');
}

// The details a new member typed in Register. Supabase keeps them with the
// login account until the first login. Google sends only the name.
export function readSignUpDetails(
  metadata: Record<string, unknown>,
): AccountDetails {
  const read = (value: unknown): string =>
    typeof value === 'string' || typeof value === 'number' ? String(value) : '';

  return cleanProfile({
    fullName: read(metadata.full_name) || read(metadata.name),
    username: read(metadata.username),
    age: read(metadata.age),
    gender: genderOptions.find((option) => option === metadata.gender) ?? '',
  });
}

export function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);

  return (
    parts
      .map((part) => part[0])
      .join('')
      .slice(0, 2)
      .toUpperCase() || 'U'
  );
}

// Keeps only the values the form can show.
export function pickOptions<T extends string>(
  options: readonly T[],
  saved: string[],
): T[] {
  return options.filter((option) => saved.includes(option));
}

// Moves a YYYY-MM-DD date by whole days.
function shiftDate(date: string, days: number): string {
  const moved = new Date(`${date}T00:00:00Z`);
  moved.setUTCDate(moved.getUTCDate() + days);

  return moved.toISOString().slice(0, 10);
}

// Weeks start on Saturday.
function getWeekStart(today: string): string {
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();

  return shiftDate(today, -((weekday + 1) % 7));
}

// Days in a row with a workout. A missing workout today does not end the
// streak, because the day is not over yet.
export function getStreak(workouts: ProfileWorkout[], today: string): number {
  const days = new Set(workouts.map((workout) => workout.date));
  let day = days.has(today) ? today : shiftDate(today, -1);
  let streak = 0;

  while (days.has(day)) {
    streak += 1;
    day = shiftDate(day, -1);
  }

  return streak;
}

// The only place where Profile calculates points. Each workout, completed
// challenge and earned badge is one database record and counts once.
export function getTotalPoints(records: ProfileRecords): number {
  const challengePoints = records.challenges
    .filter((challenge) => challenge.isCompleted)
    .reduce((total, challenge) => total + challenge.rewardPoints, 0);
  const badgePoints = records.badges
    .filter((badge) => badge.unlocked)
    .reduce((total, badge) => total + badge.points, 0);

  return (
    records.workoutCount * POINTS_PER_WORKOUT + challengePoints + badgePoints
  );
}

function getTodayLabel(workouts: ProfileWorkout[], minutes: number): string {
  if (workouts.length === 0) {
    return 'No workout yet today';
  }

  return workouts.length === 1
    ? `${workouts[0].type} · ${minutes} min`
    : `${workouts.length} workouts · ${minutes} min`;
}

export function getProfileStats(
  records: ProfileRecords,
  today: string,
): ProfileStats {
  const weekStart = getWeekStart(today);
  const todayWorkouts = records.workouts.filter(
    (workout) => workout.date === today,
  );
  const minutesToday = todayWorkouts.reduce(
    (total, workout) => total + workout.minutes,
    0,
  );

  return {
    totalPoints: getTotalPoints(records),
    streak: getStreak(records.workouts, today),
    workoutsThisWeek: records.workouts.filter(
      (workout) => workout.date >= weekStart,
    ).length,
    minutesToday,
    caloriesToday: todayWorkouts.reduce(
      (total, workout) => total + workout.calories,
      0,
    ),
    todayLabel: getTodayLabel(todayWorkouts, minutesToday),
  };
}

export function getProfileLevel(totalPoints: number): ProfileLevel {
  const level =
    [...levelTiers].reverse().find((tier) => totalPoints >= tier.minPoints) ??
    levelTiers[0];
  const nextLevel = levelTiers.find((tier) => tier.minPoints > level.minPoints);

  if (!nextLevel) {
    return {
      level,
      progress: 100,
      pointsLabel: `${totalPoints.toLocaleString()} pts`,
      pointsToNextLevel: 0,
    };
  }

  return {
    level,
    nextLevel,
    progress: getGoalProgress(
      totalPoints - level.minPoints,
      nextLevel.minPoints - level.minPoints,
    ),
    pointsLabel: `${totalPoints.toLocaleString()} / ${nextLevel.minPoints.toLocaleString()}`,
    pointsToNextLevel: nextLevel.minPoints - totalPoints,
  };
}

const CHALLENGE_ICONS: Record<string, string> = {
  Steps: '👟',
  Cardio: '❤️',
  Strength: '🏋️',
  Flexibility: '🧘',
};

export function getActiveChallenges(
  challenges: ProfileChallenge[],
  today: string,
) {
  return challenges
    .filter((challenge) => challenge.isActive)
    .map((challenge) => {
      const daysSinceJoined = Math.round(
        (Date.parse(today) - Date.parse(challenge.joinedOn)) / 86_400_000,
      );
      const day = Math.min(
        challenge.durationDays,
        Math.max(1, daysSinceJoined + 1),
      );

      return {
        id: challenge.id,
        title: challenge.title,
        icon: CHALLENGE_ICONS[challenge.category] ?? '⚑',
        day,
        totalDays: challenge.durationDays,
        reward: challenge.rewardPoints,
        progress: getGoalProgress(day, challenge.durationDays),
      };
    });
}

const BADGE_ICONS: Record<string, string> = {
  steps: '👟',
  workouts: '💪',
  streak: '⭐',
  calories: '🔥',
  challenges: '🏆',
  morning_workouts: '🌅',
  workout_types: '🧭',
  active_days: '📅',
};

// Nothing records steps or the time of a workout yet.
const BADGES_COMING_SOON = ['steps', 'morning_workouts'];

// Earned badges first, then the ones that can be earned now.
export function getBadgePreview(badges: ProfileBadge[]) {
  const order = (badge: ProfileBadge): number =>
    badge.unlocked
      ? 0
      : BADGES_COMING_SOON.includes(badge.criteriaType)
        ? 2
        : 1;

  return [...badges]
    .sort((a, b) => order(a) - order(b))
    .slice(0, 4)
    .map((badge) => ({
      id: badge.id,
      title: badge.title,
      icon: BADGE_ICONS[badge.criteriaType] ?? '🏅',
      unlocked: badge.unlocked,
    }));
}

function getGoalProgress(current: number, target: number): number {
  if (target <= 0) {
    return 0;
  }

  return Math.min(100, Math.round((current / target) * 100));
}

export function getFitnessGoals(
  stats: ProfileStats,
  weeklyWorkoutGoal: number,
): FitnessGoal[] {
  return [
    {
      id: 'steps',
      icon: '👟',
      label: 'Daily steps',
      currentLabel: 'Not tracked yet',
    },
    {
      id: 'workout-minutes',
      icon: '◷',
      label: 'Active minutes today',
      currentLabel: `${stats.minutesToday} min`,
    },
    {
      id: 'weekly-workouts',
      icon: '🏋️',
      label: 'Workouts this week',
      currentLabel: `${stats.workoutsThisWeek}`,
      targetLabel: `${weeklyWorkoutGoal} workouts`,
      progress: getGoalProgress(stats.workoutsThisWeek, weeklyWorkoutGoal),
    },
  ];
}

export const defaultAvatarColor = '#C5B7F9';

export const emptyProfile: ProfileData = {
  fullName: '',
  username: '',
  email: '',
  age: '',
  gender: '',
};

export const emptyPreferences: FitnessPreferences = {
  activities: [],
  challengeTypes: [],
};
