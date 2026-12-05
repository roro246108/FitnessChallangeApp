import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  challengeDurationOptions,
  challengeTypesComingSoon,
  cleanUsername,
  filterFriends,
  friendFilterOptions,
  getMostActiveFriend,
  MAX_CHALLENGE_NAME,
  privateChallengeTypes,
  validateChallenge,
  validateFriendUsername,
  type ChallengeDuration,
  type Friend,
  type FriendFilter,
  type FriendRequest,
  type PrivateChallenge,
  type PrivateChallengeType,
} from '../models/FriendsModel';
import { getTodayDate } from '../models/WorkoutModel';
import { authRepository } from '../repositories/authRepository';
import { toCommunityError } from '../repositories/communityErrors';
import {
  friendsRepository,
  type SendRequestResult,
} from '../repositories/friendsRepository';
import {
  privateChallengesRepository,
  type CreateChallengeResult,
} from '../repositories/privateChallengesRepository';

export type FriendsStatus = 'loading' | 'ready' | 'error';

// The part of the page where the message appears.
export type FriendsMessageArea = 'friends' | 'form' | 'challenges';

interface ActionResult {
  type: 'info' | 'success' | 'error';
  text: string;
}

export interface FriendsMessage extends ActionResult {
  area: FriendsMessageArea;
}

function getSendMessage(
  result: SendRequestResult,
  username: string,
): ActionResult {
  const messages: Record<SendRequestResult, ActionResult> = {
    sent: { type: 'success', text: `Friend request sent to @${username}.` },
    not_found: {
      type: 'error',
      text: `No member has the username @${username}.`,
    },
    already_friends: {
      type: 'info',
      text: `@${username} is already your friend.`,
    },
    already_sent: {
      type: 'info',
      text: `You already sent a request to @${username}.`,
    },
    they_asked_you: {
      type: 'info',
      text: `@${username} already sent you a request. Accept it below.`,
    },
  };

  return messages[result];
}

const CREATE_MESSAGES: Record<CreateChallengeResult, ActionResult> = {
  created: {
    type: 'success',
    text: 'Private challenge created. Your friends can now accept it.',
  },
  no_friends: {
    type: 'error',
    text: 'Select at least one friend to invite.',
  },
  not_friends: {
    type: 'error',
    text: 'You can only invite people who are your friends.',
  },
  duplicate_name: {
    type: 'error',
    text: 'You already have an active private challenge with this name.',
  },
};

// App.tsx still passes the username from Profile here. It is ignored: the
// username is read from Supabase together with the friends.
export default function useFriendsViewModel(_unusedUsername?: string) {
  const [status, setStatus] = useState<FriendsStatus>('loading');
  const [loadError, setLoadError] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [message, setMessage] = useState<FriendsMessage | null>(null);

  const [ownUsername, setOwnUsername] = useState('');
  const [friends, setFriends] = useState<Friend[]>([]);
  const [requests, setRequests] = useState<FriendRequest[]>([]);
  const [sentRequests, setSentRequests] = useState<FriendRequest[]>([]);
  // False or null while the database does not have these functions.
  const [hasStatistics, setHasStatistics] = useState(false);
  const [challenges, setChallenges] = useState<PrivateChallenge[] | null>(null);

  const [username, setUsername] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [friendFilter, setFriendFilter] = useState<FriendFilter>('All');

  const [challengeName, setChallengeName] = useState('');
  const [selectedActivity, setSelectedActivity] =
    useState<PrivateChallengeType>('Duration');
  const [duration, setDuration] = useState<ChallengeDuration>(7);
  const [selectedFriends, setSelectedFriends] = useState<string[]>([]);

  // Changes with every load and every new account, so a slow reply can never
  // replace newer data or show one user's data to another.
  const requestNumber = useRef(0);
  const accountId = useRef<string | null>(null);
  // A ref changes immediately, so a fast double tap cannot save twice.
  const busy = useRef(false);

  const fetchAll = useCallback(async (): Promise<void> => {
    requestNumber.current += 1;
    const request = requestNumber.current;

    try {
      const [connections, statistics, savedChallenges] = await Promise.all([
        friendsRepository.fetchConnections(),
        friendsRepository.fetchStatistics(getTodayDate()),
        privateChallengesRepository.fetchChallenges(),
      ]);

      if (request !== requestNumber.current) {
        return;
      }

      const friendIds = new Set(connections.friends.map(({ id }) => id));

      setOwnUsername(connections.ownUsername);
      setFriends(
        connections.friends.map((friend) => ({
          ...friend,
          ...statistics?.get(friend.id),
        })),
      );
      setRequests(connections.requests);
      setSentRequests(connections.sentRequests);
      setHasStatistics(statistics !== null);
      setChallenges(savedChallenges);
      setSelectedFriends((current) =>
        current.filter((id) => friendIds.has(id)),
      );
      setStatus('ready');
    } catch (error) {
      if (request === requestNumber.current) {
        setLoadError(toCommunityError(error).message);
        setStatus('error');
      }
    }
  }, []);

  const loadFriends = useCallback(async (): Promise<void> => {
    setStatus('loading');
    setMessage(null);
    await fetchAll();
  }, [fetchAll]);

  // Removes the previous user's data after a logout or a different login.
  useEffect(() => {
    const { data } = authRepository.onAuthStateChange((_event, session) => {
      const nextId = session?.user.id ?? null;

      if (nextId === accountId.current) {
        return;
      }

      accountId.current = nextId;
      requestNumber.current += 1;
      setStatus('loading');
      setMessage(null);
      setOwnUsername('');
      setFriends([]);
      setRequests([]);
      setSentRequests([]);
      setHasStatistics(false);
      setChallenges(null);
      setUsername('');
      setSearchQuery('');
      setFriendFilter('All');
      setChallengeName('');
      setSelectedFriends([]);
    });

    return () => data.subscription.unsubscribe();
  }, []);

  // Runs one change at a time, then loads the saved result from Supabase.
  const runAction = async (
    area: FriendsMessageArea,
    action: () => Promise<ActionResult>,
  ): Promise<void> => {
    if (busy.current) {
      return;
    }

    const account = accountId.current;
    busy.current = true;
    setIsBusy(true);
    setMessage(null);

    try {
      const result = await action();

      if (account === accountId.current) {
        setMessage({ area, ...result });
        await fetchAll();
      }
    } catch (error) {
      if (account === accountId.current) {
        setMessage({
          area,
          type: 'error',
          text: toCommunityError(error).message,
        });
      }
    } finally {
      busy.current = false;
      setIsBusy(false);
    }
  };

  const addFriend = async (): Promise<void> => {
    const friendUsername = cleanUsername(username);
    const error = validateFriendUsername(friendUsername, ownUsername);

    if (error) {
      setMessage({ area: 'friends', type: 'error', text: error });
      return;
    }

    await runAction('friends', async () => {
      const result = await friendsRepository.sendRequest(friendUsername);

      if (result === 'sent') {
        setUsername('');
      }

      return getSendMessage(result, friendUsername);
    });
  };

  const answerRequest = async (
    request: FriendRequest,
    accept: boolean,
  ): Promise<void> => {
    await runAction('friends', async () => {
      const answered = await friendsRepository.answerRequest(
        request.requestId,
        accept,
      );

      if (!answered) {
        return { type: 'info', text: 'This request is no longer available.' };
      }

      return accept
        ? { type: 'success', text: `You and ${request.name} are now friends.` }
        : { type: 'info', text: `Request from ${request.name} declined.` };
    });
  };

  const createChallenge = async (): Promise<void> => {
    const error = validateChallenge(challengeName, selectedFriends.length);

    if (error) {
      setMessage({ area: 'form', type: 'error', text: error });
      return;
    }

    await runAction('form', async () => {
      const result = await privateChallengesRepository.createChallenge({
        name: challengeName.trim(),
        type: selectedActivity,
        days: duration,
        friendIds: selectedFriends,
      });

      if (result === 'created') {
        setChallengeName('');
        setSelectedFriends([]);
      }

      return CREATE_MESSAGES[result];
    });
  };

  const answerInvitation = async (
    challenge: PrivateChallenge,
    accept: boolean,
  ): Promise<void> => {
    await runAction('challenges', async () => {
      const answered = await privateChallengesRepository.answerInvitation(
        challenge.id,
        accept,
      );

      if (!answered) {
        return {
          type: 'info',
          text: 'This invitation is no longer available.',
        };
      }

      return accept
        ? { type: 'success', text: `You joined ${challenge.name}.` }
        : { type: 'info', text: `Invitation to ${challenge.name} declined.` };
    });
  };

  const toggleFriend = (id: string): void => {
    setSelectedFriends((current) =>
      current.includes(id)
        ? current.filter((friendId) => friendId !== id)
        : [...current, id],
    );
  };

  const clearFriendFilters = (): void => {
    setSearchQuery('');
    setFriendFilter('All');
  };

  const filteredFriends = useMemo(
    () => filterFriends(friends, searchQuery, friendFilter),
    [friends, searchQuery, friendFilter],
  );

  return {
    status,
    loadError,
    loadFriends,
    isBusy,
    message,
    needsUsername: !ownUsername,
    hasStatistics,
    hasChallenges: challenges !== null,

    challengeTypeOptions: privateChallengeTypes,
    challengeTypesComingSoon,
    durationOptions: challengeDurationOptions,
    maxChallengeName: MAX_CHALLENGE_NAME,
    friendFilterOptions,

    username,
    setUsername,
    addFriend,
    requests,
    sentRequests,
    answerRequest,

    friends,
    filteredFriends,
    friendFilter,
    setFriendFilter,
    searchQuery,
    setSearchQuery,
    hasFriendFilters: searchQuery.trim().length > 0 || friendFilter !== 'All',
    clearFriendFilters,
    mostActiveFriend: getMostActiveFriend(friends),
    totalFriendWorkouts: friends.reduce(
      (total, friend) => total + (friend.workouts ?? 0),
      0,
    ),
    onStreakCount: friends.filter((friend) => (friend.streak ?? 0) > 0).length,

    challengeName,
    setChallengeName,
    selectedActivity,
    setSelectedActivity,
    duration,
    setDuration,
    selectedFriends,
    toggleFriend,
    createChallenge,

    challenges: challenges ?? [],
    activeChallengeCount: (challenges ?? []).filter(
      (challenge) => !challenge.isInvitation && !challenge.isFinished,
    ).length,
    answerInvitation,
  };
}

export type FriendsViewModel = ReturnType<typeof useFriendsViewModel>;
