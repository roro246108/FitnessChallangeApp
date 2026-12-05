import type { ImageSourcePropType } from 'react-native';

interface Person {
  id: string;
  name: string;
  username: string;
  initials: string;
  avatar?: ImageSourcePropType;
  color: string;
}

export interface FriendStatistics {
  workouts: number;
  streak: number;
  // For example "Yoga · yesterday".
  activity: string;
}

// The statistics are missing while the database does not share them.
export interface Friend extends Person, Partial<FriendStatistics> {
  friendsSince: string;
}

export interface FriendRequest extends Person {
  requestId: string;
  sentOn: string;
}

export type FriendFilter = 'All' | 'On streak' | 'No streak';

export const friendFilterOptions: FriendFilter[] = [
  'All',
  'On streak',
  'No streak',
];

export type PrivateChallengeType =
  | 'Steps'
  | 'Streak'
  | 'Distance'
  | 'Duration';

export const privateChallengeTypes: PrivateChallengeType[] = [
  'Steps',
  'Streak',
  'Distance',
  'Duration',
];

// Nothing in the app records steps or distance yet.
export const challengeTypesComingSoon: PrivateChallengeType[] = [
  'Steps',
  'Distance',
];

export const challengeDurationOptions = [7, 14, 30] as const;

export type ChallengeDuration = (typeof challengeDurationOptions)[number];

export const MAX_CHALLENGE_NAME = 60;

export interface ChallengeMember extends Omit<Person, 'username'> {
  isMe: boolean;
  status: 'invited' | 'accepted' | 'declined';
  // Minutes or days in a row. Null while the result is not visible.
  result: number | null;
  rank: number | null;
}

export interface PrivateChallenge {
  id: string;
  name: string;
  type: PrivateChallengeType;
  day: number;
  total: number;
  isFinished: boolean;
  isInvitation: boolean;
  creatorName: string;
  // In the order of the ranking.
  members: ChallengeMember[];
}

const USERNAME_PATTERN = /^[a-z0-9._]{3,20}$/;

// Profile saves usernames in lowercase.
export function cleanUsername(username: string): string {
  return username.trim().replace(/^@/, '').toLowerCase();
}

// Expects a username that went through cleanUsername().
export function validateFriendUsername(
  username: string,
  ownUsername: string,
): string | null {
  if (!username) {
    return 'Please enter a username.';
  }

  if (!USERNAME_PATTERN.test(username)) {
    return 'Use 3-20 letters, numbers, dots, or underscores.';
  }

  if (!ownUsername) {
    return 'Choose your own username in Profile before adding friends.';
  }

  if (username === cleanUsername(ownUsername)) {
    return 'You cannot add your own profile as a friend.';
  }

  return null;
}

export function validateChallenge(
  name: string,
  invitedFriends: number,
): string | null {
  if (!name.trim()) {
    return 'Please enter a challenge name.';
  }

  if (name.trim().length > MAX_CHALLENGE_NAME) {
    return `Use ${MAX_CHALLENGE_NAME} characters or fewer for the name.`;
  }

  if (invitedFriends === 0) {
    return 'Select at least one friend to invite.';
  }

  return null;
}

const MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

// For example "4 Dec 2026", in the device's time zone.
export function formatFriendDate(savedAt: string): string {
  const date = new Date(savedAt);

  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

// Both dates are YYYY-MM-DD.
export function getActivityLabel(
  workoutType: string | null,
  workoutDay: string | null,
  today: string,
): string {
  if (!workoutType || !workoutDay) {
    return 'No workouts yet';
  }

  const daysAgo = Math.round(
    (Date.parse(today) - Date.parse(workoutDay)) / 86_400_000,
  );

  if (daysAgo <= 0) {
    return `${workoutType} · today`;
  }

  return daysAgo === 1
    ? `${workoutType} · yesterday`
    : `${workoutType} · ${daysAgo} days ago`;
}

export function filterFriends(
  friends: Friend[],
  search: string,
  filter: FriendFilter,
): Friend[] {
  const query = search.trim().replace(/^@/, '').toLowerCase();

  return friends.filter((friend) => {
    const matchesSearch = [friend.name, friend.username].some((value) =>
      value.toLowerCase().includes(query),
    );
    const isOnStreak = (friend.streak ?? 0) > 0;

    return (
      matchesSearch &&
      (filter === 'All' || isOnStreak === (filter === 'On streak'))
    );
  });
}

export function getMostActiveFriend(friends: Friend[]): Friend | null {
  const [best] = friends
    .filter((friend) => (friend.workouts ?? 0) > 0)
    .sort(
      (a, b) =>
        (b.workouts ?? 0) - (a.workouts ?? 0) ||
        (b.streak ?? 0) - (a.streak ?? 0),
    );

  return best ?? null;
}

// The right side of a ranking row, for example "45 min" or "Invited".
export function getMemberLabel(
  type: PrivateChallengeType,
  member: ChallengeMember,
): string {
  if (member.status === 'invited') return 'Invited';
  if (member.status === 'declined') return 'Declined';
  if (member.result === null) return 'Joined';
  if (type === 'Duration') return `${member.result} min`;

  return `${member.result} ${member.result === 1 ? 'day' : 'days'} in a row`;
}

// "Winner" only when the challenge is over and there is a real result.
export function isWinner(
  challenge: PrivateChallenge,
  member: ChallengeMember,
): boolean {
  return (
    challenge.isFinished && member.rank === 1 && (member.result ?? 0) > 0
  );
}
