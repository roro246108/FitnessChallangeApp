
import {
  getSupabaseConfigurationError,
  supabase,
} from '../services/supabase/supabaseClient';

export type CloudChallenge = {
  id: string;
  title: string;
  description: string;
  category: string;
  durationDays: number;
  goalValue: number;
  goalUnit: string;
  rules: string;
  rewardPoints: number;
  imageUrl: string | null;
  startDate: string | null;
  endDate: string | null;
  status: string;
  latitude: number | null;
  longitude: number | null;
  locationName: string | null;
  participantCount: number;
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
  goal_value: number;
  goal_unit: string;
  rules: string;
  reward_points: number;
  image_url: string | null;
  start_date: string | null;
  end_date: string | null;
  status: string;
  latitude: number | null;
  longitude: number | null;
  location_name: string | null;
  participant_count: number;
};

type ChallengeRow = {
  id: string;
  title: string;
  description: string;
  category: string;
  duration_days: number;
  goal_value: number;
  goal_unit: string;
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

const localDateKey = () => {
  const date = new Date();

  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(
    2,
    '0',
  )}-${String(date.getDate()).padStart(2, '0')}`;
};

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
    description: row.description,
    category: row.category,
    durationDays: Number(row.duration_days),
    goalValue: Number(row.goal_value),
    goalUnit: row.goal_unit,
    rules: row.rules ?? '',
    rewardPoints: Number(row.reward_points),
    imageUrl: row.image_url,
    startDate: row.start_date,
    endDate: row.end_date,
    status: row.status,
    latitude: row.latitude === null ? null : Number(row.latitude),
    longitude: row.longitude === null ? null : Number(row.longitude),
    locationName: row.location_name,
    participantCount: 0,
  };
}

async function getParticipantCount(
  challengeId: string,
): Promise<number> {
  const { count, error } = await supabase
    .from('challenge_participants')
    .select('id', { count: 'exact', head: true })
    .eq('challenge_id', challengeId)
    .in('status', ['active', 'completed']);

  if (error) {
    console.warn(
      'Challenge participant count is unavailable:',
      error,
    );

    return 0;
  }

  return count ?? 0;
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

  return new Error(
    'Challenges could not be loaded or updated. Check your connection and try again.',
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
        ((data ?? []) as ChallengeRow[]).map(async (row) => ({
          ...mapChallenge(row),
          participantCount: await getParticipantCount(row.id),
        })),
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

      return {
        ...challenge,
        participantCount: await getParticipantCount(challenge.id),
      };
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
        completedDays: [
          ...new Set(
            progress
              .map((item) => Number(item.day_number))
              .filter(
                (day) => Number.isInteger(day) && day > 0,
              ),
          ),
        ],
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
        .in('status', ['active', 'completed'])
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

      const counts = new Map(
        await Promise.all(
          ids.map(
            async (id) =>
              [id, await getParticipantCount(id)] as const,
          ),
        ),
      );

      return await Promise.all(
        rows.flatMap((p) => {
          const challenge = byId.get(p.challenge_id);

          if (!challenge) return [];

          return [
            dayRows(p.id).then((progress) => ({
              id: p.id,
              challengeId: p.challenge_id,
              status: p.status,
              progress: Number(p.progress ?? 0),
              joinedAt: p.joined_at,
              completedAt: p.completed_at,
              challenge: {
                ...challenge,
                participantCount:
                  counts.get(p.challenge_id) ?? 0,
              },
              completedDays: [
                ...new Set(
                  progress
                    .map((item) => Number(item.day_number))
                    .filter(
                      (day) =>
                        Number.isInteger(day) && day > 0,
                    ),
                ),
              ],
            })),
          ];
        }),
      );
    } catch (error) {
      throw friendly(error);
    }
  },

  async join(idOrLegacy: string): Promise<void> {
    try {
      const uid = await userId();
      const id = await resolveChallengeId(idOrLegacy);
      const challenge = await this.getChallenge(id);
      const today = localDateKey();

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

      if (
        existing?.status === 'active' ||
        existing?.status === 'completed'
      ) {
        throw new Error(
          'You already joined this challenge.',
        );
      }

      if (existing) {
        const { error } = await supabase
          .from('challenge_participants')
          .update({
            status: 'active',
            joined_at: new Date().toISOString(),
            completed_at: null,
          })
          .eq('id', existing.id)
          .eq('user_id', uid);

        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('challenge_participants')
          .insert({
            challenge_id: id,
            user_id: uid,
            status: 'active',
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

      if (!p || p.status !== 'active') {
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
      const uid = await userId();
      const id = await resolveChallengeId(idOrLegacy);

      const participation = await findParticipation(id, uid);

      if (
        !participation ||
        !['active', 'completed'].includes(participation.status)
      ) {
        throw new Error(
          'Join this challenge before updating progress.',
        );
      }

      const challenge = await this.getChallenge(id);

      if (
        !Number.isInteger(day) ||
        day < 1 ||
        day > challenge.durationDays
      ) {
        throw new Error(
          'Enter valid challenge progress.',
        );
      }

      if (!challenge.startDate) {
        throw new Error(
          'Challenge dates are not configured, so progress cannot be updated.',
        );
      }

      const date = new Date(
        `${challenge.startDate}T00:00:00.000Z`,
      );

      date.setUTCDate(date.getUTCDate() + day - 1);

      const dateKey = date.toISOString().slice(0, 10);

      if (completed) {
        const { error } = await supabase
          .from('challenge_progress')
          .upsert(
            {
              participant_id: participation.id,
              progress_date: dateKey,
              day_number: day,
              progress_value: 1,
              note: 'Daily challenge progress',
            },
            {
              onConflict: 'participant_id,progress_date',
            },
          );

        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('challenge_progress')
          .delete()
          .eq('participant_id', participation.id)
          .eq('progress_date', dateKey);

        if (error) throw error;
      }

      const {
        data: progressRows,
        error: progressError,
      } = await supabase
        .from('challenge_progress')
        .select('progress_value')
        .eq('participant_id', participation.id);

      if (progressError) throw progressError;

      const complete =
        (progressRows ?? []).length >= challenge.durationDays;

      const { error: updateError } = await supabase
        .from('challenge_participants')
        .update({
          progress: (progressRows ?? []).length,
          status: complete ? 'completed' : 'active',
          completed_at: complete
            ? new Date().toISOString()
            : null,
        })
        .eq('id', participation.id)
        .eq('user_id', uid);

      if (updateError) throw updateError;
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
