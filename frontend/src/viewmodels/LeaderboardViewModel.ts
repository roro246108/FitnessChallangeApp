Here's the full file:

```typescript
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ImageSourcePropType } from 'react-native';

import {
  getAchievementProgress,
  leaderboardFilters,
  rankEntries,
  rankingPeriods,
  type Achievement,
  type LeaderboardEntry,
  type LeaderboardFilter,
  type RankingPeriod,
  type Reward,
} from '../models/LeaderboardModel';
import {
  countMorningWorkouts,
  getProfileLevel,
  getStreak,
  getTotalPoints,
  type ProfileRecords,
} from '../models/ProfileModel';
import { getTodayDate } from '../models/WorkoutModel';
import { authRepository } from '../repositories/authRepository';
import { toCommunityError } from '../repositories/communityErrors';
import {
  leaderboardRepository,
  type Catalog,
  type RedeemResult,
  type Wallet,
} from '../repositories/leaderboardRepository';
import { profileRepository } from '../repositories/profileRepository';

export type LeaderboardStatus = 'loading' | 'ready' | 'error';

export interface RewardState extends Reward {
  redeemed: boolean;
  canRedeem: boolean;
  pointsNeeded: number;
  outOfStock: boolean;
}

export interface LeaderboardEmptyState {
  title: string;
  message: string;
  actionLabel: string;
}

// App.tsx still passes these. The rankings now come from Supabase, so they
// are not used.
export interface LeaderboardFriendProfile {
  username: string;
  name: string;
  initials: string;
  color: string;
  avatar?: ImageSourcePropType;
  points?: number;
  streak?: number;
}

export interface LeaderboardViewModelOptions {
  currentUserName?: string;
  currentUserUsername?: string;
  currentUserInitials?: string;
  currentUserAvatarUrl?: string | null;
  friends?: LeaderboardFriendProfile[];
}

export type RedemptionMessageType = 'info' | 'success' | 'error';

const REDEEM_MESSAGES: Record<
  RedeemResult,
  { type: RedemptionMessageType; text: string }
> = {
  redeemed: { type: 'success', text: 'Reward redeemed.' },
  already_redeemed: {
    type: 'info',
    text: 'You already redeemed this reward.',
  },
  not_enough_points: {
    type: 'error',
    text: 'You do not have enough points for this reward.',
  },
  out_of_stock: { type: 'error', text: 'This reward is out of stock.' },
  unavailable: {
    type: 'error',
    text: 'This reward is no longer available.',
  },
};

const PERIOD_LABELS: Record<RankingPeriod, string> = {
  Weekly: 'this week',
  Monthly: 'this month',
  'All Time': 'all time',
};

// The rankings, badges and rewards of the logged-in user, from Supabase.
export default function useLeaderboardViewModel(
  _unusedOptions: LeaderboardViewModelOptions = {},
) {
  const [status, setStatus] = useState<LeaderboardStatus>('loading');
  const [loadError, setLoadError] = useState('');
  const [records, setRecords] = useState<ProfileRecords | null>(null);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  // Null while the database does not have these functions.
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [ranking, setRanking] = useState<LeaderboardEntry[] | null>(null);
  const [rankingLoading, setRankingLoading] = useState(false);
  const [today, setToday] = useState(getTodayDate);

  const [period, setPeriodState] = useState<RankingPeriod>('Weekly');
  const [filter, setFilterState] = useState<LeaderboardFilter>('Everyone');
  const [showAllRankings, setShowAllRankings] = useState(false);
  const [showAllAchievements, setShowAllAchievements] = useState(false);
  const [selectedAchievementId, setSelectedAchievementId] = useState<
    string | null
  >(null);

  const [isRedeeming, setIsRedeeming] = useState(false);
  const [message, setMessage] = useState<{
    text: string;
    type: RedemptionMessageType;
  }>({ text: '', type: 'info' });

  // A newer request or another account makes older replies useless.
  const requestNumber = useRef(0);
  const rankingRequest = useRef(0);
  const accountId = useRef<string | null>(null);
  const busy = useRef(false);
  // The tab chosen last. Read when the ranking is requested, so a tab chosen
  // while the page is loading is not replaced by the older choice.
  const choice = useRef<{ period: RankingPeriod; filter: LeaderboardFilter }>({
    period: 'Weekly',
    filter: 'Everyone',
  });

  const loadRanking = useCallback(
    async (nextPeriod: RankingPeriod, nextFilter: LeaderboardFilter) => {
      rankingRequest.current += 1;
      const request = rankingRequest.current;
      setRankingLoading(true);

      try {
        const rows = await leaderboardRepository.fetchRanking(
          nextPeriod,
          nextFilter,
        );

        if (request === rankingRequest.current) {
          setRanking(rows === null ? null : rankEntries(rows));
        }
      } catch (error) {
        // A newer request replaced this one, so its error no longer matters.
        if (request === rankingRequest.current) {
          throw error;
        }
      } finally {
        if (request === rankingRequest.current) {
          setRankingLoading(false);
        }
      }
    },
    [],
  );

  // Badges are saved first, so their points are part of everything shown.
  const fetchAll = useCallback(async (): Promise<void> => {
    requestNumber.current += 1;
    const request = requestNumber.current;
    const currentDate = getTodayDate();

    try {
      await leaderboardRepository.claimAchievements();

      const [nextRecords, nextCatalog, nextWallet] = await Promise.all([
        profileRepository.fetchRecords(currentDate),
        leaderboardRepository.fetchCatalog(),
        leaderboardRepository.fetchWallet(),
        loadRanking(choice.current.period, choice.current.filter),
      ]);

      if (request !== requestNumber.current) {
        return;
      }

      setToday(currentDate);
      setRecords(nextRecords);
      setCatalog(nextCatalog);
      setWallet(nextWallet);
      setStatus('ready');
    } catch (error) {
      if (request === requestNumber.current) {
        setLoadError(toCommunityError(error).message);
        setStatus('error');
      }
    }
  }, [loadRanking]);

  const load = useCallback(async (): Promise<void> => {
    setStatus('loading');
    setMessage({ text: '', type: 'info' });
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
      rankingRequest.current += 1;
      setStatus('loading');
      setRecords(null);
      setCatalog(null);
      setWallet(null);
      setRanking(null);
      setRankingLoading(false);
      setMessage({ text: '', type: 'info' });
      setSelectedAchievementId(null);
    });

    return () => data.subscription.unsubscribe();
  }, []);

  const reloadRanking = (): void => {
    setShowAllRankings(false);

    // While the page is loading, the new choice replaces the ranking that is
    // being loaded. After an error, "Try again" loads the chosen tab.
    if (status === 'error') {
      return;
    }

    loadRanking(choice.current.period, choice.current.filter).catch((error: unknown) => {
      setLoadError(toCommunityError(error).message);
      setStatus('error');
    });
  };

  const setPeriod = (nextPeriod: RankingPeriod): void => {
    choice.current = { ...choice.current, period: nextPeriod };
    setPeriodState(nextPeriod);
    reloadRanking();
  };

  const setFilter = (nextFilter: LeaderboardFilter): void => {
    choice.current = { ...choice.current, filter: nextFilter };
    setFilterState(nextFilter);
    reloadRanking();
  };

  const totalPoints = records ? getTotalPoints(records) : 0;
  const streak = records ? getStreak(records.workouts, today) : 0;

  const achievements = useMemo<Achievement[]>(() => {
    if (!catalog || !records) {
      return [];
    }

    const measured = {
      workouts: records.workouts,
      workoutCount: records.workoutCount,
      completedChallenges: records.challenges.filter(
        (challenge) => challenge.isCompleted,
      ).length,
      totalSteps: records.totalSteps,
      morningWorkouts: countMorningWorkouts(records.workouts),
    };

    return catalog.achievements.map((item) => ({
      id: item.id,
      title: item.title,
      description: item.description,
      icon: item.icon,
      unlocked: item.unlocked,
      points: item.points,
      ...getAchievementProgress(item.criteria, item.unlocked, measured),
    }));
  }, [catalog, records]);

  const availablePoints = wallet?.available ?? totalPoints;

  const rewardStates = useMemo<RewardState[]>(
    () =>
      (catalog?.rewards ?? []).map((reward) => {
        const redeemed = wallet?.redeemedIds.includes(reward.id) ?? false;
        const outOfStock = reward.stock !== null && reward.stock <= 0;

        return {
          ...reward,
          redeemed,
          outOfStock,
          canRedeem:
            wallet !== null &&
            !redeemed &&
            !outOfStock &&
            availablePoints >= reward.cost,
          pointsNeeded: Math.max(0, reward.cost - availablePoints),
        };
      }),
    [catalog, wallet, availablePoints],
  );

  const users = ranking ?? [];
  const currentUser = users.find((user) => user.isCurrentUser);
  const currentRank = currentUser?.rank ?? 0;
  const nextRankUser = currentUser
    ? [...users].reverse().find((user) => user.points > currentUser.points)
    : undefined;
  const pointsToNextRank =
    currentUser && nextRankUser ? nextRankUser.points - currentUser.points : 0;
  const rankProgress =
    currentUser && nextRankUser
      ? Math.min(
          100,
          Math.round((currentUser.points / nextRankUser.points) * 100),
        )
      : 100;

  const onlyMe = users.length === 1 && currentUser !== undefined;

  // While the first ranking is still on its way, "Updating rankings..." is
  // shown instead of a message.
  const emptyState: LeaderboardEmptyState | null =
    ranking === null && rankingLoading
      ? null
      : ranking === null
      ? {
          title: 'Rankings are not available yet',
          message:
            'Other members’ points cannot be read from the database yet. Your own points, badges and rewards are shown below.',
          actionLabel: 'Try again',
        }
      : filter === 'Friends' && (users.length === 0 || onlyMe)
        ? {
            title: 'No friends to rank yet',
            message:
              'Accept a friend request or add a friend to see how you compare.',
            actionLabel: 'Show everyone',
          }
        : filter === '30-Day Challenge' && users.length === 0
          ? {
              title: 'No 30-day rankings yet',
              message:
                'Nobody has joined an active 30-day challenge yet. Browse challenges to find one.',
              actionLabel: 'Browse challenges',
            }
          : users.length === 0
            ? {
                title: 'No rankings available',
                message: 'There are no members to rank right now.',
                actionLabel: 'Show everyone',
              }
            : null;

  const redeemReward = async (rewardId: string): Promise<void> => {
    const reward = rewardStates.find((item) => item.id === rewardId);

    if (!reward || busy.current) {
      return;
    }

    if (wallet === null) {
      setMessage({
        type: 'info',
        text: 'Redeeming rewards is not available yet.',
      });
      return;
    }

    if (reward.redeemed) {
      setMessage(REDEEM_MESSAGES.already_redeemed);
      return;
    }

    if (!reward.canRedeem) {
      setMessage(
        reward.outOfStock
          ? REDEEM_MESSAGES.out_of_stock
          : {
              type: 'error',
              text: `You need ${reward.pointsNeeded.toLocaleString()} more points to redeem this reward.`,
            },
      );
      return;
    }

    const account = accountId.current;
    busy.current = true;
    setIsRedeeming(true);
    setMessage({ text: '', type: 'info' });

    try {
      // The database's answer is the real result. Reloading the balance and
      // stock afterwards is separate, so a failed reload can never turn a
      // saved redemption into an error message.
      const result = await leaderboardRepository.redeemReward(rewardId);
      let refreshed: [Wallet | null, Catalog] | null = null;

      try {
        refreshed = await Promise.all([
          leaderboardRepository.fetchWallet(),
          leaderboardRepository.fetchCatalog(),
        ]);
      } catch {
        refreshed = null;
      }

      if (account === accountId.current) {
        if (refreshed) {
          setWallet(refreshed[0]);
          setCatalog(refreshed[1]);
        } else if (result === 'redeemed') {
          // Shows the confirmed redemption until the next load.
          setWallet((current) =>
            current && {
              available: current.available - reward.cost,
              redeemedIds: [...current.redeemedIds, reward.id],
            },
          );
          setCatalog((current) =>
            current && {
              ...current,
              rewards: current.rewards.map((item) =>
                item.id === reward.id && item.stock !== null
                  ? { ...item, stock: Math.max(0, item.stock - 1) }
                  : item,
              ),
            },
          );
        }

        if (result !== 'redeemed') {
          setMessage(REDEEM_MESSAGES[result]);
        } else if (refreshed) {
          setMessage({
            type: 'success',
            text: `${reward.title} redeemed. ${(
              refreshed[0]?.available ?? 0
            ).toLocaleString()} points remain available.`,
          });
        } else {
          setMessage({
            type: 'success',
            text: `${reward.title} redeemed. Your balance could not be refreshed; open Leaderboard again to see it.`,
          });
        }
      }
    } catch (error) {
      if (account === accountId.current) {
        setMessage({ type: 'error', text: toCommunityError(error).message });
      }
    } finally {
      busy.current = false;
      setIsRedeeming(false);
    }
  };

  const toggleAchievement = (achievementId: string): void => {
    setSelectedAchievementId((current) =>
      current === achievementId ? null : achievementId,
    );
  };

  const toggleShowAllAchievements = (): void => {
    if (showAllAchievements) {
      setSelectedAchievementId(null);
    }

    setShowAllAchievements((current) => !current);
  };

  return {
    status,
    loadError,
    load,
    rankingLoading,
    canRank: ranking !== null,
    canRedeem: wallet !== null,
    isRedeeming,

    periods: rankingPeriods,
    filters: leaderboardFilters,
    period,
    setPeriod,
    filter,
    setFilter,
    emptyState,
    users,
    podium: users.slice(0, 3),
    visibleRankings: showAllRankings ? users.slice(3) : users.slice(3, 6),
    hasMoreRankings: users.length > 6,
    showAllRankings,
    toggleShowAllRankings: (): void =>
      setShowAllRankings((current) => !current),
    currentUser,
    currentRank,
    nextRankUser,
    rankProgress,
    pointsToNextRank,
    periodLabel: PERIOD_LABELS[period],

    achievements,
    visibleAchievements: showAllAchievements
      ? achievements
      : achievements.slice(0, 3),
    hasMoreAchievements: achievements.length > 3,
    showAllAchievements,
    toggleShowAllAchievements,
    selectedAchievement:
      achievements.find((item) => item.id === selectedAchievementId) ?? null,
    toggleAchievement,
    unlockedCount: achievements.filter((item) => item.unlocked).length,
    streak,
    levelInfo: getProfileLevel(totalPoints),
    totalPoints,

    availablePoints,
    rewards: rewardStates,
    redeemReward,
    redemptionMessage: message.text,
    redemptionMessageType: message.type,
  };
}

export type LeaderboardViewModel = ReturnType<
  typeof useLeaderboardViewModel
>;
```