import { useCallback, useMemo, useRef, useState } from 'react';

import {
  challengeTypes as challengeTypeOptions,
  cleanProfile,
  defaultAvatarColor,
  emptyPreferences,
  emptyProfile,
  fitnessActivities as activityOptions,
  genderOptions,
  getActiveChallenges,
  getBadgePreview,
  getFitnessGoals,
  getInitials,
  getProfileLevel,
  getProfileStats,
  pickOptions,
  validateProfile,
  type ChallengeType,
  type FitnessActivity,
  type FitnessPreferences,
  type ProfileData,
  type ProfileFieldErrors,
  type ProfileRecords,
  type ProfileTextField,
} from '../models/ProfileModel';
import { getTodayDate } from '../models/WorkoutModel';
import { DUPLICATE_VALUE, toCommunityError } from '../repositories/communityErrors';
import { profileRepository } from '../repositories/profileRepository';

export type ProfileStatus = 'loading' | 'ready' | 'error';

export interface FeedbackMessage {
  type: 'success' | 'error';
  text: string;
}

const emptyRecords: ProfileRecords = {
  workoutCount: 0,
  workouts: [],
  challenges: [],
  badges: [],
};

function preferenceKey(preferences: FitnessPreferences): string {
  return [
    [...preferences.activities].sort().join('|'),
    [...preferences.challengeTypes].sort().join('|'),
  ].join('::');
}

// App.tsx still passes Home's sample activity here. It is ignored: everything
// on Profile comes from Supabase.
export default function useProfileViewModel(_unusedActivity?: unknown) {
  const [status, setStatus] = useState<ProfileStatus>('loading');
  const [loadError, setLoadError] = useState('');

  const [profile, setProfile] = useState<ProfileData>(emptyProfile);
  const [draftProfile, setDraftProfile] = useState<ProfileData>(emptyProfile);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatarColor, setAvatarColor] = useState(defaultAvatarColor);
  const [weeklyWorkoutGoal, setWeeklyWorkoutGoal] = useState(0);
  const [records, setRecords] = useState<ProfileRecords>(emptyRecords);
  const [today, setToday] = useState(getTodayDate);

  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profileErrors, setProfileErrors] = useState<ProfileFieldErrors>({});
  const [profileFeedback, setProfileFeedback] =
    useState<FeedbackMessage | null>(null);

  const [savedPreferences, setSavedPreferences] =
    useState<FitnessPreferences>(emptyPreferences);
  const [draftPreferences, setDraftPreferences] =
    useState<FitnessPreferences>(emptyPreferences);
  const [isSavingPreferences, setIsSavingPreferences] = useState(false);
  const [preferencesFeedback, setPreferencesFeedback] =
    useState<FeedbackMessage | null>(null);

  // Changes with every load and every new account, so a slow reply can never
  // replace newer data or show one user's data to another.
  const requestNumber = useRef(0);
  // Refs change immediately, so a fast double tap cannot save twice.
  const savingProfile = useRef(false);
  const savingPreferences = useRef(false);

  const loadProfile = useCallback(async (): Promise<void> => {
    requestNumber.current += 1;
    const request = requestNumber.current;
    const currentDate = getTodayDate();

    setStatus('loading');
    setIsEditingProfile(false);
    setProfileErrors({});
    setProfileFeedback(null);
    setPreferencesFeedback(null);

    try {
      const [saved, savedRecords] = await Promise.all([
        profileRepository.fetchProfile(),
        profileRepository.fetchRecords(currentDate),
      ]);

      if (request !== requestNumber.current) {
        return;
      }

      const nextProfile: ProfileData = {
        fullName: saved.fullName,
        username: saved.username,
        email: saved.email,
        age: saved.age === null ? '' : String(saved.age),
        gender:
          genderOptions.find((option) => option === saved.gender) ?? '',
      };
      const nextPreferences: FitnessPreferences = {
        activities: pickOptions(activityOptions, saved.activities),
        challengeTypes: pickOptions(
          challengeTypeOptions,
          saved.challengeTypes,
        ),
      };

      setProfile(nextProfile);
      setDraftProfile(nextProfile);
      setAvatarUrl(saved.avatarUrl);
      setAvatarColor(saved.avatarColor ?? defaultAvatarColor);
      setWeeklyWorkoutGoal(saved.weeklyWorkoutGoal);
      setSavedPreferences(nextPreferences);
      setDraftPreferences(nextPreferences);
      setRecords(savedRecords);
      setToday(currentDate);
      setStatus('ready');
    } catch (error) {
      if (request === requestNumber.current) {
        setLoadError(toCommunityError(error).message);
        setStatus('error');
      }
    }
  }, []);

  const initials = useMemo(
    () => getInitials(profile.fullName),
    [profile.fullName],
  );

  const activity = useMemo(() => {
    const stats = getProfileStats(records, today);

    return {
      stats,
      level: getProfileLevel(stats.totalPoints),
      fitnessGoals: getFitnessGoals(stats, weeklyWorkoutGoal),
      activeChallenges: getActiveChallenges(records.challenges, today),
      badges: getBadgePreview(records.badges),
      earnedBadges: records.badges.filter((badge) => badge.unlocked).length,
      totalBadges: records.badges.length,
    };
  }, [records, today, weeklyWorkoutGoal]);

  const hasPreferenceChanges = useMemo(
    () =>
      preferenceKey(savedPreferences) !== preferenceKey(draftPreferences),
    [draftPreferences, savedPreferences],
  );

  const startEditingProfile = (): void => {
    setDraftProfile({ ...profile });
    setProfileErrors({});
    setProfileFeedback(null);
    setIsEditingProfile(true);
  };

  const cancelEditingProfile = (): void => {
    setDraftProfile({ ...profile });
    setProfileErrors({});
    setProfileFeedback(null);
    setIsEditingProfile(false);
  };

  const updateDraftField = (
    field: ProfileTextField,
    value: string,
  ): void => {
    setDraftProfile((current) => ({ ...current, [field]: value }));
    setProfileErrors((current) => {
      if (!current[field]) {
        return current;
      }

      const next = { ...current };
      delete next[field];
      return next;
    });
    setProfileFeedback(null);
  };

  const updateDraftProfile = (updates: Partial<ProfileData>): void => {
    setDraftProfile((current) => ({ ...current, ...updates }));
    setProfileErrors((current) => ({ ...current, gender: undefined }));
    setProfileFeedback(null);
  };

  // Called by App.tsx after a login. Removes the previous user's data and keeps
  // the new user's name until Profile is opened and loads the saved details.
  const setAccountIdentity = useCallback((name: string, email: string): void => {
    const identity: ProfileData = { ...emptyProfile, fullName: name, email };

    requestNumber.current += 1;
    setStatus('loading');
    setProfile(identity);
    setDraftProfile(identity);
    setAvatarUrl(null);
    setAvatarColor(defaultAvatarColor);
    setWeeklyWorkoutGoal(0);
    setRecords(emptyRecords);
    setSavedPreferences(emptyPreferences);
    setDraftPreferences(emptyPreferences);
    setIsEditingProfile(false);
    setProfileErrors({});
    setProfileFeedback(null);
    setPreferencesFeedback(null);
  }, []);

  const saveProfile = async (): Promise<void> => {
    if (savingProfile.current) {
      return;
    }

    const nextProfile = cleanProfile(draftProfile);
    const errors = validateProfile(nextProfile);

    if (Object.keys(errors).length > 0) {
      setProfileErrors(errors);
      setProfileFeedback({
        type: 'error',
        text: 'Please fix the highlighted fields before saving.',
      });
      return;
    }

    const request = requestNumber.current;

    savingProfile.current = true;
    setIsSavingProfile(true);
    setProfileErrors({});
    setProfileFeedback(null);

    try {
      await profileRepository.updateProfile(
        nextProfile,
        getInitials(nextProfile.fullName),
      );

      if (request === requestNumber.current) {
        setProfile(nextProfile);
        setDraftProfile(nextProfile);
        setIsEditingProfile(false);
        setProfileFeedback({ type: 'success', text: 'Profile saved.' });
      }
    } catch (error) {
      if (request === requestNumber.current) {
        const { code, message } = toCommunityError(error);

        // The username is the only value on this form that must be unique.
        if (code === DUPLICATE_VALUE) {
          setProfileErrors({ username: 'This username is already taken.' });
        }

        setProfileFeedback({
          type: 'error',
          text:
            code === DUPLICATE_VALUE
              ? 'Please choose another username.'
              : message,
        });
      }
    } finally {
      savingProfile.current = false;
      setIsSavingProfile(false);
    }
  };

  const toggleActivity = (activity: FitnessActivity): void => {
    setDraftPreferences((current) => ({
      ...current,
      activities: current.activities.includes(activity)
        ? current.activities.filter((item) => item !== activity)
        : [...current.activities, activity],
    }));
    setPreferencesFeedback(null);
  };

  const toggleChallengeType = (challengeType: ChallengeType): void => {
    setDraftPreferences((current) => ({
      ...current,
      challengeTypes: current.challengeTypes.includes(challengeType)
        ? current.challengeTypes.filter((item) => item !== challengeType)
        : [...current.challengeTypes, challengeType],
    }));
    setPreferencesFeedback(null);
  };

  const savePreferences = async (): Promise<void> => {
    if (savingPreferences.current || !hasPreferenceChanges) {
      return;
    }

    const nextPreferences = draftPreferences;
    const request = requestNumber.current;

    savingPreferences.current = true;
    setIsSavingPreferences(true);
    setPreferencesFeedback(null);

    try {
      await profileRepository.savePreferences(nextPreferences);

      if (request === requestNumber.current) {
        setSavedPreferences(nextPreferences);
        setPreferencesFeedback({
          type: 'success',
          text: 'Fitness preferences saved.',
        });
      }
    } catch (error) {
      if (request === requestNumber.current) {
        setPreferencesFeedback({
          type: 'error',
          text: toCommunityError(error).message,
        });
      }
    } finally {
      savingPreferences.current = false;
      setIsSavingPreferences(false);
    }
  };

  return {
    activityOptions,
    challengeTypeOptions,
    genderOptions,
    status,
    loadError,
    loadProfile,
    profile,
    draftProfile,
    initials,
    avatarUrl,
    avatarColor,
    activity,
    isEditingProfile,
    isSavingProfile,
    profileErrors,
    profileFeedback,
    startEditingProfile,
    cancelEditingProfile,
    updateDraftField,
    updateDraftProfile,
    setAccountIdentity,
    saveProfile,
    selectedActivities: draftPreferences.activities,
    selectedChallengeTypes: draftPreferences.challengeTypes,
    toggleActivity,
    toggleChallengeType,
    savePreferences,
    isSavingPreferences,
    hasPreferenceChanges,
    preferencesFeedback,
  };
}
