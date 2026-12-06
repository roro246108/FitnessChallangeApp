import {
  base64ToBytes,
  getAvatarPath,
  type AccountDetails,
  type FitnessPreferences,
  type PickedPhoto,
  type ProfileBadge,
  type ProfileChallenge,
  type ProfileData,
  type ProfileRecords,
} from '../models/ProfileModel';
import { supabase } from '../services/supabase/supabaseClient';
import { authRepository } from './authRepository';
import {
  CommunityError,
  FUNCTION_MISSING,
  NO_SESSION,
  NOT_FOUND,
  toCommunityError,
} from './communityErrors';

export interface SavedProfile {
  fullName: string;
  username: string;
  email: string;
  age: number | null;
  gender: string | null;
  avatarUrl: string | null;
  avatarColor: string | null;
  weeklyWorkoutGoal: number;
  activities: string[];
  challengeTypes: string[];
}

interface UserRow {
  full_name: string | null;
  username: string | null;
  age: number | null;
  gender: string | null;
  avatar_url: string | null;
  avatar_color: string | null;
  weekly_workout_goal: number;
}

interface PreferencesRow {
  preferred_activities: string[];
  preferred_challenge_types: string[];
}

interface ParticipantRow {
  status: string;
  joined_at: string;
  completed_at: string | null;
  challenges: {
    id: string;
    title: string;
    category: string;
    duration_days: number;
    reward_points: number;
    status: string;
    start_date: string | null;
    end_date: string | null;
  } | null;
}

// PostgREST answers like this when a table does not exist yet.
const TABLE_MISSING = ['PGRST205', '42P01'];

interface AchievementRow {
  id: string;
  name: string;
  points_reward: number;
  criteria: { type?: string } | null;
}

// The user always comes from the saved login session.
async function requireUser(): Promise<{ id: string; email: string }> {
  const { data, error } = await authRepository.getSession();

  if (error) {
    throw error;
  }

  if (!data.session) {
    throw new CommunityError(NO_SESSION);
  }

  return { id: data.session.user.id, email: data.session.user.email ?? '' };
}

function toChallenge(row: ParticipantRow): ProfileChallenge[] {
  if (!row.challenges) {
    return [];
  }

  return [
    {
      id: row.challenges.id,
      title: row.challenges.title,
      category: row.challenges.category,
      durationDays: row.challenges.duration_days,
      rewardPoints: row.challenges.reward_points,
      joinedOn: row.joined_at.slice(0, 10),
      startDate: row.challenges.start_date,
      endDate: row.challenges.end_date,
      // Joined and running. Upcoming, draft, completed and cancelled
      // challenges are not active (the same rule as Leaderboard).
      isActive: row.status === 'joined' && row.challenges.status === 'active',
      isCompleted: row.status === 'completed' && row.completed_at !== null,
    },
  ];
}

// Supabase Storage bucket for profile photos: <user id>/<file name>.
const AVATAR_BUCKET = 'avatars';

// UPDATE only avatar_url in the user's own row.
async function saveAvatarUrl(userId: string, link: string | null): Promise<void> {
  const { data, error } = await supabase
    .from('users')
    .update({ avatar_url: link })
    .eq('id', userId)
    .select('id')
    .maybeSingle();

  if (error) throw error;
  // No row came back, so nothing was saved.
  if (!data) throw new CommunityError(NOT_FOUND);
}

// Deletes the user's photo files except the one to keep. If this fails the
// old files only take space: the saved link already shows the right photo.
async function removeOtherPhotos(
  userId: string,
  keepPath: string | null,
): Promise<void> {
  try {
    const bucket = supabase.storage.from(AVATAR_BUCKET);
    const { data, error } = await bucket.list(userId, { limit: 100 });

    if (error || !data) return;

    const oldPaths = data
      .map((file) => `${userId}/${file.name}`)
      .filter((path) => path !== keepPath);

    if (oldPaths.length > 0) {
      await bucket.remove(oldPaths);
    }
  } catch {
    // Tried again after the next photo change.
  }
}

// Clear messages for Storage answers; other errors as usual.
function toPhotoError(error: unknown): CommunityError {
  if (error instanceof CommunityError) {
    return error;
  }

  const { statusCode, message } = (error ?? {}) as {
    statusCode?: unknown;
    message?: unknown;
  };
  const text = typeof message === 'string' ? message : '';

  if (statusCode === '404' || /bucket not found/i.test(text)) {
    return new CommunityError(
      'PHOTO_UNAVAILABLE',
      'Profile photos are not available yet. Please try again later.',
    );
  }

  if (statusCode === '413' || /too large|maximum allowed size/i.test(text)) {
    return new CommunityError(
      'PHOTO_TOO_LARGE',
      'This photo is larger than 2 MB. Please choose a smaller photo.',
    );
  }

  if (statusCode === '415' || /mime type/i.test(text)) {
    return new CommunityError(
      'PHOTO_TYPE',
      'Please choose a JPEG, PNG or WebP photo.',
    );
  }

  if (statusCode === '403' || /row-level security|unauthorized/i.test(text)) {
    return new CommunityError(
      '42501',
      'Your account is not allowed to change this photo.',
    );
  }

  return toCommunityError(error);
}

export const profileRepository = {
  // SELECT users and fitness_preferences.
  async fetchProfile(): Promise<SavedProfile> {
    try {
      const user = await requireUser();
      const [profile, preferences] = await Promise.all([
        supabase
          .from('users')
          .select(
            'full_name, username, age, gender, avatar_url, avatar_color, weekly_workout_goal',
          )
          .eq('id', user.id)
          .maybeSingle<UserRow>(),
        supabase
          .from('fitness_preferences')
          .select('preferred_activities, preferred_challenge_types')
          .eq('user_id', user.id)
          .maybeSingle<PreferencesRow>(),
      ]);

      if (profile.error) throw profile.error;
      if (preferences.error) throw preferences.error;
      if (!profile.data) throw new CommunityError(NOT_FOUND);

      return {
        fullName: profile.data.full_name ?? '',
        username: profile.data.username ?? '',
        email: user.email,
        age: profile.data.age,
        gender: profile.data.gender,
        avatarUrl: profile.data.avatar_url,
        avatarColor: profile.data.avatar_color,
        weeklyWorkoutGoal: profile.data.weekly_workout_goal,
        // A new user has no preferences row until the first save.
        activities: preferences.data?.preferred_activities ?? [],
        challengeTypes: preferences.data?.preferred_challenge_types ?? [],
      };
    } catch (error) {
      throw toCommunityError(error);
    }
  },

  // SELECT the user's own workouts, joined challenges and earned badges.
  // "today" is the device date, the same one Record Workout saves.
  async fetchRecords(today: string): Promise<ProfileRecords> {
    try {
      const user = await requireUser();
      const [workouts, participants, achievements, earned, steps] = await Promise.all([
        supabase
          .from('workouts')
          // Supabase returns at most 1,000 rows, so the total is counted
          // by the database and not from the returned list.
          .select('workout_type, duration_minutes, calories_burned, workout_date, created_at', {
            count: 'exact',
          })
          .eq('user_id', user.id)
          .lte('workout_date', `${today}T23:59:59.999Z`)
          .order('workout_date', { ascending: false }),
        supabase
          .from('challenge_participants')
          .select(
            'status, joined_at, completed_at, challenges(id, title, category, duration_days, reward_points, status, start_date, end_date)',
          )
          .eq('user_id', user.id)
          .order('joined_at', { ascending: false }),
        supabase
          .from('achievements')
          .select('id, name, points_reward, criteria')
          .eq('is_active', true)
          .order('points_reward')
          .order('name'),
        supabase
          .from('user_achievements')
          .select('achievement_id')
          .eq('user_id', user.id),
        // Daily step totals saved from the iPhone (only the user's own rows
        // are readable).
        supabase
          .from('daily_activity')
          .select('steps')
          .eq('user_id', user.id)
          .eq('source', 'pedometer')
          .lte('day', today),
      ]);

      if (workouts.error) throw workouts.error;
      if (participants.error) throw participants.error;
      if (achievements.error) throw achievements.error;
      if (earned.error) throw earned.error;

      const stepsMissing =
        TABLE_MISSING.includes(steps.error?.code ?? '') ||
        steps.error?.code === FUNCTION_MISSING;

      if (steps.error && !stepsMissing) throw steps.error;

      const earnedIds = new Set(
        earned.data.map((row) => row.achievement_id as string),
      );

      return {
        workoutCount: workouts.count ?? workouts.data.length,
        workouts: workouts.data.map((row) => ({
          type: row.workout_type as string,
          minutes: row.duration_minutes as number,
          calories: (row.calories_burned as number | null) ?? 0,
          date: (row.workout_date as string).slice(0, 10),
          savedAt: row.created_at as string,
        })),
        challenges: (participants.data as unknown as ParticipantRow[]).flatMap(
          toChallenge,
        ),
        badges: (achievements.data as AchievementRow[]).map(
          (row): ProfileBadge => ({
            id: row.id,
            title: row.name,
            points: row.points_reward,
            criteriaType: row.criteria?.type ?? '',
            unlocked: earnedIds.has(row.id),
          }),
        ),
        totalSteps: stepsMissing
          ? null
          : (steps.data ?? []).reduce(
              (total, row) => total + ((row.steps as number) ?? 0),
              0,
            ),
      };
    } catch (error) {
      throw toCommunityError(error);
    }
  },

  // UPDATE the user's own row. Email, role, status and points are never sent.
  async updateProfile(profile: ProfileData, initials: string): Promise<void> {
    try {
      const user = await requireUser();
      const { data, error } = await supabase
        .from('users')
        .update({
          full_name: profile.fullName,
          display_name: profile.fullName,
          username: profile.username,
          age: profile.age ? Number(profile.age) : null,
          gender: profile.gender || null,
          initials,
        })
        .eq('id', user.id)
        .select('id')
        .maybeSingle();

      if (error) throw error;
      // No row came back, so nothing was saved.
      if (!data) throw new CommunityError(NOT_FOUND);
    } catch (error) {
      throw toCommunityError(error);
    }
  },

  // UPDATE only the given details in the user's existing row.
  async saveAccountDetails(details: Partial<AccountDetails>): Promise<void> {
    try {
      const user = await requireUser();
      const { data, error } = await supabase
        .from('users')
        .update({
          ...(details.fullName && {
            full_name: details.fullName,
            display_name: details.fullName,
          }),
          ...(details.username && { username: details.username }),
          ...(details.age && { age: Number(details.age) }),
          ...(details.gender && { gender: details.gender }),
        })
        .eq('id', user.id)
        .select('id')
        .maybeSingle();

      if (error) throw error;
      // No row came back, so nothing was saved.
      if (!data) throw new CommunityError(NOT_FOUND);
    } catch (error) {
      throw toCommunityError(error);
    }
  },

  // Uploads the photo to the user's own folder in Storage, saves its link in
  // users.avatar_url, then deletes the user's older photos. Returns the link.
  async uploadAvatar(photo: PickedPhoto): Promise<string> {
    try {
      const user = await requireUser();
      const path = getAvatarPath(user.id, photo.mimeType, Date.now());
      const bucket = supabase.storage.from(AVATAR_BUCKET);

      // An ArrayBuffer, the upload body Supabase recommends for React Native.
      const body = base64ToBytes(photo.base64).buffer as ArrayBuffer;
      const upload = await bucket.upload(path, body, {
        contentType: photo.mimeType,
        cacheControl: '3600',
        upsert: false,
      });

      if (upload.error) throw upload.error;

      const link = bucket.getPublicUrl(path).data.publicUrl;

      try {
        await saveAvatarUrl(user.id, link);
      } catch (error) {
        // The link was not saved, so the new file is not needed.
        await bucket.remove([path]).catch(() => undefined);
        throw error;
      }

      await removeOtherPhotos(user.id, path);
      return link;
    } catch (error) {
      throw toPhotoError(error);
    }
  },

  // Clears users.avatar_url first (so no one sees a broken photo), then
  // deletes the user's photo files.
  async removeAvatar(): Promise<void> {
    try {
      const user = await requireUser();

      await saveAvatarUrl(user.id, null);
      await removeOtherPhotos(user.id, null);
    } catch (error) {
      throw toPhotoError(error);
    }
  },

  // INSERT the first time, UPDATE afterwards (one row per user).
  async savePreferences(preferences: FitnessPreferences): Promise<void> {
    try {
      const user = await requireUser();
      const { error } = await supabase.from('fitness_preferences').upsert(
        {
          user_id: user.id,
          preferred_activities: preferences.activities,
          preferred_challenge_types: preferences.challengeTypes,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id' },
      );

      if (error) throw error;
    } catch (error) {
      throw toCommunityError(error);
    }
  },
};
