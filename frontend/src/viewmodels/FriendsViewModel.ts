import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';

import {
  challengeDurationOptions,
  cleanUsername,
  filterFriends,
  friendFilterOptions,
  getMostActiveFriend,
  getUnavailableChallengeTypes,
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
import { getStepSyncDays } from '../models/ActivityTrackingModel';
import { activityRepository } from '../repositories/activityRepository';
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
import { stepService } from '../services/tracking/stepService';
import useDistanceTrackerViewModel from './DistanceTrackerViewModel';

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

// Which challenge types this phone can create, with the reason shown.
const UNAVAILABLE_TYPES = getUnavailableChallengeTypes(Platform.OS);
// Steps are read again at most this often (opening Friends, returning to it).
const STEP_SYNC_GAP_MS = 30_000;

const STEP_ACCESS_NOTES = {
  denied:
    'Allow Motion & Fitness for Expo Go in your iPhone settings so MoveWell can count your steps.',
  unavailable: 'This iPhone cannot share its step count.',
} as const;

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
  // Why steps could not be synced on this iPhone. Null when all is well.
  const [stepNote, setStepNote] = useState<string | null>(null);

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
  // The latest challenges, and the state of the iPhone step sync.
  const latestChallenges = useRef<PrivateChallenge[] | null>(null);
  const stepSyncing = useRef(false);
  const lastStepSync = useRef(0);

  // Returns the loaded challenges, or undefined when nothing was loaded.
  const fetchAll = useCallback(async (): Promise<
    PrivateChallenge[] | null | undefined
  > => {
    requestNumber.current += 1;
    const request = requestNumber.current;

    try {
      const [connections, statistics, savedChallenges] = await Promise.all([
        friendsRepository.fetchConnections(),
        friendsRepository.fetchStatistics(getTodayDate()),
        privateChallengesRepository.fetchChallenges(),
      ]);

      if (request !== requestNumber.current) {
        return undefined;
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
      latestChallenges.current = savedChallenges;
      setSelectedFriends((current) =>
        current.filter((id) => friendIds.has(id)),
      );
      setStatus('ready');

      return savedChallenges;
    } catch (error) {
      if (request === requestNumber.current) {
        setLoadError(toCommunityError(error).message);
        setStatus('error');
      }

      return undefined;
    }
  }, []);

  // Distance is tracked while MoveWell is open; saving reloads the results.
  const tracker = useDistanceTrackerViewModel(async () => {
    await fetchAll();
  });
  const resetTracker = tracker.reset;

  // Reads the iPhone's daily step totals (today and the 6 days before) and
  // saves them, when I am in a Steps challenge. The database counts only the
  // days of each challenge. Nothing happens on Android or the web.
  const syncSteps = useCallback(
    async (list?: PrivateChallenge[] | null): Promise<void> => {
      const current = list === undefined ? latestChallenges.current : list;
      const inStepsChallenge = (current ?? []).some(
        (challenge) => challenge.type === 'Steps' && !challenge.isInvitation,
      );

      if (
        !stepService.isSupported ||
        !inStepsChallenge ||
        stepSyncing.current ||
        Date.now() - lastStepSync.current < STEP_SYNC_GAP_MS
      ) {
        return;
      }

      const account = accountId.current;
      stepSyncing.current = true;

      try {
        const access = await stepService.requestAccess();

        if (account !== accountId.current) return;

        if (access !== 'granted') {
          setStepNote(STEP_ACCESS_NOTES[access]);
          return;
        }

        const days = await stepService.readDays(getStepSyncDays(new Date()));

        if (days.length === 0) {
          setStepNote('Steps could not be read from this iPhone. Try again later.');
          return;
        }

        let saved = 0;

        for (const { day, steps } of days) {
          if (account !== accountId.current) return;

          // A day outside the database's window (time zone edge) is skipped.
          if ((await activityRepository.saveSteps(day, steps)) === 'saved') {
            saved += 1;
          }
        }

        if (account !== accountId.current) return;

        lastStepSync.current = Date.now();
        setStepNote(null);

        if (saved > 0) {
          await fetchAll();
        }
      } catch (error) {
        if (account === accountId.current) {
          setStepNote(
            `Steps could not be synced. ${toCommunityError(error).message}`,
          );
        }
      } finally {
        stepSyncing.current = false;
      }
    },
    [fetchAll],
  );

  const loadFriends = useCallback(async (): Promise<void> => {
    setStatus('loading');
    setMessage(null);
    const loaded = await fetchAll();

    if (loaded !== undefined) {
      void syncSteps(loaded);
    }
  }, [fetchAll, syncSteps]);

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
      latestChallenges.current = null;
      lastStepSync.current = 0;
      setStepNote(null);
      resetTracker();
      setUsername('');
      setSearchQuery('');
      setFriendFilter('All');
      setChallengeName('');
      setSelectedFriends([]);
    });

    return () => data.subscription.unsubscribe();
  }, [resetTracker]);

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

    const type = selectedActivity;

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

    if (type === 'Steps') {
      void syncSteps();
    }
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

    if (accept && challenge.type === 'Steps') {
      void syncSteps();
    }
  };

  // Types this phone cannot create cannot be chosen.
  const chooseActivity = (type: PrivateChallengeType): void => {
    if (!UNAVAILABLE_TYPES[type]) {
      setSelectedActivity(type);
    }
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
    unavailableChallengeTypes: UNAVAILABLE_TYPES,
    stepsUnavailableHere: !stepService.isSupported,
    stepNote,
    syncSteps,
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
    setSelectedActivity: chooseActivity,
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

    tracker,
    // The tracker shows while I am in a running Distance challenge, or while
    // a session is still open.
    showDistanceTracker:
      tracker.status !== 'idle' ||
      tracker.notice !== null ||
      (challenges ?? []).some(
        (challenge) =>
          challenge.type === 'Distance' &&
          !challenge.isInvitation &&
          !challenge.isFinished,
      ),
  };
}

export type FriendsViewModel = ReturnType<typeof useFriendsViewModel>;
