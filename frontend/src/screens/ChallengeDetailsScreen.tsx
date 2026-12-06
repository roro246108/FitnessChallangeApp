import React, { useState } from 'react';
import { View, Text, Animated, Pressable, StyleSheet, StatusBar, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/useTheme';
import { NATIVE } from '../theme/motion';
import BottomNav from '../components/BottomNav';
import ChallengeHero from '../components/ChallengeHero';
import CountdownBlock from '../components/CountdownBlock';
import StatTile from '../components/StatTile';
import SegmentTabs from '../components/SegmentTabs';
import InfoRow from '../components/InfoRow';
import ConfirmSheet from '../components/ConfirmSheet';
import MyProgressCard from '../components/MyProgressCard';
import CommunityTab from '../components/CommunityTab';
import FadeInUp from '../components/FadeInUp';
import ChallengeMap from '../components/ChallengeMap';
import { RulesCard, WhyJoin } from '../components/RulesCard';
import { CHALLENGE_IMAGES } from '../data/challengeImages';
import { CHALLENGE_TABS, useChallengeViewModel } from '../viewmodels/useChallengeViewModel';
import useLiveLocationViewModel from '../viewmodels/useLiveLocationViewModel';
import CalendarEventCard from '../components/CalendarEventCard';

interface Props {
  challengeId: string;
  activeScreen: string;
  onBack: () => void;
  onNavigate: (screen: string) => void;
  onSubmitProof: (challengeId: string, challengeTitle: string) => void;
}

export default function ChallengeDetailsScreen({
  challengeId,
  activeScreen,
  onBack,
  onNavigate,
  onSubmitProof,
}: Props) {
  const { colors } = useTheme();
<<<<<<< Updated upstream
  const { challenge: c, resolvedChallengeId, joined, isCompleted, toggleJoin, saved, toggleSaved, tab, setTab, days, toggleDay, ready, busy, error, message, refresh, currentLocation, requestCurrentLocation, locationLoading, locationError } =
=======
  const { challenge: c, resolvedChallengeId, challengeStatus, joined, isCompleted, toggleJoin, saved, toggleSaved, tab, setTab, days, toggleDay, ready, loading: challengeLoading, busy, error: challengeError, message, refresh: loadChallenge, currentLocation, requestCurrentLocation, locationLoading, locationError } =
>>>>>>> Stashed changes
    useChallengeViewModel(challengeId);
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);
  const challengeClosed = challengeStatus === 'cancelled' || challengeStatus === 'completed';
  const live = useLiveLocationViewModel(resolvedChallengeId, joined && !isCompleted && challengeStatus === 'active');

  const [scrollY] = useState(() => new Animated.Value(0));
  const onScroll = Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
    useNativeDriver: NATIVE,
  });

  const [joinScale] = useState(() => new Animated.Value(1));
  const pressTo = (v: number) =>
    Animated.spring(joinScale, { toValue: v, useNativeDriver: NATIVE, speed: 40 }).start();

  if (challengeLoading || !c || (challengeError && !resolvedChallengeId)) {
    return (
      <View style={[styles.root, styles.loadingState, { backgroundColor: colors.background }]}>
        <StatusBar barStyle="light-content" />
        {challengeLoading ? (
          <>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={{ color: colors.text, marginTop: 14 }}>Loading challenge...</Text>
          </>
        ) : (
          <>
            <Text style={{ color: colors.text, textAlign: 'center' }}>
              {challengeError ?? 'This challenge is unavailable.'}
            </Text>
            {challengeError && (
              <Pressable onPress={() => void loadChallenge()} style={styles.retryButton}>
                <Text style={styles.retryButtonText}>Try again</Text>
              </Pressable>
            )}
          </>
        )}
        <Pressable onPress={onBack} style={styles.backButton}>
          <Text style={styles.retryButtonText}>Back</Text>
        </Pressable>
      </View>
    );
  }

  const onJoinPress = () => {
    if (!ready || busy) return;
    if (isCompleted || challengeClosed) return;
    if (joined) setConfirmWithdraw(true);
    else void toggleJoin();
  };
  const challengeLocation = c.location && Number.isFinite(c.location.latitude) && Number.isFinite(c.location.longitude)
    && Math.abs(c.location.latitude) <= 90 && Math.abs(c.location.longitude) <= 180 ? c.location : undefined;
  const invalidChallengeLocation = !!c.location && !challengeLocation;

  const category = c.category;

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <StatusBar barStyle="light-content" />

      <Animated.ScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
      >
        <ChallengeHero
          onBack={onBack}
          scrollY={scrollY}
          category={category}
          image={CHALLENGE_IMAGES[category as keyof typeof CHALLENGE_IMAGES] ?? CHALLENGE_IMAGES.Steps}
          title={c.title}
          description={c.description}
          durationDays={c.durationDays}
          level={String(c.level)}
          participants={c.participants}
          liked={saved}
          onToggleLike={() => { void toggleSaved(); }}
        />

        <View style={[styles.sheet, { backgroundColor: colors.background }]}>
          <FadeInUp delay={100}>
            <View style={styles.ctaRow}>
              <Animated.View style={{ flex: 1, transform: [{ scale: joinScale }] }}>
                <Pressable
                  onPress={onJoinPress}
                  onPressIn={() => pressTo(0.97)}
                  onPressOut={() => pressTo(1)}
                  disabled={!ready || busy || isCompleted || challengeClosed}
                  style={[
                    styles.cta,
                    joined
                      ? { borderWidth: 2, borderColor: colors.primary }
                      : { backgroundColor: colors.lime },
                  ]}
                >
                  <Text style={[styles.ctaText, { color: joined ? colors.primary : '#171326' }]}>
                    {isCompleted ? 'Completed' : challengeStatus === 'cancelled' ? 'Cancelled' : challengeStatus === 'completed' ? 'Challenge ended' : joined ? 'Withdraw' : 'Join Challenge'}
                  </Text>
                  {!joined && <Ionicons name="arrow-forward" size={20} color="#171326" />}
                </Pressable>
              </Animated.View>

              <Pressable
                onPress={() => { void toggleSaved(); }}
                disabled={!ready || busy}
                style={[styles.saveBtn, { borderColor: colors.primary }]}
              >
                <Ionicons
                  name={saved ? 'bookmark' : 'bookmark-outline'}
                  size={20}
                  color={colors.primary}
                />
                <Text style={[styles.saveText, { color: colors.primary }]}>
                  {saved ? 'Saved' : 'Save'}
                </Text>
              </Pressable>
            </View>

            {joined && !isCompleted && !challengeClosed && (
              <Pressable
                  onPress={() => onSubmitProof(resolvedChallengeId, c.title)}
                style={[styles.proofBtn, { borderColor: colors.primary }]}
              >
                <Ionicons name="camera-outline" size={20} color={colors.primary} />
                <Text style={[styles.proofText, { color: colors.primary }]}>Submit today&apos;s proof</Text>
              </Pressable>
            )}
          </FadeInUp>

          {joined && !challengeClosed && (
            <FadeInUp>
              <MyProgressCard
                durationDays={c.durationDays}
                elapsedDays={c.elapsedDays}
                reward={c.reward}
                done={days}
                canUpdate={ready && joined && !isCompleted && challengeStatus === 'active' && !busy}
                onToggle={toggleDay}
              />
            </FadeInUp>
          )}

          <FadeInUp delay={200} style={styles.block}>
            <CountdownBlock
              {...c.endsIn}
              elapsedDays={c.elapsedDays}
              durationDays={c.durationDays}
            />
          </FadeInUp>

          <FadeInUp delay={280} style={styles.statsRow}>
            <StatTile icon="calendar" value={`${c.durationDays}`} label="Days" />
            <StatTile icon="walk" value={c.target} label="Daily target" />
            <StatTile icon="trophy" value={c.reward} label="Reward" highlight />
          </FadeInUp>

          <FadeInUp delay={360} style={styles.block}>
            <SegmentTabs tabs={CHALLENGE_TABS} active={tab} onChange={setTab} />
          </FadeInUp>

          <View style={styles.tabContent}>
            {tab === 'Rules' && (
              <>
                <RulesCard rules={c.rules} />
                <WhyJoin />
              </>
            )}
            {tab === 'Details' && <>
              {c.details.map((d) => <InfoRow key={d.title} {...d} />)}
              <View style={[styles.locationCard, { borderColor: colors.track, backgroundColor: colors.card }]}>
                <Text style={[styles.locationTitle, { color: colors.text }]}>Challenge location</Text>
                {challengeLocation ? <Text style={[styles.locationCaption, { color: colors.muted }]}>{challengeLocation.label ?? 'Challenge venue'}</Text> : <Text style={[styles.locationCaption, { color: colors.muted }]}>{invalidChallengeLocation ? 'The challenge has invalid coordinates. The map marker is hidden.' : 'No venue coordinates are available for this challenge yet.'}</Text>}
                <ChallengeMap
                  challengeTitle={c.title}
                  challengeLocation={challengeLocation}
                  userLocation={currentLocation}
                  liveLocations={live.locations.map((item) => ({ userId: item.userId, coordinate: item, updatedAt: item.updatedAt }))}
                />
                {joined && !isCompleted && <>
                  <Text style={[styles.locationCaption, { color: colors.muted }]}>Sharing starts only when you choose it. Active locations are visible to joined participants while they remain fresh.</Text>
                  <Pressable onPress={() => { void (live.sharing ? live.stop() : live.start()); }} disabled={live.busy} style={[styles.locationButton, { backgroundColor: live.sharing ? '#D94A4A' : colors.primary }]}>
                    {live.busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.locationButtonText}>{live.sharing ? 'Stop live sharing' : 'Start live sharing'}</Text>}
                  </Pressable>
                  {live.locations.length > 0 && <Text style={[styles.locationCaption, { color: colors.muted }]}>{live.locations.length} active participant location{live.locations.length === 1 ? '' : 's'} · refreshed automatically</Text>}
                  {!!live.error && <Pressable onPress={() => { void live.refresh(); }}><Text style={[styles.locationCaption, { color: '#D94A4A' }]}>{live.error} Tap to retry.</Text></Pressable>}
                  {!!live.message && <Text style={[styles.locationCaption, { color: colors.primary }]}>{live.message}</Text>}
                </>}
                <Pressable onPress={() => { void requestCurrentLocation(); }} disabled={locationLoading} style={[styles.locationButton, { backgroundColor: colors.primary }]}>
                  {locationLoading ? <ActivityIndicator color="#fff" /> : <Text style={styles.locationButtonText}>{currentLocation ? 'Refresh my location' : 'Show my location'}</Text>}
                </Pressable>
                {!!locationError && <Text style={[styles.locationCaption, { color: '#D94A4A' }]}>{locationError}</Text>}
              </View>
              <CalendarEventCard sourceType="challenge" sourceId={resolvedChallengeId} title={c.title} />
            </>}
            {tab === 'Rewards' && c.rewards.map((r) => <InfoRow key={r.title} {...r} />)}
              {tab === 'Community' && <CommunityTab challengeId={resolvedChallengeId} />}
          </View>
        </View>
      </Animated.ScrollView>

      <BottomNav
        colors={colors}
        activeScreen={activeScreen}
        onNavigate={onNavigate}
      />

      {!!error && <Pressable disabled={busy} onPress={() => { void refresh(); }} accessibilityRole="button"><Text style={[styles.feedback, { color: '#D94A4A' }]}>{error}  Tap to retry.</Text></Pressable>}
      {!!message && <Text style={[styles.feedback, { color: colors.primary }]}>{message}</Text>}
      <ConfirmSheet
        visible={confirmWithdraw}
        title="Withdraw from this challenge?"
        message="You can rejoin later. Your saved challenge progress will remain."
        confirmLabel="Yes, withdraw"
        onCancel={() => setConfirmWithdraw(false)}
        onConfirm={() => {
          setConfirmWithdraw(false);
          if (live.sharing) void live.stop();
          void toggleJoin();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  loadingState: { alignItems: 'center', justifyContent: 'center', padding: 28 },
  retryButton: { marginTop: 18, paddingHorizontal: 22, paddingVertical: 12, borderRadius: 22, backgroundColor: '#6F4BF2' },
  retryButtonText: { color: '#FFFFFF', fontWeight: '700' },
  backButton: { marginTop: 12, paddingHorizontal: 22, paddingVertical: 12 },
  sheet: {
    marginTop: -28,
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    paddingHorizontal: 20,
    paddingTop: 22,
    paddingBottom: 40,
  },
  ctaRow: { flexDirection: 'row', gap: 12 },
  cta: {
    height: 58,
    borderRadius: 29,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  ctaText: { fontSize: 17, fontWeight: '800' },
  saveBtn: {
    width: 128,
    height: 58,
    borderRadius: 29,
    borderWidth: 1.5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  saveText: { fontSize: 16, fontWeight: '800' },
  proofBtn: {
    height: 52,
    borderRadius: 26,
    borderWidth: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 12,
  },
  proofText: { fontSize: 15, fontWeight: '800' },
  feedback: { paddingHorizontal: 18, paddingVertical: 8, fontWeight: '700' },
  locationCard: { borderWidth: 1, borderRadius: 18, padding: 14, marginTop: 18 },
  locationTitle: { fontSize: 16, fontWeight: '800' },
  locationCaption: { fontSize: 12, marginTop: 7 },
  locationButton: { minHeight: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 13, marginTop: 12 },
  locationButtonText: { color: '#fff', fontWeight: '800' },
  block: { marginTop: 18 },
  statsRow: { flexDirection: 'row', gap: 10, marginTop: 14 },
  tabContent: { marginTop: 16 },
});
