
import { useState, useEffect, useRef } from 'react';

import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';

import { SafeAreaProvider } from 'react-native-safe-area-context';

import FriendsScreen from './src/screens/FriendsScreen';
import BrowseChallengesScreen from './src/screens/BrowseChallengesScreen';
import MyChallengesScreen from './src/screens/MyChallengesScreen';
import HomeScreen from './src/screens/HomeScreen';
import LeaderboardScreen from './src/screens/LeaderboardScreen';
import ProfileScreen from './src/screens/ProfileScreen';
import RecordWorkoutScreen from './src/screens/RecordWorkoutScreen';
import ChallengeDetailsScreen from './src/screens/ChallengeDetailsScreen';
import GoalsScreen from './src/screens/GoalsScreen';
import UploadEvidenceScreen from './src/screens/UploadEvidenceScreen';
import OnboardingScreen from './src/screens/OnboardingScreen';
import LoginScreen from './src/screens/LoginScreen';
import RegisterScreen from './src/screens/RegisterScreen';
import CompleteProfileScreen from './src/screens/CompleteProfileScreen';
import ForgotPasswordScreen from './src/screens/ForgotPasswordScreen';
import ResetPasswordScreen from './src/screens/ResetPasswordScreen';
import BrandHeader from './src/components/BrandHeader';

import AdminDashboard from './src/screens/AdminDashboard';
import ManageChallengesScreen from './src/screens/ManageChallengesScreen';
import ManageUsersReportsScreen from './src/screens/ManageUsersReportsScreen';

import useLeaderboardViewModel from './src/viewmodels/LeaderboardViewModel';
import useProfileViewModel from './src/viewmodels/ProfileViewModel';
import useAuthViewModel from './src/viewmodels/AuthViewModel';
import useAdminViewModel from './src/viewmodels/AdminViewModel';
import useFriendsViewModel from './src/viewmodels/FriendsViewModel';
import useHomeViewModel from './src/viewmodels/HomeViewModel';

import type { AuthResult } from './src/viewmodels/AuthViewModel';

import { ThemeProvider, useTheme } from './src/theme/useTheme';
import './src/services/supabase/liveLocationService';

const ADMIN_SCREENS = new Set([
  'Admin Dashboard',
  'Manage Challenges',
  'Manage Users & Reports',
]);

function AppContent() {
  // 1. Authentication and app state
  const home = useHomeViewModel();
  const { colors, isDark, toggleTheme } = useTheme();
  const auth = useAuthViewModel();
  const isAdmin = auth.currentUser?.isAdmin ?? false;

  const navigateTo = (screen: string): void => {
    if (!isAdmin && ADMIN_SCREENS.has(screen)) {
      return;
    }

    home.navigateTo(screen);
  };

  const vm = {
    ...home,
    navigateTo,
    darkMode: isDark,
    toggleTheme,
  };

  // 2. Other ViewModels
  const adminVm = useAdminViewModel(isAdmin);

  const profileVm = useProfileViewModel(vm.activity);
  const syncedAuthUserId = useRef<string | null>(null);

  useEffect(() => {
    const user = auth.currentUser;
    if (!user || syncedAuthUserId.current === user.id) return;
    syncedAuthUserId.current = user.id;
    profileVm.setAccountIdentity(user.name, user.email);
    if (user.isAdmin) {
      home.navigateTo('Admin Dashboard');
    }
  }, [auth.currentUser, home, profileVm]);

  const friendsVm = useFriendsViewModel(
    profileVm.profile.username
  );

  const leaderboardVm = useLeaderboardViewModel({
    currentUserName: profileVm.profile.fullName,
    currentUserUsername: profileVm.profile.username,
    currentUserInitials: profileVm.initials,
    currentUserAvatarUrl: profileVm.avatarUrl,
    friends: friendsVm.friends,
  });

  // 3. Navigation state
  const [selectedChallengeId, setSelectedChallengeId] =
    useState<string | null>(null);

  const [proofFor, setProofFor] = useState<{
    challengeId: string;
    challengeTitle: string;
  } | null>(null);

  const firstName = (
    auth.currentUser?.name ?? profileVm.profile.fullName
  ).trim().split(/\s+/)[0] || 'there';

  // 4. Handle successful authentication
  const handleAuthentication = async (
    result: Promise<AuthResult>
  ): Promise<AuthResult> => {
    const authResult = await result;

    if (authResult.success && authResult.identity) {
      profileVm.setAccountIdentity(
        authResult.identity.name,
        authResult.identity.email
      );

      home.navigateTo(
        authResult.identity.isAdmin
          ? 'Admin Dashboard'
          : 'Home'
      );
    }

    return authResult;
  };

  // 5. Shared props for admin screens
  const adminProps = {
    colors,
    darkMode: vm.darkMode,
    onToggleTheme: vm.toggleTheme,
    onNavigate: vm.navigateTo,
    onBack: () => vm.navigateTo('Admin Dashboard'),
    vm: adminVm,
  };

if (auth.isRestoring) {
  return (
    <View
      style={[
        styles.loadingContainer,
        { backgroundColor: colors.background },
      ]}
    >
      <ActivityIndicator
        size="large"
        color={colors.primary}
      />

      <Text
        style={[
          styles.loadingText,
          { color: colors.text },
        ]}
      >
        {auth.isRestoring
          ? 'Restoring your session...'
          : 'Loading your account...'}
      </Text>
    </View>
  );
}
  // 7. Authentication screens
  if (auth.authScreen === 'Onboarding') {
    return (
      <OnboardingScreen
        onGetStarted={auth.showLogin}
      />
    );
  }

  if (auth.authScreen === 'Login') {
    return (
      <LoginScreen
        onLogin={(email, password) =>
          handleAuthentication(
            auth.login(email, password)
          )
        }
        onGoogleSignIn={() => handleAuthentication(auth.signInWithGoogle())}
        onRegister={auth.showRegister}
        onForgotPassword={auth.forgotPassword}
        isSubmitting={auth.isSubmitting}
        initialMessage={auth.authNotice}
        initialMessageIsError={auth.authNoticeIsError}
      />
    );
  }

  if (auth.authScreen === 'Register') {
    return (
      <RegisterScreen
        onRegister={(form) => handleAuthentication(auth.register(form))}
        onGoogleSignIn={() => handleAuthentication(auth.signInWithGoogle())}
        onLogin={auth.showLogin}
        isSubmitting={auth.isSubmitting}
      />
    );
  }

  if (auth.authScreen === 'CompleteProfile' && auth.pendingDetails) {
    return (
      <CompleteProfileScreen
        missing={auth.pendingDetails.missing}
        initialDetails={auth.pendingDetails.details}
        initialMessage={auth.pendingDetails.message}
        onSubmit={auth.completeProfile}
        onSignOut={auth.logout}
        isSubmitting={auth.isSubmitting}
      />
    );
  }

  if (auth.authScreen === 'ForgotPassword') {
    return (
      <ForgotPasswordScreen
        onSubmit={auth.requestPasswordReset}
        onBackToLogin={auth.showLogin}
        isSubmitting={auth.isSubmitting}
      />
    );
  }

  if (auth.authScreen === 'ResetPassword') {
    return (
      <ResetPasswordScreen
        onSubmit={auth.resetPassword}
        onBackToLogin={auth.showLogin}
        isSubmitting={auth.isSubmitting}
        errorMessage={auth.authNoticeIsError ? auth.authNotice : ''}
      />
    );
  }

  // 8. Upload evidence screen
  if (proofFor !== null) {
    return (
      <UploadEvidenceScreen
        challengeId={proofFor.challengeId}
        challengeTitle={proofFor.challengeTitle}
        onBack={() => setProofFor(null)}
      />
    );
  }

  // 9. Challenge details screen
  if (selectedChallengeId !== null) {
    return (
      <ChallengeDetailsScreen
        challengeId={selectedChallengeId}
        activeScreen={vm.activeScreen}
        onBack={() => setSelectedChallengeId(null)}
        onNavigate={(screen: string) => {
          setSelectedChallengeId(null);
          vm.navigateTo(screen);
        }}
        onSubmitProof={(
          challengeId: string,
          challengeTitle: string
        ) => {
          setProofFor({
            challengeId,
            challengeTitle,
          });
        }}
      />
    );
  }

  // 10. My Goals screen
  if (vm.activeScreen === 'My Goals') {
    return (
      <GoalsScreen
        onBack={vm.goHome}
        onNavigate={vm.navigateTo}
      />
    );
  }

  // 11. My Challenges screen
  if (vm.activeScreen === 'My Challenges') {
    return (
      <MyChallengesScreen
        onBack={vm.goBack}
        onNavigate={vm.navigateTo}
        onOpenChallenge={(challengeId: string) => {
          setSelectedChallengeId(challengeId);
        }}
        onUploadEvidence={(
          challengeId: string,
          challengeTitle: string
        ) => {
          setProofFor({
            challengeId,
            challengeTitle,
          });
        }}
      />
    );
  }

  // 12. Admin screens
  if (isAdmin && vm.activeScreen === 'Admin Dashboard') {
    return (
      <AdminDashboard
        {...adminProps}
        onBack={vm.goHome}
      />
    );
  }

  if (isAdmin && vm.activeScreen === 'Manage Challenges') {
    return <ManageChallengesScreen {...adminProps} />;
  }

  if (
    isAdmin &&
    vm.activeScreen === 'Manage Users & Reports'
  ) {
    return <ManageUsersReportsScreen {...adminProps} />;
  }

  // 13. Browse challenges
  if (vm.activeScreen === 'Challenges') {
    return (
      <BrowseChallengesScreen
        colors={colors}
        darkMode={vm.darkMode}
        onBack={vm.goBack}
        onNavigate={vm.navigateTo}
        onOpenChallenge={(challengeId: string) => {
          setSelectedChallengeId(challengeId);
        }}
      />
    );
  }

  // 14. Record workout
  if (vm.activeScreen === 'Record Workout') {
    return (
      <RecordWorkoutScreen
        colors={colors}
        darkMode={vm.darkMode}
        onBack={vm.goBack}
        onNavigate={vm.navigateTo}
      />
    );
  }

  // 15. Leaderboard
  if (vm.activeScreen === 'Leaderboard') {
    return (
      <LeaderboardScreen
        colors={colors}
        darkMode={vm.darkMode}
        vm={leaderboardVm}
        onBack={vm.goBack}
        onNavigate={vm.navigateTo}
      />
    );
  }

  // 16. Profile
  if (vm.activeScreen === 'Profile') {
    return (
      <ProfileScreen
        colors={colors}
        darkMode={vm.darkMode}
        activity={vm.activity}
        activeChallenges={vm.activeChallenges}
        achievements={leaderboardVm.achievements}
        levelInfo={leaderboardVm.levelInfo}
        unlockedAchievements={leaderboardVm.unlockedCount}
        totalAchievements={leaderboardVm.achievements.length}
        totalPoints={leaderboardVm.totalPoints}
        vm={profileVm}
        onBack={vm.goBack}
        onNavigate={vm.navigateTo}
        onToggleTheme={vm.toggleTheme}
        onLogout={auth.logout}
      />
    );
  }

  // 17. Friends
  if (vm.activeScreen === 'Friends') {
    return (
      <FriendsScreen
        colors={colors}
        darkMode={vm.darkMode}
        vm={friendsVm}
        onBack={vm.goBack}
        onNavigate={vm.navigateTo}
      />
    );
  }

  // 18. Existing placeholder screens
  if (vm.activeScreen !== 'Home') {
    return (
      <View
        style={[
          styles.placeholder,
          { backgroundColor: colors.background },
        ]}
      >
        <View style={styles.placeholderContent}>
          <BrandHeader />

          <Text style={{ fontSize: 42 }}>💪</Text>

          <Text
            style={[
              styles.title,
              { color: colors.text },
            ]}
          >
            {vm.activeScreen}
          </Text>

          <Text
            style={[
              styles.subtitle,
              { color: colors.muted },
            ]}
          >
            This screen will be implemented next.
          </Text>

          <TouchableOpacity
            style={[
              styles.button,
              { backgroundColor: colors.primary },
            ]}
            onPress={vm.goHome}
          >
            <Text style={styles.buttonText}>
              Back to Home
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  // 19. Home screen
  return (
    <HomeScreen
      vm={vm}
      colors={colors}
      firstName={firstName}
      onOpenChallenge={setSelectedChallengeId}
    />
  );
}

// App entry point
export default function App() {
  return (
    <SafeAreaProvider>
      <ThemeProvider initialDark={false}>
        <AppContent />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },

  loadingText: {
    marginTop: 14,
    fontSize: 14,
    fontWeight: '600',
  },

  placeholder: {
    flex: 1,
    justifyContent: 'center',
    padding: 24,
  },

  placeholderContent: {
    alignItems: 'center',
    width: '100%',
  },

  title: {
    fontSize: 24,
    fontWeight: '800',
    marginTop: 16,
  },

  subtitle: {
    marginTop: 8,
    textAlign: 'center',
  },

  button: {
    paddingHorizontal: 24,
    paddingVertical: 14,
    borderRadius: 14,
    marginTop: 24,
  },

  buttonText: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
});
