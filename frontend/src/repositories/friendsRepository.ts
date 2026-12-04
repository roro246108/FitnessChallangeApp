import {
  formatFriendDate,
  getActivityLabel,
  type Friend,
  type FriendRequest,
  type FriendStatistics,
} from '../models/FriendsModel';
import { defaultAvatarColor, getInitials } from '../models/ProfileModel';
import { supabase } from '../services/supabase/supabaseClient';
import { authRepository } from './authRepository';
import {
  CommunityError,
  DUPLICATE_VALUE,
  FUNCTION_MISSING,
  NO_SESSION,
  toCommunityError,
} from './communityErrors';

export type SendRequestResult =
  | 'sent'
  | 'not_found'
  | 'already_friends'
  | 'already_sent'
  | 'they_asked_you';

export interface Connections {
  ownUsername: string;
  friends: Friend[];
  // Received, waiting for this user's answer.
  requests: FriendRequest[];
  // Sent by this user, waiting for the other person's answer.
  sentRequests: FriendRequest[];
}

interface FriendshipRow {
  id: string;
  requester_id: string;
  addressee_id: string;
  status: 'pending' | 'accepted' | 'rejected' | 'blocked';
  updated_at: string;
}

interface UserRow {
  id: string;
  full_name: string | null;
  username: string | null;
  initials: string | null;
  avatar_color: string | null;
  avatar_url: string | null;
}

interface StatisticsRow {
  user_id: string;
  workouts: number;
  streak: number;
  last_workout_type: string | null;
  last_workout_day: string | null;
}

const FRIENDSHIP_COLUMNS = 'id, requester_id, addressee_id, status, updated_at';

// The user always comes from the saved login session.
async function requireUserId(): Promise<string> {
  const { data, error } = await authRepository.getSession();

  if (error) throw error;
  if (!data.session) throw new CommunityError(NO_SESSION);

  return data.session.user.id;
}

function toPerson(user: UserRow) {
  const name = user.full_name ?? user.username ?? 'Member';

  return {
    id: user.id,
    name,
    username: user.username ?? '',
    initials: user.initials ?? getInitials(name),
    avatar: user.avatar_url ? { uri: user.avatar_url } : undefined,
    color: user.avatar_color ?? defaultAvatarColor,
  };
}

export const friendsRepository = {
  // SELECT the user's own friendships, then the people in them.
  async fetchConnections(): Promise<Connections> {
    try {
      const userId = await requireUserId();
      const friendships = await supabase
        .from('friendships')
        .select(FRIENDSHIP_COLUMNS)
        .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`)
        .in('status', ['pending', 'accepted']);

      if (friendships.error) throw friendships.error;

      const rows = friendships.data as FriendshipRow[];
      const otherId = (row: FriendshipRow): string =>
        row.requester_id === userId ? row.addressee_id : row.requester_id;

      const users = await supabase
        .from('users')
        .select('id, full_name, username, initials, avatar_color, avatar_url')
        .in('id', [...new Set([userId, ...rows.map(otherId)])]);

      if (users.error) throw users.error;

      const people = new Map(
        (users.data as UserRow[]).map((user) => [user.id, user]),
      );
      // A Map keeps one entry per person, even if both people sent a request.
      const friends = new Map<string, Friend>();
      const requests = new Map<string, FriendRequest>();
      const sentRequests = new Map<string, FriendRequest>();

      for (const row of rows) {
        const user = people.get(otherId(row));

        if (user && row.status === 'accepted') {
          friends.set(user.id, {
            ...toPerson(user),
            friendsSince: formatFriendDate(row.updated_at),
          });
        } else if (user) {
          const list = row.addressee_id === userId ? requests : sentRequests;

          list.set(user.id, {
            ...toPerson(user),
            requestId: row.id,
            sentOn: formatFriendDate(row.updated_at),
          });
        }
      }

      const byName = (a: { name: string }, b: { name: string }): number =>
        a.name.localeCompare(b.name);

      return {
        ownUsername: people.get(userId)?.username ?? '',
        friends: [...friends.values()].sort(byName),
        requests: [...requests.values()]
          .filter(({ id }) => !friends.has(id))
          .sort(byName),
        sentRequests: [...sentRequests.values()]
          .filter(({ id }) => !friends.has(id) && !requests.has(id))
          .sort(byName),
      };
    } catch (error) {
      throw toCommunityError(error);
    }
  },

  // Workouts are private, so only a database function can share the totals.
  // Null means the database does not have the function yet.
  async fetchStatistics(
    today: string,
  ): Promise<Map<string, FriendStatistics> | null> {
    try {
      const { data, error } = await supabase.rpc('get_friend_statistics');

      if (error?.code === FUNCTION_MISSING) return null;
      if (error) throw error;

      return new Map(
        (data as StatisticsRow[]).map((row) => [
          row.user_id,
          {
            workouts: row.workouts,
            streak: row.streak,
            activity: getActivityLabel(
              row.last_workout_type,
              row.last_workout_day,
              today,
            ),
          },
        ]),
      );
    } catch (error) {
      throw toCommunityError(error);
    }
  },

  // INSERT a pending request. A declined one is sent again with an UPDATE.
  async sendRequest(username: string): Promise<SendRequestResult> {
    try {
      const userId = await requireUserId();
      const member = await supabase
        .from('users')
        .select('id')
        .eq('username', username)
        .eq('status', 'Active')
        .maybeSingle<{ id: string }>();

      if (member.error) throw member.error;
      if (!member.data) return 'not_found';

      const memberId = member.data.id;
      const people = [userId, memberId];
      const existing = await supabase
        .from('friendships')
        .select(FRIENDSHIP_COLUMNS)
        .in('requester_id', people)
        .in('addressee_id', people);

      if (existing.error) throw existing.error;

      const rows = existing.data as FriendshipRow[];
      const pending = rows.filter((row) => row.status === 'pending');

      if (rows.some((row) => row.status === 'accepted')) {
        return 'already_friends';
      }
      if (rows.some((row) => row.status === 'blocked')) return 'not_found';
      if (pending.some((row) => row.requester_id === memberId)) {
        return 'they_asked_you';
      }
      if (pending.length > 0) return 'already_sent';

      const declined =
        rows.find((row) => row.requester_id === userId) ?? rows[0];
      const request = {
        requester_id: userId,
        addressee_id: memberId,
        status: 'pending',
      };
      const saved = declined
        ? await supabase
            .from('friendships')
            .update({ ...request, updated_at: new Date().toISOString() })
            .eq('id', declined.id)
            .eq('status', 'rejected')
            .select('id')
        : await supabase.from('friendships').insert(request).select('id');

      // The same request was saved a moment earlier, for example on another
      // device.
      if (saved.error?.code === DUPLICATE_VALUE || saved.data?.length === 0) {
        return 'already_sent';
      }
      if (saved.error) throw saved.error;

      return 'sent';
    } catch (error) {
      throw toCommunityError(error);
    }
  },

  // UPDATE a request the user received. False when it is no longer pending.
  async answerRequest(requestId: string, accept: boolean): Promise<boolean> {
    try {
      const userId = await requireUserId();
      const { data, error } = await supabase
        .from('friendships')
        .update({
          status: accept ? 'accepted' : 'rejected',
          updated_at: new Date().toISOString(),
        })
        .eq('id', requestId)
        .eq('addressee_id', userId)
        .eq('status', 'pending')
        .select('id');

      if (error) throw error;

      return data.length > 0;
    } catch (error) {
      throw toCommunityError(error);
    }
  },
};
