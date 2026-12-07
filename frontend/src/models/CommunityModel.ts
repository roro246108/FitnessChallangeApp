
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
