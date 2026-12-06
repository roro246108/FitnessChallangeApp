import type {
  ChallengeDuration,
  ChallengeMember,
  PrivateChallenge,
  PrivateChallengeType,
} from '../models/FriendsModel';
import { defaultAvatarColor, getInitials } from '../models/ProfileModel';
import { supabase } from '../services/supabase/supabaseClient';
import { authRepository } from './authRepository';
import {
  CommunityError,
  FUNCTION_MISSING,
  NO_SESSION,
  toCommunityError,
} from './communityErrors';

export type CreateChallengeResult =
  | 'created'
  | 'no_friends'
  | 'not_friends'
  | 'duplicate_name';

export interface NewPrivateChallenge {
  name: string;
  type: PrivateChallengeType;
  days: ChallengeDuration;
  friendIds: string[];
}

interface ChallengeRow {
  id: string;
  title: string;
  type: PrivateChallengeType;
  day: number;
  total_days: number;
  is_finished: boolean;
  is_invitation: boolean;
  creator_name: string | null;
  members: {
    user_id: string;
    full_name: string | null;
    initials: string | null;
    avatar_color: string | null;
    avatar_url: string | null;
    status: ChallengeMember['status'];
    result: number | null;
    rank: number | null;
    // Only for Steps and Distance challenges.
    last_synced?: string | null;
  }[];
}

export const privateChallengesRepository = {
  // The database function returns only challenges this user belongs to.
  // Null means the database does not have the function yet.
  async fetchChallenges(): Promise<PrivateChallenge[] | null> {
    try {
      const session = await authRepository.getSession();

      if (session.error) throw session.error;
      if (!session.data.session) throw new CommunityError(NO_SESSION);

      const userId = session.data.session.user.id;
      const { data, error } = await supabase.rpc('get_my_private_challenges');

      if (error?.code === FUNCTION_MISSING) return null;
      if (error) throw error;

      return (data as ChallengeRow[]).map((row) => ({
        id: row.id,
        name: row.title,
        type: row.type,
        day: row.day,
        total: row.total_days,
        isFinished: row.is_finished,
        isInvitation: row.is_invitation,
        creatorName: row.creator_name ?? 'A friend',
        members: row.members.map((member) => {
          const name = member.full_name ?? 'Member';

          return {
            id: member.user_id,
            isMe: member.user_id === userId,
            name,
            initials: member.initials ?? getInitials(name),
            avatar: member.avatar_url ? { uri: member.avatar_url } : undefined,
            color: member.avatar_color ?? defaultAvatarColor,
            status: member.status,
            result: member.result,
            rank: member.rank,
            lastSynced: member.last_synced ?? null,
          };
        }),
      }));
    } catch (error) {
      throw toCommunityError(error);
    }
  },

  // Saves the challenge and its invitations in one step.
  async createChallenge(
    challenge: NewPrivateChallenge,
  ): Promise<CreateChallengeResult> {
    try {
      const { data, error } = await supabase.rpc('create_private_challenge', {
        p_title: challenge.name,
        p_type: challenge.type,
        p_days: challenge.days,
        p_friend_ids: challenge.friendIds,
      });

      if (error) throw error;

      return data as CreateChallengeResult;
    } catch (error) {
      throw toCommunityError(error);
    }
  },

  // False when the invitation is no longer waiting for an answer.
  async answerInvitation(
    challengeId: string,
    accept: boolean,
  ): Promise<boolean> {
    try {
      const { data, error } = await supabase.rpc('answer_private_invitation', {
        p_challenge_id: challengeId,
        p_accept: accept,
      });

      if (error) throw error;

      return data as boolean;
    } catch (error) {
      throw toCommunityError(error);
    }
  },
};
