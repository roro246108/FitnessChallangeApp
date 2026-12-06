import {
  describeAchievement,
  filterKeys,
  getAchievementIcon,
  periodKeys,
  type AchievementCriteria,
  type LeaderboardEntry,
  type LeaderboardFilter,
  type RankingPeriod,
  type Reward,
} from '../models/LeaderboardModel';
import { defaultAvatarColor, getInitials } from '../models/ProfileModel';
import { supabase } from '../services/supabase/supabaseClient';
import { authRepository } from './authRepository';
import {
  CommunityError,
  FUNCTION_MISSING,
  NO_SESSION,
  toCommunityError,
} from './communityErrors';

// PostgREST answers like this when a table does not exist.
const TABLE_MISSING = ['PGRST205', '42P01'];

export type RedeemResult =
  | 'redeemed'
  | 'already_redeemed'
  | 'not_enough_points'
  | 'out_of_stock'
  | 'unavailable';

export interface AchievementDefinition {
  id: string;
  title: string;
  description: string;
  icon: string;
  points: number;
  criteria: AchievementCriteria;
  unlocked: boolean;
}

export interface Catalog {
  achievements: AchievementDefinition[];
  rewards: Reward[];
}

export interface Wallet {
  available: number;
  redeemedIds: string[];
}

interface RankingRow {
  user_id: string;
  full_name: string | null;
  username: string | null;
  initials: string | null;
  avatar_color: string | null;
  avatar_url: string | null;
  points: number;
  streak: number;
}

interface AchievementRow {
  id: string;
  name: string;
  description: string | null;
  points_reward: number;
  criteria: { type?: unknown; target?: unknown } | null;
}

interface RewardRow {
  id: string;
  name: string;
  description: string | null;
  points_cost: number;
  stock_quantity: number | null;
}

async function requireUserId(): Promise<string> {
  const { data, error } = await authRepository.getSession();

  if (error) throw error;
  if (!data.session) throw new CommunityError(NO_SESSION);

  return data.session.user.id;
}

export const leaderboardRepository = {
  // Rankings need the database function, because other members' workouts
  // are private. Null means the function does not exist yet.
  async fetchRanking(
    period: RankingPeriod,
    filter: LeaderboardFilter,
  ): Promise<Omit<LeaderboardEntry, 'rank'>[] | null> {
    try {
      const userId = await requireUserId();
      const { data, error } = await supabase.rpc('get_leaderboard', {
        p_period: periodKeys[period],
        p_scope: filterKeys[filter],
      });

      if (error?.code === FUNCTION_MISSING) return null;
      if (error) throw error;

      return (data as RankingRow[]).map((row) => {
        const name = row.full_name ?? row.username ?? 'Member';

        return {
          id: row.user_id,
          name,
          username: row.username ?? '',
          initials: row.initials ?? getInitials(name),
          avatarColor: row.avatar_color ?? defaultAvatarColor,
          avatar: row.avatar_url ? { uri: row.avatar_url } : undefined,
          points: row.points,
          streak: row.streak,
          ...(row.user_id === userId && { isCurrentUser: true }),
        };
      });
    } catch (error) {
      throw toCommunityError(error);
    }
  },

  // SELECT the active achievements and rewards, and the user's own badges.
  async fetchCatalog(): Promise<Catalog> {
    try {
      const userId = await requireUserId();
      const [achievements, earned, rewards] = await Promise.all([
        supabase
          .from('achievements')
          .select('id, name, description, points_reward, criteria')
          .eq('is_active', true)
          .order('points_reward')
          .order('name'),
        supabase
          .from('user_achievements')
          .select('achievement_id')
          .eq('user_id', userId),
        supabase
          .from('rewards')
          .select('id, name, description, points_cost, stock_quantity')
          .eq('is_active', true)
          .order('points_cost')
          .order('name'),
      ]);

      if (achievements.error) throw achievements.error;
      if (earned.error) throw earned.error;
      if (rewards.error) throw rewards.error;

      const earnedIds = new Set(
        earned.data.map((row) => row.achievement_id as string),
      );

      return {
        achievements: (achievements.data as AchievementRow[]).map((row) => {
          const target = Number(row.criteria?.target);
          const criteria = {
            type: String(row.criteria?.type ?? ''),
            target: Number.isFinite(target) ? target : 0,
          };

          return {
            id: row.id,
            title: row.name,
            description: row.description?.trim() || describeAchievement(criteria),
            icon: getAchievementIcon(criteria.type),
            points: row.points_reward,
            criteria,
            unlocked: earnedIds.has(row.id),
          };
        }),
        rewards: (rewards.data as RewardRow[]).map((row) => ({
          id: row.id,
          title: row.name,
          description: row.description?.trim() ?? '',
          cost: row.points_cost,
          icon: '🎁',
          stock: row.stock_quantity,
        })),
      };
    } catch (error) {
      throw toCommunityError(error);
    }
  },

  // Saves the badges whose goals were reached. Only the database can do this.
  // Null means the function does not exist yet.
  async claimAchievements(): Promise<number | null> {
    try {
      const { data, error } = await supabase.rpc('claim_my_achievements');

      if (error?.code === FUNCTION_MISSING) return null;
      if (error) throw error;

      return data as number;
    } catch (error) {
      throw toCommunityError(error);
    }
  },

  // Points left to spend and the rewards already redeemed.
  // Null means redeeming is not set up in the database yet.
  async fetchWallet(): Promise<Wallet | null> {
    try {
      const userId = await requireUserId();
      const [wallet, redeemed] = await Promise.all([
        supabase.rpc('get_my_wallet'),
        supabase
          .from('reward_redemptions')
          .select('reward_id')
          .eq('user_id', userId),
      ]);

      if (
        wallet.error?.code === FUNCTION_MISSING ||
        TABLE_MISSING.includes(redeemed.error?.code ?? '')
      ) {
        return null;
      }
      if (wallet.error) throw wallet.error;
      if (redeemed.error) throw redeemed.error;

      return {
        available: wallet.data as number,
        redeemedIds: redeemed.data.map((row) => row.reward_id as string),
      };
    } catch (error) {
      throw toCommunityError(error);
    }
  },

  // The database checks the points and the stock, and saves the redemption.
  async redeemReward(rewardId: string): Promise<RedeemResult> {
    try {
      const { data, error } = await supabase.rpc('redeem_reward', {
        p_reward_id: rewardId,
      });

      if (error) throw error;

      return data as RedeemResult;
    } catch (error) {
      throw toCommunityError(error);
    }
  },
};
