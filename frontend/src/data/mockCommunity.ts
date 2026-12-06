
export type Reaction = '🔥' | '💪' | '👏';
export const REACTIONS: Reaction[] = ['🔥', '💪', '👏'];

export interface Comment {
  id: string;
  author: string;
  text: string;
  time: string;
}

export interface CommunityPost {
  id: string;
  author: string;
  avatar: string;
  avatarUri?: string;
  emoji: string;
  bg: string;
  uri?: string;
  photoPath?: string;
  note: string;
  time: string;
  reactions: Record<Reaction, number>;
  comments: Comment[];
  mine?: boolean;
}

export const MOCK_POSTS: CommunityPost[] = [
  {
    id: 'm1',
    author: 'Omar',
    avatar: '🧔',
    emoji: '🏃',
    bg: '#7C5CFF',
    photoPath: 'running.jpg',
    note: 'Day 5 done before work!',
    time: 'Today, 8:10 AM',
    reactions: { '🔥': 6, '💪': 3, '👏': 2 },
    comments: [
      { id: 'c1', author: 'Sara', text: 'Beast mode 🔥', time: '8:20 AM' },
      { id: 'c2', author: 'Youssef', text: 'Keep it up!', time: '8:41 AM' },
    ],
  },
  {
    id: 'm2',
    author: 'Sara',
    avatar: '👩‍🦰',
    emoji: '🧘',
    bg: '#F472B6',
    photoPath: 'Yoga.jpg',
    note: 'Stretching after my session',
    time: 'Today, 9:30 AM',
    reactions: { '🔥': 2, '💪': 1, '👏': 5 },
    comments: [
      { id: 'c3', author: 'Mona', text: 'So proud of you 👏', time: '9:45 AM' },
    ],
  },
  {
    id: 'm3',
    author: 'Youssef',
    avatar: '🧑',
    emoji: '🏋️',
    bg: '#22A06B',
    photoPath: 'Strength.jpg',
    note: 'New personal best 💥',
    time: 'Today, 11:05 AM',
    reactions: { '🔥': 9, '💪': 7, '👏': 3 },
    comments: [],
  },
  {
    id: 'm4',
    author: 'Nour',
    avatar: '👧',
    emoji: '🚶',
    bg: '#F5A524',
    photoPath: 'steps.jpg',
    note: '12k steps ✅',
    time: 'Yesterday',
    reactions: { '🔥': 3, '💪': 2, '👏': 1 },
    comments: [],
  },
];
