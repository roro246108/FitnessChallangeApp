
import React from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';

import ActivitySummary from '../components/ActivitySummary';
import BrandHeader from '../components/BrandHeader';
import BottomNav from '../components/BottomNav';
import ChallengeCard from '../components/ChallengeCard';
import type { Colors } from '../theme/Color';
import useHomeViewModel from '../viewmodels/HomeViewModel';

interface HomeScreenProps {
  vm: ReturnType<typeof useHomeViewModel>;
  colors: Colors;
  firstName: string;
  onOpenChallenge: (challengeId: string) => void;
}

export default function HomeScreen({
  vm,
  colors,
  firstName,
  onOpenChallenge,
}: HomeScreenProps) {
  const actions = [
    { icon: '🏃', title: 'Log Workout', screen: 'Record Workout' },
    { icon: '⚑', title: 'My Goals', screen: 'My Goals' },
    { icon: '🏆', title: 'Challenges', screen: 'Challenges' },
    { icon: '👥', title: 'Friends', screen: 'Friends' },
  ];

  const stepsAvailable = vm.stepStatus === 'ready';

  const progressItems = [
    {
      icon: '👟',
      label: 'Steps',
      value: stepsAvailable ? vm.activity.steps.toLocaleString() : '—',
      goal: vm.activity.stepsGoal.toLocaleString(),
      progress: stepsAvailable ? (vm.activity.steps / vm.activity.stepsGoal) * 100 : 0,
      color: colors.primary,
    },
    {
      icon: '◷',
      label: 'Workout Time',
      value: vm.activity.workoutMinutes.toLocaleString(),
      goal: `${vm.activity.workoutGoal} mins`,
      progress:
        (vm.activity.workoutMinutes / vm.activity.workoutGoal) * 100,
      color: colors.lavender,
    },
    {
      icon: '🔥',
      label: 'Calories',
      value: vm.activity.calories.toLocaleString(),
      goal: `${vm.activity.caloriesGoal} kcal`,
      progress:
        (vm.activity.calories / vm.activity.caloriesGoal) * 100,
      color: colors.lime,
    },
  ];

  return (
    <SafeAreaView
      edges={['top']}
      style={[styles.safe, { backgroundColor: colors.background }]}
    >
      <StatusBar style={vm.darkMode ? 'light' : 'dark'} />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        <BrandHeader />
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.greeting, { color: colors.text }]}>
              Hello {firstName}!
            </Text>
            <Text style={[styles.subtitle, { color: colors.muted }]}>
              Keep moving, you&apos;re doing great!
            </Text>
          </View>

        </View>

        <ActivitySummary activity={vm.activity} colors={colors} stepsAvailable={stepsAvailable} />
        <Text style={[styles.dataNote, { color: colors.muted }]}>
          {vm.stepNote}
        </Text>

        {vm.error ? (
          <View style={[styles.feedback, { backgroundColor: colors.card }]}>
            <Text style={[styles.feedbackText, { color: colors.text }]}>{vm.error}</Text>
            <TouchableOpacity onPress={() => void vm.refresh()} accessibilityRole="button">
              <Text style={{ color: colors.primary, fontWeight: '700', marginTop: 8 }}>Try again</Text>
            </TouchableOpacity>
          </View>
        ) : null}
        {vm.isLoading ? (
          <ActivityIndicator color={colors.primary} style={styles.loader} accessibilityLabel="Loading dashboard" />
        ) : null}

        <View style={styles.actions}>
          {actions.map((item) => (
            <TouchableOpacity
              key={item.title}
              onPress={() => vm.navigateTo(item.screen)}
              style={[
                styles.action,
                {
                  backgroundColor:
                    item.title === 'Log Workout'
                      ? colors.primary
                      : colors.card,
                },
              ]}
            >
              <Text style={styles.actionIcon}>{item.icon}</Text>
              <Text
                numberOfLines={1}
                style={[
                  styles.actionText,
                  {
                    color:
                      item.title === 'Log Workout' ? '#FFFFFF' : colors.text,
                  },
                ]}
              >
                {item.title}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              Active Challenges
            </Text>
            <TouchableOpacity onPress={() => vm.navigateTo('Challenges')}>
              <Text style={{ color: colors.primary, fontWeight: '700' }}>
                View All
              </Text>
            </TouchableOpacity>
          </View>

          {!vm.isLoading && !vm.error && vm.challenges.length === 0 ? (
            <Text style={[styles.emptyText, { color: colors.muted }]}>You have no active challenges yet.</Text>
          ) : null}
          {vm.challenges.map((challenge) => (
            <ChallengeCard
              key={challenge.id}
              challenge={challenge}
              colors={colors}
              onPress={onOpenChallenge}
            />
          ))}
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>Upcoming Events</Text>
            <TouchableOpacity onPress={() => void vm.refreshUpcomingEvents()} accessibilityRole="button" accessibilityLabel="Refresh upcoming events">
              <Text style={{ color: colors.primary, fontWeight: '700' }}>Refresh</Text>
            </TouchableOpacity>
          </View>
          {vm.calendarState === 'loading' ? <ActivityIndicator color={colors.primary} /> : null}
          {vm.calendarState === 'disconnected' ? (
            <View style={[styles.eventNotice, { backgroundColor: colors.card }]}>
              <Text style={[styles.emptyText, { color: colors.muted }]}>Connect Google Calendar to see your upcoming MoveWell events.</Text>
              <TouchableOpacity onPress={() => vm.navigateTo('Profile')}><Text style={{ color: colors.primary, fontWeight: '800', marginTop: 8 }}>Open Connected Apps</Text></TouchableOpacity>
            </View>
          ) : null}
          {vm.calendarState === 'error' ? (
            <TouchableOpacity onPress={() => void vm.refreshUpcomingEvents()} style={[styles.eventNotice, { backgroundColor: colors.card }]} accessibilityRole="button">
              <Text style={[styles.emptyText, { color: colors.text }]}>{vm.calendarError || 'Upcoming events could not be loaded.'}</Text>
              <Text style={{ color: colors.primary, fontWeight: '800', marginTop: 8 }}>Tap to retry</Text>
            </TouchableOpacity>
          ) : null}
          {vm.calendarState === 'ready' && vm.upcomingEvents.length === 0 ? <Text style={[styles.emptyText, { color: colors.muted }]}>No upcoming MoveWell events in the next 90 days.</Text> : null}
          {vm.calendarState === 'ready' ? vm.upcomingEvents.map((event) => {
            const start = event.start ? new Date(event.allDay ? `${event.start}T00:00:00` : event.start) : null;
            const dateLabel = start && Number.isFinite(start.getTime()) ? start.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) : 'Date unavailable';
            const timeLabel = event.allDay ? 'All day' : start && Number.isFinite(start.getTime()) ? start.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : '';
            const typeLabel = event.sourceType === 'workout' ? 'Workout' : event.sourceType === 'challenge' ? 'Challenge' : event.sourceType === 'goal' ? 'Goal' : 'Google Calendar';
            return (
              <View key={event.googleEventId} style={[styles.eventCard, { backgroundColor: colors.card, borderColor: colors.track }]}>
                <View style={[styles.eventMarker, { backgroundColor: colors.primary }]} />
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={[styles.eventTitle, { color: colors.text }]}>{event.title || 'MoveWell event'}</Text>
                  <Text style={[styles.eventMeta, { color: colors.muted }]}>{typeLabel} · {dateLabel}{timeLabel ? ` · ${timeLabel}` : ''}</Text>
                </View>
              </View>
            );
          }) : null}
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              Your Progress
            </Text>
            <TouchableOpacity onPress={() => vm.navigateTo('My Goals')}>
              <Text style={{ color: colors.primary, fontWeight: '700' }}>
                View All
              </Text>
            </TouchableOpacity>
          </View>

          <View style={styles.progressRow}>
            {progressItems.map((item) => (
              <View
                key={item.label}
                style={[styles.progressCard, { backgroundColor: colors.card }]}
              >
                <Text style={[styles.progressLabel, { color: colors.text }]}>
                  {item.icon} {item.label}
                </Text>
                <Text style={[styles.progressValue, { color: colors.text }]}>
                  {item.value}
                </Text>
                <Text style={[styles.progressGoal, { color: colors.muted }]}>
                  / {item.goal}
                </Text>
                <View style={[styles.progressTrack, { backgroundColor: colors.track }]}>
                  <View
                    style={[
                      styles.progressFill,
                      {
                        width: `${Math.min(100, Math.max(0, item.progress))}%`,
                        backgroundColor: item.color,
                      },
                    ]}
                  />
                </View>
              </View>
            ))}
          </View>
        </View>
      </ScrollView>

      <BottomNav
        colors={colors}
        activeScreen={vm.activeScreen}
        onNavigate={vm.navigateTo}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 24 },
  dataNote: { fontSize: 11, marginTop: -8, marginBottom: 16, textAlign: 'center' },
  feedback: { borderRadius: 14, padding: 12, marginBottom: 16 },
  feedbackText: { fontSize: 12, lineHeight: 18 },
  loader: { marginBottom: 16 },
  emptyText: { fontSize: 13, paddingVertical: 12 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 20,
  },
  greeting: { fontSize: 26, fontWeight: '800' },
  subtitle: { fontSize: 13, marginTop: 5 },
  actions: { flexDirection: 'row', gap: 8, marginBottom: 24 },
  action: {
    flex: 1,
    minWidth: 0,
    height: 78,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2,
  },
  actionIcon: { fontSize: 23, marginBottom: 6 },
  actionText: { fontSize: 10, fontWeight: '600' },
  section: { marginBottom: 24 },
  eventNotice: { borderRadius: 14, padding: 14 },
  eventCard: { flexDirection: 'row', alignItems: 'center', gap: 11, borderWidth: 1, borderRadius: 14, padding: 13, marginBottom: 8 },
  eventMarker: { width: 4, alignSelf: 'stretch', borderRadius: 3 },
  eventTitle: { fontSize: 13, fontWeight: '800' },
  eventMeta: { fontSize: 11, marginTop: 4 },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionTitle: { fontSize: 17, fontWeight: '800' },
  progressRow: { flexDirection: 'row', gap: 8 },
  progressCard: {
    flex: 1,
    minWidth: 0,
    padding: 9,
    borderRadius: 15,
  },
  progressLabel: { fontSize: 10, fontWeight: '600', marginBottom: 10 },
  progressValue: { fontSize: 19, fontWeight: '800' },
  progressGoal: { fontSize: 9, marginVertical: 7 },
  progressTrack: { height: 7, borderRadius: 5, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 5 },
});
