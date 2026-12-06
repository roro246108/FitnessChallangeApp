import { IoniconName } from './icons';

export type ChallengeTab = 'Rules' | 'Details' | 'Rewards';

export interface InfoItem {
  icon: IoniconName;
  title: string;
  subtitle?: string;
}

export interface Challenge {
  startDate?: string | null;
  endDate?: string | null;
  category: string;
  imageUrl?: string | null;
  title: string;
  durationDays: number;
  level: string;
  participants: number | null;
  description: string;
  endsIn: { days: number; hours: number; minutes: number };
  elapsedDays: number;
  target: string;
  reward: string;
  rules: string[];
  details: InfoItem[];
  rewards: InfoItem[];
  location?: { latitude: number; longitude: number; label?: string };
}
