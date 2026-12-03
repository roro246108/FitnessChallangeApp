import { useCallback, useEffect, useMemo, useState } from 'react';
import { mockChallenge } from '../data/mockChallenge';
import {
  saveChallengeProgress,
  readChallengeProgress,
} from '../data/challengeProgress';
import { getChallenges } from '../models/ActivityModel';
import { ChallengeTab } from '../models/challenge';
import type { Challenge } from '../models/challenge';
import {
  getChallengeByIdFromDatabase,
  type ChallengeRecord,
} from '../repositories/challengeRepository';


export type DetailsTab = ChallengeTab | 'Community';
export const CHALLENGE_TABS: readonly DetailsTab[] = ['Rules', 'Details', 'Rewards', 'Community'];

export function useChallengeViewModel(challengeId?: string) {
  const key = challengeId ?? 'default';

    const [tab, setTab] = useState<DetailsTab>('Rules');
  const [joined, setJoined] = useState(false);
  const [days, setDays] = useState<number[]>([]);
  const [ready, setReady] = useState(false);
  const [databaseChallenge, setDatabaseChallenge] =
    useState<ChallengeRecord | null>(null);
  const [challengeLoading, setChallengeLoading] = useState(() =>
    Boolean(challengeId && !getChallenges().some((item) => item.id === challengeId)),
  );
  const [challengeError, setChallengeError] = useState<string | null>(null);

  const mockSelection = useMemo(
    () => getChallenges().find((item) => item.id === challengeId),
    [challengeId],
  );

  const loadChallenge = useCallback(async () => {
    if (!challengeId || mockSelection) {
      setDatabaseChallenge(null);
      setChallengeError(null);
      setChallengeLoading(false);
      return;
    }

    setChallengeLoading(true);
    setChallengeError(null);
    try {
      const record = await getChallengeByIdFromDatabase(challengeId);
      if (!record) {
        setDatabaseChallenge(null);
        setChallengeError('This challenge could not be found.');
      } else {
        setDatabaseChallenge(record);
      }
    } catch (error) {
      console.error('Failed to load challenge details:', error);
      setDatabaseChallenge(null);
      setChallengeError('We could not load this challenge. Check your connection and try again.');
    } finally {
      setChallengeLoading(false);
    }
  }, [challengeId, mockSelection]);

  useEffect(() => {
    const timer = setTimeout(() => void loadChallenge(), 0);
    return () => clearTimeout(timer);
  }, [loadChallenge]);

  // load what was saved for this challenge
  useEffect(() => {
    let cancelled = false;
    setReady(false);
    (async () => {
      try {
        const all = await readChallengeProgress();
        const mine = all[key];
        if (!cancelled) {
          setJoined(mine ? mine.joined : false);
          setDays(mine ? mine.days : []);
        }
      } catch (error) {
        console.warn('Unable to load challenge progress:', error);
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [key]);

  // save whenever joined/days change (only after the load finished)
  useEffect(() => {
    if (!ready) return;
    (async () => {
      try {
        await saveChallengeProgress(key, {
          joined,
          days,
          ...(joined ? {} : { completedDates: {} }),
        });
      } catch (error) {
        console.warn('Unable to save challenge progress:', error);
      }
    })();
  }, [joined, days, ready, key]);

  const toggleJoin = () => {
    if (joined) setDays([]); // withdrawing clears the progress
    setJoined((v) => !v);
  };

  const toggleDay = (day: number) =>
    setDays((cur) => (cur.includes(day) ? cur.filter((d) => d !== day) : [...cur, day]));

  // Demo IDs retain their existing mock content. Database IDs use database fields.
  const challenge = useMemo<Challenge | null>(() => {
    if (databaseChallenge) {
      const durationDays = databaseChallenge.duration_days;
      const goalValue = Number(databaseChallenge.goal_value);
      const target = `${goalValue} ${databaseChallenge.goal_unit}`;
      const reward = `${databaseChallenge.reward_points} pts`;
      const today = new Date();
      const end = new Date(`${databaseChallenge.end_date}T23:59:59`);
      const remaining = Math.max(0, end.getTime() - today.getTime());
      const elapsed = Math.max(0, today.getTime() - new Date(`${databaseChallenge.start_date}T00:00:00`).getTime());
      const elapsedDays = Math.min(durationDays, Math.floor(elapsed / 86_400_000));
      const rules = databaseChallenge.rules
        .split(/\r?\n/)
        .map((rule) => rule.trim())
        .filter(Boolean);

      return {
        ...mockChallenge,
        category: databaseChallenge.category,
        title: databaseChallenge.title,
        durationDays,
        level: 'All levels',
        participants: 0,
        description: databaseChallenge.description,
        endsIn: {
          days: Math.floor(remaining / 86_400_000),
          hours: Math.floor((remaining % 86_400_000) / 3_600_000),
          minutes: Math.floor((remaining % 3_600_000) / 60_000),
        },
        elapsedDays,
        target,
        reward,
        rules: rules.length > 0 ? rules : [databaseChallenge.description],
        details: [
          { icon: 'calendar-outline', title: 'Duration', subtitle: `${durationDays} days` },
          { icon: 'speedometer-outline', title: 'Daily target', subtitle: target },
          { icon: 'trophy-outline', title: 'Reward', subtitle: reward },
        ],
        rewards: [
          { icon: 'trophy-outline', title: 'Challenge reward', subtitle: reward },
        ],
      };
    }

    const selected = mockSelection;
    if (!selected) return challengeLoading || challengeError ? null : mockChallenge;

    const participantLabel = selected.participants.trim().toUpperCase();
    const participantValue = Number.parseFloat(participantLabel);
    const participants = participantLabel.endsWith('K')
      ? Math.round(participantValue * 1000)
      : participantValue;
    const targetByCategory = {
      Steps: '10K steps',
      Cardio: '30 min',
      Strength: '1 workout',
      Flexibility: '20 min',
    } as const;
    const rewardPoints = `${selected.reward} points`;

    return {
      ...mockChallenge,
      title: selected.title,
      description: selected.description,
      category: selected.category,
      durationDays: selected.duration,
      participants: Number.isFinite(participants)
        ? participants
        : mockChallenge.participants,
      elapsedDays: selected.day,
      target: targetByCategory[selected.category],
      reward: `${selected.reward} pts`,
      rules: [
        selected.description,
        `Complete the daily target for all ${selected.duration} days.`,
        'Submit workout evidence to track your progress.',
        `Earn ${rewardPoints} when you complete the challenge.`,
      ],
      details: [
        {
          icon: 'calendar-outline',
          title: 'Duration',
          subtitle: `${selected.duration} days`,
        },
        {
          icon: 'speedometer-outline',
          title: 'Daily target',
          subtitle: targetByCategory[selected.category],
        },
        {
          icon: 'people-outline',
          title: 'Participants',
          subtitle: `${selected.participants} joined`,
        },
      ],
      rewards: [
        {
          icon: 'trophy-outline',
          title: 'Challenge badge',
          subtitle: 'Shown on your profile',
        },
        {
          icon: 'star-outline',
          title: rewardPoints,
          subtitle: 'Added when you finish',
        },
        {
          icon: 'ribbon-outline',
          title: 'Top 10 bonus',
          subtitle: '+100 extra points',
        },
      ],
    } as typeof mockChallenge;
  }, [challengeError, challengeLoading, databaseChallenge, mockSelection]);

  return {
    challenge,
    challengeLoading,
    challengeError,
    loadChallenge,
    joined,
    toggleJoin,
    tab,
    setTab,
    days,
    toggleDay,
  };
}
