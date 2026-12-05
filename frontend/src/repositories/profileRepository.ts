import type {
  AccountDetails,
  FitnessPreferences,
  ProfileBadge,
  ProfileChallenge,
  ProfileData,
  ProfileRecords,
} from '../models/ProfileModel';
import { supabase } from '../services/supabase/supabaseClient';
import { authRepository } from './authRepository';
import {
  CommunityError,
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
  } | null;
}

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
      isActive:
        row.status === 'joined' &&
        !['draft', 'completed', 'cancelled'].includes(row.challenges.status),
      isCompleted: row.status === 'completed' && row.completed_at !== null,
    },
  ];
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
      const [workouts, participants, achievements, earned] = await Promise.all([
        supabase
          .from('workouts')
          // Supabase returns at most 1,000 rows, so the total is counted
          // by the database and not from the returned list.
          .select('workout_type, duration_minutes, calories_burned, workout_date', {
            count: 'exact',
          })
          .eq('user_id', user.id)
          .lte('workout_date', `${today}T23:59:59.999Z`)
          .order('workout_date', { ascending: false }),
        supabase
          .from('challenge_participants')
          .select(
            'status, joined_at, completed_at, challenges(id, title, category, duration_days, reward_points, status)',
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
      ]);

      if (workouts.error) throw workouts.error;
      if (participants.error) throw participants.error;
      if (achievements.error) throw achievements.error;
      if (earned.error) throw earned.error;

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
