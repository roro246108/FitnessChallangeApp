
import {
  getSupabaseConfigurationError,
  supabase,
} from '../services/supabase/supabaseClient';
import { isParticipationJoinable, normalizeCompletedDays } from '../domain/phase2';
import { utcDateKey } from '../domain/challengeDay';

export type CloudChallenge = {
  id: string;
  title: string;
  description: string;
  category: string;
  durationDays: number;
  goalValue: number | null;
  goalUnit: string | null;
  rules: string;
  rewardPoints: number;
  imageUrl: string | null;
  startDate: string | null;
  endDate: string | null;
  status: string;
  latitude: number | null;
  longitude: number | null;
  locationName: string | null;
  participantCount: number | null;
};

export type CloudParticipation = {
  id: string;
  challengeId: string;
  status: string;
  progress: number;
  joinedAt: string;
  completedAt: string | null;
  challenge: CloudChallenge;
  completedDays: number[];
};

export type ChallengeRecord = {
  id: string;
  title: string;
  description: string;
  category: string;
  duration_days: number;
  goal_value: number | null;
  goal_unit: string | null;
  rules: string;
  reward_points: number;
  image_url: string | null;
  start_date: string | null;
  end_date: string | null;
  status: string;
  latitude: number | null;
  longitude: number | null;
  location_name: string | null;
  participant_count: number | null;
};

type ChallengeRow = {
  id: string;
  title: string;
  description: string | null;
  category: string;
  duration_days: number;
  goal_value: number | null;
  goal_unit: string | null;
  rules: string | null;
  reward_points: number;
  image_url: string | null;
  start_date: string | null;
  end_date: string | null;
  status: string;
  latitude: number | null;
  longitude: number | null;
  location_name: string | null;
};

const CHALLENGE_COLUMNS =
  'id, title, description, category, duration_days, goal_value, goal_unit, rules, reward_points, image_url, start_date, end_date, status, latitude, longitude, location_name';

const LEGACY_STEP_ID = 'steps-7';
const LEGACY_STEP_TITLE = '7-Day Step Challenge';

const config = () => {
  const message = getSupabaseConfigurationError();

  if (message) {
    throw new Error(message);
  }
};

async function userId() {
  config();

  const { data, error } = await supabase.auth.getUser();

  if (error || !data.user) {
    throw new Error('Sign in to access challenges.');
  }

  return data.user.id;
}

function mapChallenge(row: ChallengeRow): CloudChallenge {
  return {
    id: row.id,
    title: row.title,
    description: row.description ?? '',
    category: row.category,
    durationDays: Number(row.duration_days),
    goalValue: row.goal_value === null ? null : Number(row.goal_value),
    goalUnit: row.goal_unit ?? null,
    rules: row.rules ?? '',
    rewardPoints: Number(row.reward_points),
    imageUrl: row.image_url,
    startDate: row.start_date,
    endDate: row.end_date,
    status: row.status,
    latitude: row.latitude === null ? null : Number(row.latitude),
    longitude: row.longitude === null ? null : Number(row.longitude),
    locationName: row.location_name,
    participantCount: null,
  };
}

function friendly(error: unknown): Error {
  console.warn('Supabase challenge operation failed:', error);

  if (
    error instanceof Error &&
    /^(Sign in|Supabase is not configured|This challenge|You already joined|There is no active enrollment|Challenge dates are not configured|Join this challenge|Enter valid challenge progress)/.test(
      error.message,
    )
  ) {
    return error;
  }

  // Supabase errors are plain objects ({ message, details, hint, code }), not Error instances.
  // Show the real reason so problems like a blocked join can be diagnosed.
  const detail =
    error && typeof error === 'object' && 'message' in error && typeof (error as { message: unknown }).message === 'string'
      ? (error as { message: string }).message
      : '';
  return new Error(
    detail
      ? `Challenges could not be loaded or updated: ${detail}`
      : 'Challenges could not be loaded or updated. Check your connection and try again.',
  );
}

async function resolveChallengeId(
  idOrLegacy: string,
): Promise<string> {
  const normalized = idOrLegacy.trim();

  if (!normalized) {
    throw new Error('Choose a valid challenge.');
  }

  if (normalized === LEGACY_STEP_ID) {
    const { data, error } = await supabase
      .from('challenges')
      .select('id')
      .eq('title', LEGACY_STEP_TITLE)
      .limit(2);

    if (error) throw error;

    if (data?.length === 1) {
      return data[0].id;
    }

    throw new Error(
      'This challenge is unavailable. Refresh the challenge list and try again.',
    );
  }

  return normalized;
}

async function findParticipation(
  challengeId: string,
  uid: string,
) {
  const { data, error } = await supabase
    .from('challenge_participants')
    .select(
      'id,challenge_id,user_id,joined_at,status,progress,completed_at',
    )
    .eq('challenge_id', challengeId)
    .eq('user_id', uid)
    .maybeSingle();

  if (error) throw error;

  return data;
}

async function dayRows(participantId: string) {
  const { data, error } = await supabase
    .from('challenge_progress')
    .select('day_number,progress_date,progress_value')
    .eq('participant_id', participantId)
    .order('progress_date');

  if (error) throw error;

  return (data ?? []) as {
    day_number: number;
    progress_date: string;
    progress_value: number;
  }[];
}

export const challengeRepository = {
  async getCatalog(): Promise<CloudChallenge[]> {
    try {
      config();

      const { data, error } = await supabase
        .from('challenges')
        .select(CHALLENGE_COLUMNS)
        .in('status', ['active', 'upcoming'])
        .order('start_date', { ascending: true });

      if (error) throw error;

      return await Promise.all(
        ((data ?? []) as ChallengeRow[]).map((row) => mapChallenge(row)),
      );
    } catch (error) {
      throw friendly(error);
    }
  },

  async getChallenge(
    idOrLegacy: string,
  ): Promise<CloudChallenge> {
    try {
      config();

      let query = supabase.from('challenges').select(CHALLENGE_COLUMNS);

      if (idOrLegacy === LEGACY_STEP_ID) {
        query = query.eq(
          'title',
          LEGACY_STEP_TITLE,
        ) as typeof query;
      } else {
        query = query.eq('id', idOrLegacy) as typeof query;
      }

      const { data, error } = await query.maybeSingle();

      if (error) throw error;

      if (!data) {
        throw new Error(
          'This challenge is no longer available. Refresh and try again.',
        );
      }

      const challenge = mapChallenge(data as ChallengeRow);

      return challenge;
    } catch (error) {
      throw friendly(error);
    }
  },

  async getParticipation(
    idOrLegacy: string,
  ): Promise<CloudParticipation | null> {
    try {
      const uid = await userId();
      const id = await resolveChallengeId(idOrLegacy);

      const p = await findParticipation(id, uid);

      if (!p) return null;

      const [challenge, progress] = await Promise.all([
        this.getChallenge(id),
        dayRows(p.id),
      ]);

      return {
        id: p.id,
        challengeId: id,
        status: p.status,
        progress: Number(p.progress ?? 0),
        joinedAt: p.joined_at,
        completedAt: p.completed_at,
        challenge,
        completedDays: normalizeCompletedDays(
          progress
            .filter((item) => Number(item.progress_value) > 0)
            .map((item) => Number(item.day_number)),
          challenge.durationDays,
        ),
      };
    } catch (error) {
      throw friendly(error);
    }
  },

  async getMyChallenges(): Promise<CloudParticipation[]> {
    try {
      const uid = await userId();

      const {
        data: participants,
        error,
      } = await supabase
        .from('challenge_participants')
        .select(
          'id,challenge_id,user_id,joined_at,status,progress,completed_at',
        )
        .eq('user_id', uid)
        .in('status', ['joined', 'completed', 'withdrawn'])
        .order('joined_at', { ascending: false });

      if (error) throw error;

      const rows = participants ?? [];

      if (!rows.length) return [];

      const ids = [
        ...new Set(rows.map((row) => row.challenge_id)),
      ];

      const {
        data: challengeRows,
        error: challengeError,
      } = await supabase
        .from('challenges')
        .select(CHALLENGE_COLUMNS)
        .in('id', ids);

      if (challengeError) throw challengeError;

      const byId = new Map(
        ((challengeRows ?? []) as ChallengeRow[]).map(
          (row) => [row.id, mapChallenge(row)],
        ),
      );

      const participantIds = rows.map((row) => row.id);
      const { data: progressRows, error: progressError } = await supabase
        .from('challenge_progress')
        .select('participant_id,day_number,progress_value')
        .in('participant_id', participantIds);
      if (progressError) throw progressError;
      const daysByParticipant = new Map<string, number[]>();
      for (const progress of progressRows ?? []) {
        if (Number(progress.progress_value) <= 0) continue;
        const days = daysByParticipant.get(progress.participant_id) ?? [];
        days.push(Number(progress.day_number));
        daysByParticipant.set(progress.participant_id, days);
      }

      return rows.flatMap((p) => {
          const challenge = byId.get(p.challenge_id);

          if (!challenge) return [];

          return [
            ({
              id: p.id,
              challengeId: p.challenge_id,
              status: p.status,
              progress: Number(p.progress ?? 0),
              joinedAt: p.joined_at,
              completedAt: p.completed_at,
              challenge,
              completedDays: normalizeCompletedDays(daysByParticipant.get(p.id) ?? [], challenge.durationDays),
            }),
          ];
        });
    } catch (error) {
      throw friendly(error);
    }
  },

  async join(idOrLegacy: string): Promise<void> {
    try {
      const uid = await userId();
      const id = await resolveChallengeId(idOrLegacy);
      const challenge = await this.getChallenge(id);
      const today = utcDateKey();

      if (
        challenge.status !== 'active' &&
        challenge.status !== 'upcoming'
      ) {
        throw new Error(
          'This challenge is not open for enrollment.',
        );
      }

      if (challenge.endDate && challenge.endDate < today) {
        throw new Error('This challenge has already ended.');
      }

      if (
        challenge.startDate &&
        challenge.startDate > today &&
        challenge.status === 'active'
      ) {
        throw new Error(
          'This challenge is not available yet.',
        );
      }

      const existing = await findParticipation(id, uid);

      if (!isParticipationJoinable(existing?.status ?? null)) {
        throw new Error(
          'You already joined this challenge.',
        );
      }

      if (existing) {
        const { error } = await supabase
          .from('challenge_participants')
          // Rejoining may only change the status: the database treats joined_at,
          // progress and completed_at as server-controlled and rejects edits to them.
          .update({ status: 'joined' })
          .eq('id', existing.id)
          .eq('user_id', uid);

        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('challenge_participants')
          .insert({
            challenge_id: id,
            user_id: uid,
            status: 'joined',
            progress: 0,
          });

        if (error) throw error;
      }
    } catch (error) {
      throw friendly(error);
    }
  },

  async withdraw(idOrLegacy: string): Promise<void> {
    try {
      const uid = await userId();
      const id = await resolveChallengeId(idOrLegacy);
      const p = await findParticipation(id, uid);

      if (!p || p.status !== 'joined') {
        throw new Error(
          'There is no active enrollment to withdraw from.',
        );
      }

      const { error } = await supabase
        .from('challenge_participants')
        .update({ status: 'withdrawn' })
        .eq('id', p.id)
        .eq('user_id', uid);

      if (error) throw error;
    } catch (error) {
      throw friendly(error);
    }
  },

  async getSaved(
    idOrLegacy: string,
  ): Promise<boolean> {
    try {
      const uid = await userId();
      const id = await resolveChallengeId(idOrLegacy);

      const { data, error } = await supabase
        .from('saved_challenges')
        .select('id')
        .eq('user_id', uid)
        .eq('challenge_id', id)
        .maybeSingle();

      if (error) throw error;

      return !!data;
    } catch (error) {
      throw friendly(error);
    }
  },

  async setSaved(
    idOrLegacy: string,
    saved: boolean,
  ): Promise<void> {
    try {
      const uid = await userId();
      const id = await resolveChallengeId(idOrLegacy);

      if (saved) {
        const { error } = await supabase
          .from('saved_challenges')
          .upsert(
            {
              user_id: uid,
              challenge_id: id,
            },
            {
              onConflict: 'user_id,challenge_id',
              ignoreDuplicates: true,
            },
          );

        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('saved_challenges')
          .delete()
          .eq('user_id', uid)
          .eq('challenge_id', id);

        if (error) throw error;
      }
    } catch (error) {
      throw friendly(error);
    }
  },

  async setDayProgress(
    idOrLegacy: string,
    day: number,
    completed: boolean,
  ): Promise<void> {
    try {
      await userId();
      const id = await resolveChallengeId(idOrLegacy);
      if (!Number.isSafeInteger(day) || day < 1) throw new Error('Enter valid challenge progress.');
      const { error } = await supabase.rpc('record_challenge_day_progress', {
        p_challenge_id: id,
        p_day_number: day,
        p_completed: completed,
      });
      if (error) throw error;
    } catch (error) {
      throw friendly(error);
    }
  },
};

export async function getChallengesFromDatabase(): Promise<ChallengeRecord[]> {
  const challenges = await challengeRepository.getCatalog();

  return challenges.map((challenge) => ({
    id: challenge.id,
    title: challenge.title,
    description: challenge.description,
    category: challenge.category,
    duration_days: challenge.durationDays,
    goal_value: challenge.goalValue,
    goal_unit: challenge.goalUnit,
    rules: challenge.rules,
    reward_points: challenge.rewardPoints,
    image_url: challenge.imageUrl,
    start_date: challenge.startDate,
    end_date: challenge.endDate,
    status: challenge.status,
    latitude: challenge.latitude,
    longitude: challenge.longitude,
    location_name: challenge.locationName,
    participant_count: challenge.participantCount,
  }));
}
