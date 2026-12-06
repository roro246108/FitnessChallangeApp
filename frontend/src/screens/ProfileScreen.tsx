import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  type ImageSourcePropType,
} from 'react-native';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';

import BrandHeader from '../components/BrandHeader';
import BottomNav from '../components/BottomNav';
import type { ActivityData, Challenge } from '../models/ActivityModel';
import type {
  Achievement,
  LevelTier,
} from '../models/LeaderboardModel';
import type { ProfileTextField } from '../models/ProfileModel';
import type { Colors } from '../theme/Color';
import { calendarRepository } from '../repositories/calendarRepository';
import type { AuthResult } from '../viewmodels/AuthViewModel';
import useProfileViewModel, {
  type FeedbackMessage,
} from '../viewmodels/ProfileViewModel';

interface ProfileLevelInfo {
  level: LevelTier;
  progress: number;
  pointsLabel: string;
  pointsToNextLevel: number;
  nextLevel?: LevelTier;
}

interface ProfileScreenProps {
  colors: Colors;
  darkMode: boolean;
  // App.tsx still passes the next seven values. Profile ignores them and shows
  // the user's own records from Supabase instead.
  activity: ActivityData;
  activeChallenges: Challenge[];
  achievements: Achievement[];
  levelInfo: ProfileLevelInfo;
  unlockedAchievements: number;
  totalAchievements: number;
  totalPoints: number;
  vm: ReturnType<typeof useProfileViewModel>;
  onBack: () => void;
  onNavigate: (screen: string) => void;
  onToggleTheme: () => void;
  onLogout: () => Promise<AuthResult>;
}

interface QuickLink {
  icon: string;
  label: string;
  description: string;
  screen: string;
}

const QUICK_LINKS: QuickLink[] = [
  {
    icon: '⚑',
    label: 'Browse Challenges',
    description: 'Find your next challenge',
    screen: 'Challenges',
  },
  {
    icon: '▥',
    label: 'Leaderboard',
    description: 'See your ranking and badges',
    screen: 'Leaderboard',
  },
  {
    icon: '◉',
    label: 'Friends',
    description: 'Connect and compete together',
    screen: 'Friends',
  },
  {
    icon: '＋',
    label: 'Record a Workout',
    description: 'Log today’s activity',
    screen: 'Record Workout',
  },
];

interface ProfileAvatarProps {
  avatar?: ImageSourcePropType;
  initials: string;
  name: string;
  color: string;
  borderColor: string;
  // Called when a photo is tapped. Initials alone cannot be tapped.
  onOpenPhoto: () => void;
}

function ProfileAvatar({
  avatar,
  initials,
  name,
  color,
  borderColor,
  onOpenPhoto,
}: ProfileAvatarProps) {
  const [failed, setFailed] = useState(false);
  const showPhoto = Boolean(avatar) && !failed;

  return (
    <TouchableOpacity
      accessible
      accessibilityRole={showPhoto ? 'imagebutton' : 'image'}
      accessibilityLabel={`${name} ${showPhoto ? 'profile photo' : 'avatar'}`}
      accessibilityHint={showPhoto ? 'Opens the photo full screen' : undefined}
      activeOpacity={0.85}
      disabled={!showPhoto}
      onPress={onOpenPhoto}
      style={[
        styles.avatar,
        { backgroundColor: color, borderColor },
      ]}
    >
      {showPhoto ? (
        <Image
          source={avatar}
          style={styles.avatarImage}
          resizeMode="cover"
          onError={() => setFailed(true)}
        />
      ) : (
        <Text style={styles.avatarText}>{initials}</Text>
      )}
    </TouchableOpacity>
  );
}

interface PhotoViewerProps {
  uri: string | null;
  name: string;
  onClose: () => void;
}

// The profile photo full screen on black, like social media apps. It only
// shows the photo; nothing is saved or deleted here.
function PhotoViewer({ uri, name, onClose }: PhotoViewerProps) {
  const insets = useSafeAreaInsets();
  const [failed, setFailed] = useState(false);

  return (
    <Modal
      visible={uri !== null}
      animationType="fade"
      transparent
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <StatusBar style="light" />
      <View
        accessibilityViewIsModal
        style={[
          styles.viewer,
          { paddingTop: insets.top, paddingBottom: insets.bottom },
        ]}
      >
        <View style={styles.viewerHeader}>
          <Text numberOfLines={1} style={styles.viewerName}>
            {name}
          </Text>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Close photo"
            activeOpacity={0.75}
            hitSlop={12}
            onPress={onClose}
            style={styles.viewerClose}
          >
            <Text style={styles.viewerCloseText}>✕</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.viewerBody}>
          {uri && !failed ? (
            <Image
              accessibilityLabel={`${name} profile photo, full screen`}
              source={{ uri }}
              resizeMode="contain"
              style={styles.viewerImage}
              onError={() => setFailed(true)}
            />
          ) : (
            <Text style={styles.viewerError}>
              This photo could not be loaded.
            </Text>
          )}
        </View>
      </View>
    </Modal>
  );
}

export default function ProfileScreen({
  colors,
  darkMode,
  vm,
  onBack,
  onNavigate,
  onToggleTheme,
  onLogout,
}: ProfileScreenProps) {
  const [logoutMessage, setLogoutMessage] = useState('');
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [calendarStatus, setCalendarStatus] = useState<{ connected: boolean; email: string | null }>({ connected: false, email: null });
  const [calendarLoading, setCalendarLoading] = useState(true);
  const [calendarBusy, setCalendarBusy] = useState(false);
  const [calendarMessage, setCalendarMessage] = useState('');
  const loadProfile = vm.loadProfile;
  const isReady = vm.status === 'ready';
  const { stats, level, fitnessGoals, activeChallenges, badges } = vm.activity;

  const handleLogout = async (): Promise<void> => {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    setLogoutMessage('');
    const result = await onLogout();
    if (!result.success) {
      setLogoutMessage(result.message);
      setIsLoggingOut(false);
    }
  };

  // Loads the latest saved data every time Profile is opened.
  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  useEffect(() => {
    let active = true;
    calendarRepository.getConnectionStatus().then((status) => {
      if (active) setCalendarStatus({ connected: status.connected, email: status.email });
    }).catch((error: unknown) => {
      if (active) setCalendarMessage(error instanceof Error ? error.message : 'Calendar connection status is unavailable.');
    }).finally(() => { if (active) setCalendarLoading(false); });
    return () => { active = false; };
  }, []);

  const refreshCalendarStatus = async () => {
    const status = await calendarRepository.getConnectionStatus();
    setCalendarStatus({ connected: status.connected, email: status.email });
  };
  const connectCalendar = async () => {
    if (calendarBusy) return;
    setCalendarBusy(true); setCalendarMessage('');
    try {
      await calendarRepository.connect();
      await refreshCalendarStatus();
      const retried = await calendarRepository.retryPendingSyncs();
      setCalendarMessage(retried.failed ? `Google Calendar connected. ${retried.failed} pending item(s) still need retry.` : 'Google Calendar connected successfully.');
    } catch (error) {
      const code = (error as { code?: string })?.code;
      setCalendarMessage(code === 'cancelled' ? 'Google Calendar connection was cancelled.' : error instanceof Error ? error.message : 'Google Calendar could not be connected.');
      void refreshCalendarStatus().catch(() => undefined);
    } finally { setCalendarBusy(false); }
  };
  const performCalendarDisconnect = () => {
    if (calendarBusy) return;
    setCalendarBusy(true); setCalendarMessage('');
    void calendarRepository.disconnect().then((result) => {
      setCalendarStatus({ connected: false, email: null });
      setCalendarMessage(result.revocationConfirmed ? 'Google Calendar disconnected. Existing events were kept.' : 'Disconnected locally. Google could not confirm token revocation; reconnect before syncing again.');
    }).catch((error: unknown) => setCalendarMessage(error instanceof Error ? error.message : 'Google Calendar could not be disconnected.'))
      .finally(() => setCalendarBusy(false));
  };
  const disconnectCalendar = () => {
    const title = 'Disconnect Google Calendar?';
    const message = 'Existing Google Calendar events will remain in your account. MoveWell will stop syncing until you reconnect.';
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.confirm(`${title}\n\n${message}`)) performCalendarDisconnect();
      return;
    }
    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Disconnect', style: 'destructive', onPress: performCalendarDisconnect },
    ]);
  };
  const retryCalendarSyncs = async () => {
    if (calendarBusy) return;
    setCalendarBusy(true); setCalendarMessage('');
    try {
      const result = await calendarRepository.retryPendingSyncs();
      setCalendarMessage(result.total ? `${result.succeeded} of ${result.total} pending calendar item(s) synced; ${result.failed} still need retry.` : 'There are no pending calendar syncs.');
    } catch (error) { setCalendarMessage(error instanceof Error ? error.message : 'Pending calendar syncs could not be retried.'); }
    finally { setCalendarBusy(false); }
  };

  const goalAccentColors = [colors.primary, colors.lavender, colors.lime];

  const inputStyle = {
    color: colors.text,
    backgroundColor: colors.background,
  };

  const renderInputField = (
    label: string,
    field: ProfileTextField,
    value: string,
    placeholder: string,
    keyboardType: 'default' | 'numeric' = 'default',
    autoCapitalize: 'none' | 'sentences' | 'words' = 'sentences',
  ) => {
    const error = vm.profileErrors[field];

    return (
      <View style={styles.field}>
        <Text style={[styles.fieldLabel, { color: colors.muted }]}>
          {label}
        </Text>

        <TextInput
          accessibilityLabel={label}
          value={value}
          editable={!vm.isSavingProfile}
          onChangeText={(text) => vm.updateDraftField(field, text)}
          placeholder={placeholder}
          placeholderTextColor={colors.muted}
          keyboardType={keyboardType}
          autoCapitalize={autoCapitalize}
          autoCorrect={false}
          style={[
            styles.input,
            inputStyle,
            { borderColor: error ? '#FF6B6B' : colors.track },
          ]}
        />

        {error ? (
          <Text style={styles.fieldError}>{error}</Text>
        ) : null}
      </View>
    );
  };

  const renderInfoRow = (label: string, value: string) => (
    <View style={[styles.infoRow, { borderBottomColor: colors.track }]}>
      <Text style={[styles.infoLabel, { color: colors.muted }]}>
        {label}
      </Text>
      <Text style={[styles.infoValue, { color: colors.text }]}>
        {value.trim().length > 0 ? value : 'Not set'}
      </Text>
    </View>
  );

  const renderChip = (
    label: string,
    selected: boolean,
    onPress: () => void,
  ) => (
    <TouchableOpacity
      key={label}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      activeOpacity={0.75}
      onPress={onPress}
      style={[
        styles.chip,
        {
          backgroundColor: selected ? colors.primary : colors.background,
          borderColor: selected ? colors.primary : colors.track,
        },
      ]}
    >
      <Text
        style={[
          styles.chipText,
          { color: selected ? '#FFFFFF' : colors.text },
        ]}
      >
        {selected ? '✓  ' : '+  '}
        {label}
      </Text>
    </TouchableOpacity>
  );

  // Buttons on the purple profile card.
  const renderPhotoButton = (
    label: string,
    onPress: () => void,
    primary: boolean,
  ) => {
    const busy = vm.photoStatus !== 'idle';

    return (
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled: busy, busy }}
        activeOpacity={0.8}
        disabled={busy}
        onPress={onPress}
        style={[
          styles.photoButton,
          primary
            ? { backgroundColor: colors.lime, borderColor: colors.lime }
            : styles.photoButtonOutline,
          busy && styles.buttonDisabled,
        ]}
      >
        <Text
          style={[
            styles.photoButtonText,
            { color: primary ? '#171326' : '#FFFFFF' },
          ]}
        >
          {label}
        </Text>
      </TouchableOpacity>
    );
  };

  const renderFeedback = (feedback: FeedbackMessage | null) => {
    if (!feedback) {
      return null;
    }

    const isSuccess = feedback.type === 'success';

    return (
      <View
        style={[
          styles.feedback,
          {
            backgroundColor: isSuccess ? colors.lime : colors.card,
            borderColor: isSuccess ? colors.lime : '#FF6B6B',
          },
        ]}
      >
        <Text
          style={[
            styles.feedbackText,
            { color: isSuccess ? '#171326' : '#FF6B6B' },
          ]}
        >
          {feedback.text}
        </Text>
      </View>
    );
  };

  return (
    <SafeAreaView
      edges={['top']}
      style={[styles.safe, { backgroundColor: colors.background }]}
    >
      <StatusBar style={darkMode ? 'light' : 'dark'} />

      <PhotoViewer
        key={vm.photoViewerUri ?? 'closed'}
        uri={vm.photoViewerUri}
        name={vm.profile.fullName}
        onClose={vm.closePhotoViewer}
      />

      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={styles.content}
      >
        <BrandHeader />
        <View style={styles.header}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Go back"
            activeOpacity={0.75}
            onPress={onBack}
            style={[styles.roundButton, { backgroundColor: colors.card }]}
          >
            <Text style={[styles.headerIcon, { color: colors.text }]}>‹</Text>
          </TouchableOpacity>

          <View style={styles.headerCenter}>
            <Text style={[styles.eyebrow, { color: colors.lavender }]}>
              FITNESS PROFILE
            </Text>
            <Text style={[styles.title, { color: colors.text }]}>
              Profile
            </Text>
          </View>

          <View
            style={[
              styles.headerStreakPill,
              { backgroundColor: colors.card, borderColor: colors.track },
            ]}
          >
            <Text style={styles.headerStreakIcon}>🔥</Text>
            <Text
              style={[styles.headerStreakText, { color: colors.text }]}
            >
              {isReady ? `${stats.streak}d` : '–'}
            </Text>
          </View>
        </View>

        <Text style={[styles.subtitle, { color: colors.muted }]}>
          Progress, goals, and preferences in one place.
        </Text>

        {vm.status === 'loading' ? (
          <View
            accessibilityLabel="Loading profile"
            style={[
              styles.card,
              styles.stateCard,
              { backgroundColor: colors.card, borderColor: colors.track },
            ]}
          >
            <ActivityIndicator color={colors.primary} />
            <Text style={[styles.stateText, { color: colors.muted }]}>
              Loading your profile...
            </Text>
          </View>
        ) : null}

        {vm.status === 'error' ? (
          <View
            accessibilityRole="alert"
            style={[
              styles.card,
              styles.stateCard,
              { backgroundColor: colors.card, borderColor: colors.track },
            ]}
          >
            <Text style={[styles.preferenceTitle, { color: colors.text }]}>
              Profile could not be loaded
            </Text>
            <Text style={[styles.stateText, { color: colors.muted }]}>
              {vm.loadError}
            </Text>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Try again"
              activeOpacity={0.8}
              onPress={() => void loadProfile()}
              style={[styles.editButton, { backgroundColor: colors.primary }]}
            >
              <Text style={[styles.editButtonText, { color: colors.lime }]}>
                Try again
              </Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {isReady ? (
          <    >
            <View style={[styles.heroCard, { backgroundColor: colors.primary }]}>
              <View style={styles.heroInfo}>
                <ProfileAvatar
                  key={vm.photoPreviewUri ?? vm.avatarUrl}
                  avatar={
                    vm.photoPreviewUri || vm.avatarUrl
                      ? { uri: vm.photoPreviewUri ?? vm.avatarUrl ?? '' }
                      : undefined
                  }
                  initials={vm.initials}
                  name={vm.profile.fullName}
                  color={vm.avatarColor}
                  borderColor={colors.lime}
                  onOpenPhoto={vm.openPhotoViewer}
                />

                <View style={styles.heroDetails}>
                  <Text numberOfLines={1} style={styles.heroName}>
                    {vm.profile.fullName}
                  </Text>
                  <Text numberOfLines={1} style={styles.heroUsername}>
                    {vm.profile.username
                      ? `@${vm.profile.username}`
                      : 'No username yet'}
                  </Text>
                  <View
                    style={[
                      styles.heroBadge,
                      { backgroundColor: colors.lime },
                    ]}
                  >
                    <Text style={styles.heroBadgeText}>
                      LEVEL {level.level.level} ·{' '}
                      {level.level.title.toUpperCase()}
                    </Text>
                  </View>
                </View>
              </View>

              <View style={styles.photoBlock}>
                {vm.photoPreviewUri ? (
                  <>
                    <Text style={styles.photoHint}>
                      Preview: this photo is not saved yet.
                    </Text>
                    <View style={styles.photoActions}>
                      {renderPhotoButton('Cancel', vm.cancelPhoto, false)}
                      {renderPhotoButton(
                        vm.photoStatus === 'saving' ? 'Saving...' : 'Save photo',
                        () => void vm.savePhoto(),
                        true,
                      )}
                    </View>
                  </>
                ) : vm.isConfirmingPhotoRemoval ? (
                  <>
                    <Text style={styles.photoHint}>
                      Remove your profile photo? Your initials will be shown
                      instead.
                    </Text>
                    <View style={styles.photoActions}>
                      {renderPhotoButton('Keep photo', vm.keepPhoto, false)}
                      {renderPhotoButton(
                        vm.photoStatus === 'removing' ? 'Removing...' : 'Remove',
                        () => void vm.removePhoto(),
                        true,
                      )}
                    </View>
                  </>
                ) : (
                  <View style={styles.photoActions}>
                    {renderPhotoButton(
                      vm.photoStatus === 'picking'
                        ? 'Opening...'
                        : vm.avatarUrl
                          ? 'Change photo'
                          : 'Add photo',
                      () => void vm.choosePhoto(),
                      true,
                    )}
                    {vm.avatarUrl
                      ? renderPhotoButton('Remove photo', vm.askToRemovePhoto, false)
                      : null}
                  </View>
                )}

                {renderFeedback(vm.photoFeedback)}
              </View>

              <View style={styles.levelProgressBlock}>
                <View style={styles.levelProgressHeader}>
                  <Text style={styles.levelProgressLabel}>Level progress</Text>
                  <Text style={styles.levelProgressValue}>
                    {level.pointsLabel}
                  </Text>
                </View>

                <View style={styles.levelTrack}>
                  <View
                    style={[
                      styles.levelFill,
                      {
                        width: `${Math.min(100, level.progress)}%`,
                        backgroundColor: colors.lime,
                      },
                    ]}
                  />
                </View>

                <Text style={styles.levelHint}>
                  {level.nextLevel
                    ? `${level.pointsToNextLevel.toLocaleString()} pts to Level ${level.nextLevel.level}`
                    : 'Top level reached'}
                </Text>
              </View>
            </View>

            <View style={styles.sectionHeader}>
              <View style={styles.sectionHeading}>
                <Text style={[styles.sectionTitle, { color: colors.text }]}>
                  Profile Information
                </Text>
                <Text style={[styles.sectionHint, { color: colors.muted }]}>
                  Your basic details and contact information.
                </Text>
              </View>

              {!vm.isEditingProfile ? (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Edit profile"
                  activeOpacity={0.8}
                  onPress={vm.startEditingProfile}
                  style={[
                    styles.editButton,
                    { backgroundColor: colors.primary },
                  ]}
                >
                  <Text style={[styles.editButtonText, { color: colors.lime }]}>
                    Edit Profile
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>

            {vm.isEditingProfile ? (
              <View
                style={[
                  styles.card,
                  { backgroundColor: colors.card, borderColor: colors.track },
                ]}
              >
                {renderInputField(
                  'Full name',
                  'fullName',
                  vm.draftProfile.fullName,
                  'Enter your full name',
                )}

                {renderInputField(
                  'Username',
                  'username',
                  vm.draftProfile.username,
                  'Enter a username',
                  'default',
                  'none',
                )}

                <View style={styles.field}>
                  <Text style={[styles.fieldLabel, { color: colors.muted }]}>
                    Email (used to log in, cannot be changed here)
                  </Text>
                  <Text
                    style={[
                      styles.input,
                      styles.readOnlyInput,
                      {
                        color: colors.muted,
                        backgroundColor: colors.background,
                        borderColor: colors.track,
                      },
                    ]}
                  >
                    {vm.profile.email}
                  </Text>
                </View>

                <View style={styles.ageField}>
                  {renderInputField(
                    'Age',
                    'age',
                    vm.draftProfile.age,
                    'e.g. 22',
                    'numeric',
                    'none',
                  )}
                </View>

                <View style={styles.field}>
                  <Text style={[styles.fieldLabel, { color: colors.muted }]}>
                    Gender
                  </Text>

                  <View style={styles.chips}>
                    {vm.genderOptions.map((gender) =>
                      renderChip(
                        gender,
                        vm.draftProfile.gender === gender,
                        () => vm.updateDraftProfile({ gender }),
                      ),
                    )}
                  </View>

                  {vm.profileErrors.gender ? (
                    <Text style={styles.fieldError}>
                      {vm.profileErrors.gender}
                    </Text>
                  ) : null}
                </View>

                {renderFeedback(vm.profileFeedback)}

                <View style={styles.actionRow}>
                  <TouchableOpacity
                    accessibilityRole="button"
                    activeOpacity={0.8}
                    disabled={vm.isSavingProfile}
                    onPress={vm.cancelEditingProfile}
                    style={[
                      styles.secondaryButton,
                      { borderColor: colors.track },
                    ]}
                  >
                    <Text
                      style={[styles.secondaryButtonText, { color: colors.text }]}
                    >
                      Cancel
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityState={{
                      disabled: vm.isSavingProfile,
                      busy: vm.isSavingProfile,
                    }}
                    activeOpacity={0.8}
                    disabled={vm.isSavingProfile}
                    onPress={() => void vm.saveProfile()}
                    style={[
                      styles.primaryButton,
                      { backgroundColor: colors.primary },
                      vm.isSavingProfile && styles.buttonDisabled,
                    ]}
                  >
                    <Text
                      style={[styles.primaryButtonText, { color: colors.lime }]}
                    >
                      {vm.isSavingProfile ? 'Saving...' : 'Save Changes'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <View
                style={[
                  styles.card,
                  styles.infoCard,
                  { backgroundColor: colors.card, borderColor: colors.track },
                ]}
              >
                {renderInfoRow('Full name', vm.profile.fullName)}
                {renderInfoRow(
                  'Username',
                  vm.profile.username ? `@${vm.profile.username}` : '',
                )}
                {renderInfoRow('Email', vm.profile.email)}
                {renderInfoRow('Age', vm.profile.age)}
                {renderInfoRow('Gender', vm.profile.gender)}

                {renderFeedback(vm.profileFeedback)}
              </View>
            )}

            <View style={styles.sectionHeader}>
              <View style={styles.sectionHeading}>
                <Text style={[styles.sectionTitle, { color: colors.text }]}>
                  Fitness Snapshot
                </Text>
                <Text style={[styles.sectionHint, { color: colors.muted }]}>
                  Your progress at a glance.
                </Text>
              </View>
            </View>

            <View style={styles.snapshotGrid}>
              {[
                {
                  icon: '🔥',
                  value: `${stats.streak}d`,
                  label: 'Day streak',
                },
                {
                  icon: '★',
                  value: stats.totalPoints.toLocaleString(),
                  label: 'Total points',
                },
                {
                  icon: '◷',
                  value: `${stats.minutesToday}m`,
                  label: 'Active today',
                },
                {
                  icon: '⚑',
                  value: `${activeChallenges.length}`,
                  label: 'Active challenges',
                },
              ].map((item) => (
                <View
                  key={item.label}
                  style={[
                    styles.snapshotCard,
                    { backgroundColor: colors.card, borderColor: colors.track },
                  ]}
                >
                  <View
                    style={[
                      styles.snapshotIcon,
                      { backgroundColor: colors.primary },
                    ]}
                  >
                    <Text
                      style={[
                        styles.snapshotIconText,
                        { color: colors.lime },
                      ]}
                    >
                      {item.icon}
                    </Text>
                  </View>
                  <Text
                    numberOfLines={1}
                    style={[styles.snapshotValue, { color: colors.text }]}
                  >
                    {item.value}
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={[styles.snapshotLabel, { color: colors.muted }]}
                  >
                    {item.label}
                  </Text>
                </View>
              ))}
            </View>

            <View style={styles.sectionHeader}>
              <View style={styles.sectionHeading}>
                <Text style={[styles.sectionTitle, { color: colors.text }]}>Connected Apps</Text>
                <Text style={[styles.sectionHint, { color: colors.muted }]}>Connect your calendar to sync workouts, challenges, and goal reminders.</Text>
              </View>
            </View>
            <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.track }]}>
              <View style={styles.settingRow}>
                <View style={[styles.settingIcon, { backgroundColor: colors.background }]}><Text style={[styles.settingIconText, { color: colors.primary }]}>G</Text></View>
                <View style={styles.settingCopy}>
                  <Text style={[styles.settingTitle, { color: colors.text }]}>Google Calendar</Text>
                  <Text style={[styles.settingHint, { color: colors.muted }]}>{calendarLoading ? 'Checking connection…' : calendarStatus.connected ? calendarStatus.email ?? 'Connected' : 'Sync events with your Google Calendar'}</Text>
                </View>
                {calendarLoading ? <ActivityIndicator color={colors.primary} /> : null}
              </View>
              {!!calendarMessage && <Text accessibilityRole="alert" style={[styles.settingHint, { color: calendarMessage.toLowerCase().includes('could not') || calendarMessage.toLowerCase().includes('failed') ? '#D9435F' : colors.primary, paddingBottom: 10 }]}>{calendarMessage}</Text>}
              {calendarStatus.connected ? (
                <>
                  <TouchableOpacity accessibilityRole="button" disabled={calendarBusy} onPress={() => void connectCalendar()} style={[styles.logoutButton, { borderColor: colors.primary, marginHorizontal: 0 }]}>
                    <Text style={{ color: colors.primary, fontWeight: '700' }}>{calendarBusy ? 'Connecting…' : 'Reconnect Google Calendar'}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity accessibilityRole="button" disabled={calendarBusy} onPress={() => void retryCalendarSyncs()} style={[styles.logoutButton, { borderColor: colors.primary, marginHorizontal: 0 }]}>
                    <Text style={{ color: colors.primary, fontWeight: '700' }}>{calendarBusy ? 'Working…' : 'Retry pending syncs'}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity accessibilityRole="button" disabled={calendarBusy} onPress={disconnectCalendar} style={[styles.logoutButton, { borderColor: colors.track, marginHorizontal: 0 }]}>
                    <Text style={{ color: colors.text, fontWeight: '700' }}>{calendarBusy ? 'Disconnecting…' : 'Disconnect Google Calendar'}</Text>
                  </TouchableOpacity>
                </>
              ) : (
                <TouchableOpacity accessibilityRole="button" disabled={calendarBusy || calendarLoading} onPress={() => void connectCalendar()} style={[styles.primaryButton, styles.fullWidthButton, { backgroundColor: colors.primary, opacity: calendarBusy || calendarLoading ? 0.6 : 1 }]}>
                  <Text style={[styles.primaryButtonText, { color: colors.lime }]}>{calendarBusy ? 'Connecting…' : 'Connect Google Calendar'}</Text>
                </TouchableOpacity>
              )}
            </View>

            <View style={styles.sectionHeader}>
              <View style={styles.sectionHeading}>
                <Text style={[styles.sectionTitle, { color: colors.text }]}>
                  My Fitness Goals
                </Text>
                <Text style={[styles.sectionHint, { color: colors.muted }]}>
                  Targets based on today’s activity.
                </Text>
              </View>

              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Open fitness goals"
                activeOpacity={0.8}
                onPress={() => onNavigate('My Goals')}
                style={[styles.compactAction, { backgroundColor: colors.primary }]}
              >
                <Text style={[styles.compactActionText, { color: colors.lime }]}>
                  + Log
                </Text>
              </TouchableOpacity>
            </View>

            <View
              style={[
                styles.card,
                styles.goalsCard,
                { backgroundColor: colors.card, borderColor: colors.track },
              ]}
            >
              {fitnessGoals.map((goal, index) => (
                <View
                  key={goal.id}
                  style={[
                    styles.goalRow,
                    index > 0 && {
                      borderTopWidth: StyleSheet.hairlineWidth,
                      borderTopColor: colors.track,
                    },
                  ]}
                >
                  <View style={styles.goalTopRow}>
                    <View
                      style={[
                        styles.goalIcon,
                        { backgroundColor: colors.background },
                      ]}
                    >
                      <Text style={styles.goalIconText}>{goal.icon}</Text>
                    </View>

                    <View style={styles.goalCopy}>
                      <Text
                        style={[styles.goalLabel, { color: colors.text }]}
                      >
                        {goal.label}
                      </Text>
                      <Text
                        style={[styles.goalValue, { color: colors.text }]}
                      >
                        {goal.currentLabel}
                        {goal.targetLabel ? (
                          <Text style={{ color: colors.muted }}>
                            {' '}
                            of {goal.targetLabel}
                          </Text>
                        ) : null}
                      </Text>
                    </View>

                    {goal.progress !== undefined ? (
                      <Text
                        style={[
                          styles.goalPercent,
                          {
                            color:
                              goalAccentColors[index % goalAccentColors.length],
                          },
                        ]}
                      >
                        {goal.progress}%
                      </Text>
                    ) : null}
                  </View>

                  {goal.progress !== undefined ? (
                    <View
                      style={[
                        styles.goalTrack,
                        { backgroundColor: colors.background },
                      ]}
                    >
                      <View
                        style={[
                          styles.goalFill,
                          {
                            width: `${goal.progress}%`,
                            backgroundColor:
                              goalAccentColors[index % goalAccentColors.length],
                          },
                        ]}
                      />
                    </View>
                  ) : null}
                </View>
              ))}
            </View>

            <View style={styles.sectionHeader}>
              <View style={styles.sectionHeading}>
                <Text style={[styles.sectionTitle, { color: colors.text }]}>
                  Activity Highlights
                </Text>
                <Text style={[styles.sectionHint, { color: colors.muted }]}>
                  Today’s activity and what you are working toward.
                </Text>
              </View>

            </View>

            <View
              style={[
                styles.highlightCard,
                { backgroundColor: colors.card, borderColor: colors.track },
              ]}
            >
              <View
                style={[
                  styles.highlightIcon,
                  { backgroundColor: colors.background },
                ]}
              >
                <Text style={styles.highlightIconText}>🏃</Text>
              </View>

              <View style={styles.highlightCopy}>
                <Text style={[styles.highlightCaption, { color: colors.lavender }]}>
                  TODAY’S ACTIVITY
                </Text>
                <Text style={[styles.highlightTitle, { color: colors.text }]}>
                  {stats.todayLabel}
                </Text>
                <Text style={[styles.highlightMeta, { color: colors.muted }]}>
                  {stats.caloriesToday.toLocaleString()} kcal
                </Text>
              </View>
            </View>

            {activeChallenges.slice(0, 2).map((challenge) => (
              <TouchableOpacity
                key={challenge.id}
                accessibilityRole="button"
                accessibilityLabel={`Open ${challenge.title}`}
                activeOpacity={0.78}
                onPress={() => onNavigate('Challenges')}
                style={[
                  styles.highlightCard,
                  { backgroundColor: colors.card, borderColor: colors.track },
                ]}
              >
                <View
                  style={[
                    styles.highlightIcon,
                    { backgroundColor: colors.lime },
                  ]}
                >
                  <Text style={styles.highlightIconText}>{challenge.icon}</Text>
                </View>

                <View style={styles.highlightCopy}>
                  <Text
                    style={[styles.highlightCaption, { color: colors.lavender }]}
                  >
                    ACTIVE CHALLENGE
                  </Text>
                  <Text style={[styles.highlightTitle, { color: colors.text }]}>
                    {challenge.title}
                  </Text>
                  <Text style={[styles.highlightMeta, { color: colors.muted }]}>
                    Day {challenge.day} of {challenge.totalDays} ·{' '}
                    {challenge.reward} pts
                  </Text>

                  <View
                    style={[
                      styles.highlightTrack,
                      { backgroundColor: colors.background },
                    ]}
                  >
                    <View
                      style={[
                        styles.highlightFill,
                        {
                          width: `${challenge.progress}%`,
                          backgroundColor: colors.primary,
                        },
                      ]}
                    />
                  </View>
                </View>

                <Text style={[styles.highlightChevron, { color: colors.muted }]}>
                  ›
                </Text>
              </TouchableOpacity>
            ))}

            {activeChallenges.length === 0 ? (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Browse challenges"
                activeOpacity={0.78}
                onPress={() => onNavigate('Challenges')}
                style={[
                  styles.highlightCard,
                  { backgroundColor: colors.card, borderColor: colors.track },
                ]}
              >
                <View
                  style={[
                    styles.highlightIcon,
                    { backgroundColor: colors.background },
                  ]}
                >
                  <Text style={styles.highlightIconText}>⚑</Text>
                </View>

                <View style={styles.highlightCopy}>
                  <Text style={[styles.highlightTitle, { color: colors.text }]}>
                    No active challenge
                  </Text>
                  <Text style={[styles.highlightMeta, { color: colors.muted }]}>
                    Browse challenges to start your next streak.
                  </Text>
                </View>

                <Text style={[styles.highlightChevron, { color: colors.muted }]}>
                  ›
                </Text>
              </TouchableOpacity>
            ) : null}

            <View style={[styles.sectionHeader, styles.sectionHeaderSpaced]}>
              <View style={styles.sectionHeading}>
                <Text style={[styles.sectionTitle, { color: colors.text }]}>
                  Achievements
                </Text>
                <Text style={[styles.sectionHint, { color: colors.muted }]}>
                  Milestones you have unlocked.
                </Text>
              </View>

              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="View all achievements"
                activeOpacity={0.75}
                onPress={() => onNavigate('Leaderboard')}
              >
                <Text style={[styles.sectionAction, { color: colors.lavender }]}>
                  View all
                </Text>
              </TouchableOpacity>
            </View>

            <View
              style={[
                styles.card,
                styles.achievementsCard,
                { backgroundColor: colors.card, borderColor: colors.track },
              ]}
            >
              <View style={styles.achievementsSummary}>
                <View style={styles.achievementsSummaryCopy}>
                  <Text
                    style={[styles.achievementsValue, { color: colors.text }]}
                  >
                    {vm.activity.earnedBadges}/{vm.activity.totalBadges}
                  </Text>
                  <Text
                    style={[styles.achievementsLabel, { color: colors.muted }]}
                  >
                    badges earned
                  </Text>
                </View>

                <View
                  style={[
                    styles.achievementsTrack,
                    { backgroundColor: colors.background },
                  ]}
                >
                  <View
                    style={[
                      styles.achievementsFill,
                      {
                        width: `${
                          vm.activity.totalBadges > 0
                            ? Math.round(
                                (vm.activity.earnedBadges /
                                  vm.activity.totalBadges) *
                                  100,
                              )
                            : 0
                        }%`,
                        backgroundColor: colors.primary,
                      },
                    ]}
                  />
                </View>
              </View>

              {badges.length > 0 ? (
                <View style={styles.achievementGrid}>
                  {badges.map((achievement) => (
                    <View key={achievement.id} style={styles.achievementTile}>
                      <View
                        style={[
                          styles.achievementIcon,
                          {
                            backgroundColor: achievement.unlocked
                              ? colors.lime
                              : colors.background,
                            borderColor: achievement.unlocked
                              ? colors.lime
                              : colors.track,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.achievementIconText,
                            !achievement.unlocked && styles.achievementLocked,
                          ]}
                        >
                          {achievement.icon}
                        </Text>
                      </View>
                      <Text
                        numberOfLines={2}
                        style={[
                          styles.achievementTitle,
                          {
                            color: achievement.unlocked
                              ? colors.text
                              : colors.muted,
                          },
                        ]}
                      >
                        {achievement.title}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : (
                <Text style={[styles.achievementsEmpty, { color: colors.muted }]}>
                  No badges are available yet.
                </Text>
              )}
            </View>

            <View style={styles.sectionHeader}>
              <View style={styles.sectionHeading}>
                <Text style={[styles.sectionTitle, { color: colors.text }]}>
                  Fitness Preferences
                </Text>
                <Text style={[styles.sectionHint, { color: colors.muted }]}>
                  Pick the activities and challenges you enjoy most.
                </Text>
              </View>

              {vm.hasPreferenceChanges ? (
                <View
                  style={[
                    styles.unsavedBadge,
                    { backgroundColor: colors.card, borderColor: colors.track },
                  ]}
                >
                  <View
                    style={[styles.noteDot, { backgroundColor: colors.lavender }]}
                  />
                  <Text
                    style={[styles.unsavedBadgeText, { color: colors.lavender }]}
                  >
                    UNSAVED
                  </Text>
                </View>
              ) : (
                <View
                  style={[
                    styles.unsavedBadge,
                    { backgroundColor: colors.card, borderColor: colors.track },
                  ]}
                >
                  <View
                    style={[styles.noteDot, { backgroundColor: colors.lime }]}
                  />
                  <Text
                    style={[styles.unsavedBadgeText, { color: colors.lime }]}
                  >
                    SAVED
                  </Text>
                </View>
              )}
            </View>

            <View
              style={[
                styles.card,
                { backgroundColor: colors.card, borderColor: colors.track },
              ]}
            >
              <Text style={[styles.preferenceTitle, { color: colors.text }]}>
                Preferred activities
              </Text>
              <Text style={[styles.preferenceHint, { color: colors.muted }]}>
                Select all that apply.
              </Text>

              <View style={styles.chips}>
                {vm.activityOptions.map((activityOption) =>
                  renderChip(
                    activityOption,
                    vm.selectedActivities.includes(activityOption),
                    () => vm.toggleActivity(activityOption),
                  ),
                )}
              </View>

              <View
                style={[styles.divider, { backgroundColor: colors.track }]}
              />

              <Text style={[styles.preferenceTitle, { color: colors.text }]}>
                Challenge types
              </Text>
              <Text style={[styles.preferenceHint, { color: colors.muted }]}>
                Choose the formats that keep you motivated.
              </Text>

              <View style={styles.chips}>
                {vm.challengeTypeOptions.map((challengeTypeOption) =>
                  renderChip(
                    challengeTypeOption,
                    vm.selectedChallengeTypes.includes(challengeTypeOption),
                    () => vm.toggleChallengeType(challengeTypeOption),
                  ),
                )}
              </View>

              {renderFeedback(vm.preferencesFeedback)}

              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Save preferences"
                accessibilityState={{
                  disabled: !vm.hasPreferenceChanges || vm.isSavingPreferences,
                  busy: vm.isSavingPreferences,
                }}
                activeOpacity={0.8}
                disabled={!vm.hasPreferenceChanges || vm.isSavingPreferences}
                onPress={() => void vm.savePreferences()}
                style={[
                  styles.primaryButton,
                  styles.fullWidthButton,
                  { backgroundColor: colors.primary },
                  (!vm.hasPreferenceChanges || vm.isSavingPreferences) &&
                    styles.buttonDisabled,
                ]}
              >
                <Text
                  style={[styles.primaryButtonText, { color: colors.lime }]}
                >
                  {vm.isSavingPreferences ? 'Saving...' : 'Save Preferences'}
                </Text>
              </TouchableOpacity>
            </View>

          </>
        ) : null}

        <Text
          style={[
            styles.sectionTitle,
            styles.standaloneTitle,
            { color: colors.text },
          ]}
        >
          Account
        </Text>

        <View
          style={[
            styles.card,
            styles.settingsCard,
            { backgroundColor: colors.card, borderColor: colors.track },
          ]}
        >
          <View style={styles.settingRow}>
            <View
              style={[
                styles.settingIcon,
                { backgroundColor: colors.background },
              ]}
            >
              <Text style={[styles.settingIconText, { color: colors.primary }]}>
                {darkMode ? '☾' : '☀'}
              </Text>
            </View>

            <View style={styles.settingCopy}>
              <Text style={[styles.settingTitle, { color: colors.text }]}>
                Appearance
              </Text>
              <Text style={[styles.settingHint, { color: colors.muted }]}>
                {darkMode ? 'Dark mode is on' : 'Light mode is on'}
              </Text>
            </View>

            <Switch
              accessibilityLabel="Dark mode"
              value={darkMode}
              onValueChange={onToggleTheme}
              trackColor={{ false: colors.track, true: colors.primary }}
              thumbColor={darkMode ? colors.lime : '#FFFFFF'}
              ios_backgroundColor={colors.track}
            />
          </View>
          {logoutMessage ? (
            <Text accessibilityRole="alert" style={styles.logoutMessage}>
              {logoutMessage}
            </Text>
          ) : null}
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityState={{ disabled: isLoggingOut, busy: isLoggingOut }}
            disabled={isLoggingOut}
            onPress={() => void handleLogout()}
            style={[styles.logoutButton, { borderColor: colors.track }]}
          >
            <Text style={{ color: colors.text, fontWeight: '700' }}>
              {isLoggingOut ? 'Signing out...' : 'Sign Out'}
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.sectionHeader}>
          <View style={styles.sectionHeading}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              Explore
            </Text>
            <Text style={[styles.sectionHint, { color: colors.muted }]}>
              Jump into the parts of the app you use most.
            </Text>
          </View>
        </View>

        <View style={styles.linkGrid}>
          {QUICK_LINKS.map((link) => (
            <TouchableOpacity
              key={link.screen}
              accessibilityRole="button"
              accessibilityLabel={link.label}
              activeOpacity={0.78}
              onPress={() => onNavigate(link.screen)}
              style={[
                styles.linkCard,
                { backgroundColor: colors.card, borderColor: colors.track },
              ]}
            >
              <View
                style={[
                  styles.linkIcon,
                  { backgroundColor: colors.background },
                ]}
              >
                <Text
                  style={[styles.linkIconText, { color: colors.primary }]}
                >
                  {link.icon}
                </Text>
              </View>

              <Text style={[styles.linkTitle, { color: colors.text }]}>
                {link.label}
              </Text>
              <Text
                numberOfLines={2}
                style={[styles.linkHint, { color: colors.muted }]}
              >
                {link.description}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <View style={styles.bottomSpacer} />
      </ScrollView>

      <BottomNav
        colors={colors}
        activeScreen="Profile"
        onNavigate={onNavigate}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 18,
    paddingTop: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  roundButton: {
    width: 42,
    height: 42,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerIcon: {
    fontSize: 27,
    fontWeight: '700',
  },
  headerCenter: {
    flex: 1,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1,
  },
  title: {
    fontSize: 22,
    fontWeight: '900',
    lineHeight: 26,
  },
  headerStreakPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 9,
    paddingVertical: 7,
  },
  headerStreakIcon: {
    fontSize: 12,
  },
  headerStreakText: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.3,
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 20,
    marginTop: 14,
    marginBottom: 18,
  },
  heroCard: {
    borderRadius: 22,
    padding: 16,
    marginBottom: 24,
  },
  heroInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    paddingBottom: 14,
  },
  avatar: {
    width: 78,
    height: 78,
    borderRadius: 39,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
    borderRadius: 39,
  },
  viewer: {
    flex: 1,
    backgroundColor: '#000000',
  },
  viewerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  viewerName: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '800',
  },
  viewerClose: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewerCloseText: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '800',
  },
  viewerBody: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewerImage: {
    width: '100%',
    height: '100%',
  },
  viewerError: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  photoBlock: {
    gap: 8,
    paddingBottom: 14,
  },
  photoHint: {
    color: '#F0EAFE',
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 17,
  },
  photoActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  photoButton: {
    minHeight: 36,
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoButtonOutline: {
    borderColor: 'rgba(255, 255, 255, 0.6)',
  },
  photoButtonText: {
    fontSize: 12,
    fontWeight: '800',
  },
  avatarText: {
    color: '#171326',
    fontSize: 25,
    fontWeight: '900',
  },
  heroDetails: {
    flex: 1,
    gap: 3,
  },
  heroName: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '900',
  },
  heroUsername: {
    color: '#F0EAFE',
    fontSize: 13,
    fontWeight: '600',
  },
  heroBadge: {
    alignSelf: 'flex-start',
    borderRadius: 14,
    paddingHorizontal: 9,
    paddingVertical: 4,
    marginTop: 5,
  },
  heroBadgeText: {
    color: '#171326',
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  levelProgressBlock: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255, 255, 255, 0.28)',
    paddingTop: 13,
  },
  levelProgressHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  levelProgressLabel: {
    color: '#F0EAFE',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  levelProgressValue: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
  levelTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    overflow: 'hidden',
    marginTop: 8,
  },
  levelFill: {
    height: '100%',
    borderRadius: 3,
  },
  levelHint: {
    color: '#F0EAFE',
    fontSize: 10,
    fontWeight: '600',
    marginTop: 6,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginBottom: 12,
  },
  sectionHeaderSpaced: {
    marginTop: 14,
  },
  sectionHeading: {
    flex: 1,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '900',
  },
  standaloneTitle: {
    marginBottom: 12,
  },
  sectionHint: {
    fontSize: 12,
    lineHeight: 17,
    marginTop: 3,
  },
  editButton: {
    minHeight: 36,
    borderRadius: 18,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editButtonText: {
    fontSize: 11,
    fontWeight: '900',
  },
  sectionAction: {
    fontSize: 12,
    fontWeight: '800',
    paddingVertical: 3,
  },
  compactAction: {
    minHeight: 34,
    borderRadius: 17,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactActionText: {
    fontSize: 11,
    fontWeight: '900',
  },
  card: {
    borderWidth: 1,
    borderRadius: 20,
    padding: 16,
    marginBottom: 26,
  },
  infoCard: {
    paddingBottom: 12,
  },
  infoRow: {
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  infoLabel: {
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 3,
  },
  infoValue: {
    fontSize: 14,
    fontWeight: '800',
    lineHeight: 19,
  },
  snapshotGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 24,
  },
  snapshotCard: {
    flexBasis: '47%',
    flexGrow: 1,
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
  },
  snapshotIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  snapshotIconText: {
    fontSize: 16,
  },
  snapshotValue: {
    fontSize: 19,
    fontWeight: '900',
    lineHeight: 23,
  },
  snapshotLabel: {
    fontSize: 10.5,
    fontWeight: '600',
    marginTop: 2,
  },
  goalsCard: {
    paddingVertical: 2,
    paddingHorizontal: 14,
    marginBottom: 24,
  },
  goalRow: {
    paddingVertical: 12,
  },
  goalTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  goalIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  goalIconText: {
    fontSize: 16,
  },
  goalCopy: {
    flex: 1,
  },
  goalLabel: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  goalValue: {
    fontSize: 11,
    fontWeight: '600',
    lineHeight: 16,
    marginTop: 2,
  },
  goalPercent: {
    fontSize: 12,
    fontWeight: '900',
  },
  goalTrack: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
    marginTop: 9,
    marginLeft: 46,
  },
  goalFill: {
    height: '100%',
    borderRadius: 3,
  },
  highlightCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: 18,
    padding: 14,
    marginBottom: 10,
  },
  highlightIcon: {
    width: 44,
    height: 44,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  highlightIconText: {
    fontSize: 20,
  },
  highlightCopy: {
    flex: 1,
  },
  highlightCaption: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.7,
    marginBottom: 3,
  },
  highlightTitle: {
    fontSize: 14,
    fontWeight: '900',
    lineHeight: 18,
  },
  highlightMeta: {
    fontSize: 10.5,
    fontWeight: '600',
    lineHeight: 15,
    marginTop: 3,
  },
  highlightTrack: {
    height: 5,
    borderRadius: 3,
    overflow: 'hidden',
    marginTop: 7,
  },
  highlightFill: {
    height: '100%',
    borderRadius: 3,
  },
  highlightChevron: {
    fontSize: 21,
    fontWeight: '700',
  },
  achievementsCard: {
    padding: 14,
    marginBottom: 24,
  },
  achievementsSummary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    marginBottom: 14,
  },
  achievementsSummaryCopy: {
    minWidth: 64,
  },
  achievementsValue: {
    fontSize: 18,
    fontWeight: '900',
    lineHeight: 21,
  },
  achievementsLabel: {
    fontSize: 9.5,
    fontWeight: '600',
    marginTop: 1,
  },
  achievementsTrack: {
    flex: 1,
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
  },
  achievementsFill: {
    height: '100%',
    borderRadius: 4,
  },
  achievementGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 12,
  },
  achievementTile: {
    width: '23%',
    alignItems: 'center',
    gap: 6,
  },
  achievementIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  achievementIconText: {
    fontSize: 19,
  },
  achievementLocked: {
    opacity: 0.4,
  },
  achievementTitle: {
    fontSize: 9.5,
    fontWeight: '700',
    lineHeight: 13,
    textAlign: 'center',
  },
  achievementsEmpty: {
    fontSize: 11,
    lineHeight: 16,
    textAlign: 'center',
    paddingVertical: 10,
  },
  noteDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    marginTop: 5,
  },
  field: {
    marginBottom: 14,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 7,
  },
  input: {
    minHeight: 49,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 13,
    paddingVertical: 10,
    fontSize: 14,
  },
  fieldError: {
    color: '#FF6B6B',
    fontSize: 11,
    fontWeight: '600',
    lineHeight: 16,
    marginTop: 5,
  },
  ageField: {
    maxWidth: 150,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    borderWidth: 1,
    borderRadius: 22,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 2,
  },
  secondaryButton: {
    flex: 1,
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryButtonText: {
    fontSize: 14,
    fontWeight: '800',
  },
  primaryButton: {
    flex: 1.5,
    minHeight: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButtonText: {
    fontSize: 14,
    fontWeight: '900',
  },
  fullWidthButton: {
    flex: 0,
    alignSelf: 'stretch',
    marginTop: 4,
  },
  buttonDisabled: {
    opacity: 0.5,
  },
  feedback: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 11,
    marginBottom: 14,
  },
  feedbackText: {
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 17,
  },
  unsavedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  unsavedBadgeText: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  preferenceTitle: {
    fontSize: 14,
    fontWeight: '900',
  },
  preferenceHint: {
    fontSize: 11,
    lineHeight: 16,
    marginTop: 3,
    marginBottom: 11,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 18,
  },
  settingsCard: {
    paddingVertical: 4,
  },
  logoutButton: {
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 12,
    marginBottom: 12,
  },
  logoutMessage: {
    color: '#D9435F',
    fontSize: 12,
    paddingHorizontal: 12,
    paddingBottom: 8,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
  },
  settingIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  settingIconText: {
    fontSize: 19,
    fontWeight: '800',
  },
  settingCopy: {
    flex: 1,
  },
  settingTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  settingHint: {
    fontSize: 11,
    lineHeight: 16,
    marginTop: 2,
  },
  linkGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  linkCard: {
    flexBasis: '47%',
    flexGrow: 1,
    minHeight: 118,
    borderWidth: 1,
    borderRadius: 18,
    padding: 13,
  },
  linkIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 9,
  },
  linkIconText: {
    fontSize: 18,
    fontWeight: '800',
  },
  linkTitle: {
    fontSize: 13,
    fontWeight: '900',
    lineHeight: 17,
  },
  linkHint: {
    fontSize: 10,
    lineHeight: 15,
    marginTop: 3,
  },
  stateCard: {
    alignItems: 'center',
    gap: 12,
    marginTop: 18,
    paddingVertical: 28,
  },
  stateText: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  readOnlyInput: {
    lineHeight: 20,
  },
  bottomSpacer: {
    height: 24,
  },
});
