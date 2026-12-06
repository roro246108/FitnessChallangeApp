
import React, { useState } from 'react';
import {
  View,
  Alert,
  Keyboard,
  Modal,
  Text,
  TextInput,
  ScrollView,
  TouchableOpacity,
  StyleSheet,

  Platform,
  ImageBackground,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import DateTimePicker from '@react-native-community/datetimepicker';
import BrandHeader from '../components/BrandHeader';
import BottomNav from '../components/BottomNav';
import useRecordWorkoutViewModel from '../viewmodels/RecordWorkoutViewModel';
import type { Colors } from '../theme/Color';

interface RecordWorkoutScreenProps {
  colors: Colors;
  darkMode: boolean;
  onBack: () => void;
  onNavigate: (screen: string) => void;
}

export default function RecordWorkoutScreen({
  colors,
  darkMode,
  onBack,
  onNavigate,
}: RecordWorkoutScreenProps) {
  const vm = useRecordWorkoutViewModel();
  const [failedWorkoutImages, setFailedWorkoutImages] = useState<Set<string>>(() => new Set());
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showTimePicker, setShowTimePicker] = useState(false);
  const [pickerDate, setPickerDate] = useState(new Date());

  const getPickerDate = (value: string): Date => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);

    if (match) {
      const year = Number(match[1]);
      const month = Number(match[2]);
      const day = Number(match[3]);
      const parsed = new Date(year, month - 1, day);

      if (
        parsed.getFullYear() === year &&
        parsed.getMonth() === month - 1 &&
        parsed.getDate() === day
      ) {
        return parsed;
      }
    }

    return new Date();
  };

  const formatDate = (value: Date): string => {
    const year = value.getFullYear();
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const day = String(value.getDate()).padStart(2, '0');

    return `${year}-${month}-${day}`;
  };
  const getPickerTime = (value: string): Date => {
    const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
    const result = new Date();
    if (match) result.setHours(Number(match[1]), Number(match[2]), 0, 0);
    return result;
  };
  const formatTime = (value: Date): string => `${String(value.getHours()).padStart(2, '0')}:${String(value.getMinutes()).padStart(2, '0')}`;

  return (
    <SafeAreaView
      edges={['top']}
      style={[styles.safe, { backgroundColor: colors.background }]}
    >
      <StatusBar style={darkMode ? 'light' : 'dark'} />

      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        <BrandHeader />
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity onPress={onBack} style={styles.backButton}>
            <Text style={[styles.backIcon, { color: colors.text }]}>
              ‹
            </Text>
          </TouchableOpacity>

          <View style={styles.headerText}>
            <Text style={[styles.heading, { color: colors.text }]}>
              Record Workout
            </Text>
            <Text style={[styles.subtitle, { color: colors.muted }]}>
              Track your effort and keep your streak alive
            </Text>
          </View>
        </View>

        {/* Start time */}
        <View style={[styles.card, styles.inputCard, { backgroundColor: colors.card }]}>
          <Text style={styles.sectionIcon}>◷</Text>
          <View style={styles.inputContent}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>Start time</Text>
            <Text style={[styles.helper, { color: colors.muted }]}>Choose when this workout started</Text>
            <TextInput
              value={vm.startTime}
              onChangeText={vm.setStartTime}
              placeholder="HH:MM"
              placeholderTextColor={colors.muted}
              keyboardType="numbers-and-punctuation"
              autoCapitalize="none"
              style={[styles.textInput, { backgroundColor: colors.background, borderColor: colors.track, color: colors.text }]}
              accessibilityLabel="Workout start time in 24-hour HH:MM format"
            />
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => { Keyboard.dismiss(); setShowTimePicker(true); }}
              style={[styles.calendarButton, { borderColor: colors.primary, backgroundColor: colors.background }]}
            >
              <Text style={{ fontSize: 18 }}>◷</Text>
              <Text style={[styles.calendarButtonText, { color: colors.primary }]}>Choose start time</Text>
            </TouchableOpacity>
            {showTimePicker && Platform.OS !== 'ios' && (
              <DateTimePicker
                value={getPickerTime(vm.startTime)}
                mode="time"
                display="default"
                onChange={(event, selectedTime) => {
                  setShowTimePicker(false);
                  if (event.type === 'set' && selectedTime) vm.setStartTime(formatTime(selectedTime));
                }}
              />
            )}
          </View>
        </View>

        {/* Workout Type */}
        <View style={[styles.card, { backgroundColor: colors.card }]}>
          <View style={styles.sectionHeading}>
            <Text style={styles.sectionIcon}>⚒</Text>

            <View style={{ flex: 1 }}>
              <Text style={[styles.sectionTitle, { color: colors.text }]}>
                Workout Type
              </Text>
              <Text style={[styles.helper, { color: colors.muted }]}>
                Select your workout type
              </Text>
            </View>
          </View>

          {/* Workout cards with full-size photos */}
          <View style={styles.typeGrid}>
            {vm.workoutTypes.map((item) => {
              const selected = vm.workoutType === item.id;

              return (
                <TouchableOpacity
                  key={item.id}
                  onPress={() => vm.setWorkoutType(item.id)}
                  activeOpacity={0.85}
                  style={[
                    styles.typeButton,
                    {
                      borderColor: selected
                        ? colors.primary
                        : colors.track,
                    },
                  ]}
                >
                  <ImageBackground
                    source={vm.workoutImageUrls[item.id] && !failedWorkoutImages.has(item.id)
                      ? { uri: vm.workoutImageUrls[item.id]! }
                      : undefined}
                    style={styles.typeImageBackground}
                    imageStyle={styles.typeImageStyle}
                    resizeMode="cover"
                    onError={() => setFailedWorkoutImages((current) => new Set(current).add(item.id))}
                  >
                    <View
                      style={[
                        styles.typeImageOverlay,
                        {
                          backgroundColor: selected
                            ? 'rgba(44, 24, 105, 0.22)'
                            : 'rgba(8, 6, 24, 0.32)',
                        },
                      ]}
                    />

                    {selected && (
                      <View style={styles.selectedBadge}>
                        <Text style={styles.selectedBadgeText}>✓</Text>
                      </View>
                    )}

                    <Text numberOfLines={1} style={styles.typeLabel}>
                      {item.label}
                    </Text>
                  </ImageBackground>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Banner photo changes with the selected workout */}
          <ImageBackground
            source={vm.workoutImageUrls[vm.workoutType] && !failedWorkoutImages.has(vm.workoutType)
              ? { uri: vm.workoutImageUrls[vm.workoutType]! }
              : undefined}
            style={styles.banner}
            imageStyle={styles.bannerImage}
            resizeMode="cover"
            onError={() => setFailedWorkoutImages((current) => new Set(current).add(vm.workoutType))}
          >
            <View style={styles.bannerOverlay} />

            <View style={styles.bannerTextBox}>
              <Text style={styles.bannerEyebrow}>
                YOUR WORKOUT
              </Text>

              <Text style={styles.bannerTitle}>
                {vm.workoutType}
              </Text>

              <Text style={styles.bannerSubtitle}>
                Every workout counts. Keep going!
              </Text>
            </View>
          </ImageBackground>
        </View>

        {/* Duration */}
        <View
          style={[
            styles.card,
            styles.compactCard,
            { backgroundColor: colors.card },
          ]}
        >
          <View style={styles.sectionHeading}>
            <Text style={styles.sectionIcon}>◷</Text>

            <View>
              <Text style={[styles.sectionTitle, { color: colors.text }]}>
                Duration
              </Text>
              <Text style={[styles.helper, { color: colors.muted }]}>
                How long did you work out?
              </Text>
            </View>
          </View>

          <View style={styles.durationControls}>
            <TouchableOpacity
              accessibilityLabel="Decrease workout duration"
              onPress={() => vm.updateDuration(-5)}
              style={[
                styles.durationButton,
                { backgroundColor: colors.track },
              ]}
            >
              <Text
                style={[
                  styles.durationButtonText,
                  { color: colors.primary },
                ]}
              >
                −
              </Text>
            </TouchableOpacity>

            <View
              style={[
                styles.durationValueBox,
                {
                  borderColor: colors.track,
                  backgroundColor: colors.background,
                },
              ]}
            >
              <Text style={[styles.durationValue, { color: colors.text }]}>
                {vm.duration}
              </Text>
              <Text
                style={[styles.durationUnit, { color: colors.muted }]}
              >
                minutes
              </Text>
            </View>

            <TouchableOpacity
              accessibilityLabel="Increase workout duration"
              onPress={() => vm.updateDuration(5)}
              style={[
                styles.durationButton,
                { backgroundColor: colors.track },
              ]}
            >
              <Text
                style={[
                  styles.durationButtonText,
                  { color: colors.primary },
                ]}
              >
                +
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Date */}
        <View
          style={[
            styles.card,
            styles.inputCard,
            { backgroundColor: colors.card },
          ]}
        >
          <Text style={styles.sectionIcon}>▦</Text>

          <View style={styles.inputContent}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              Date
            </Text>

            <Text style={[styles.helper, { color: colors.muted }]}>
              Choose a date or enter it manually
            </Text>

            <TextInput
              value={vm.date}
              onChangeText={vm.setDate}
              placeholder="YYYY-MM-DD"
              placeholderTextColor={colors.muted}
              style={[
                styles.textInput,
                {
                  backgroundColor: colors.background,
                  borderColor: colors.track,
                  color: colors.text,
                },
              ]}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="numbers-and-punctuation"
              accessibilityLabel="Enter workout date in YYYY-MM-DD format"
            />

            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => {
                Keyboard.dismiss();
                const selectedDate = getPickerDate(vm.date);
                setPickerDate(selectedDate);
                setShowDatePicker(true);
              }}
              style={[
                styles.calendarButton,
                {
                  borderColor: colors.primary,
                  backgroundColor: colors.background,
                },
              ]}
            >
              <Text style={{ fontSize: 18 }}>📅</Text>
              <Text
                style={[
                  styles.calendarButtonText,
                  { color: colors.primary },
                ]}
              >
                Choose from Calendar
              </Text>
            </TouchableOpacity>

            {showDatePicker && Platform.OS !== 'ios' && (
              <DateTimePicker
                value={getPickerDate(vm.date)}
                mode="date"
                display="calendar"
                maximumDate={new Date()}
                onChange={(event, selectedDate) => {
                  setShowDatePicker(false);

                  if (event.type === 'set' && selectedDate) {
                    vm.setDate(formatDate(selectedDate));
                  }
                }}
              />
            )}
          </View>
        </View>

        {/* Notes */}
        <View
          style={[
            styles.card,
            styles.inputCard,
            { backgroundColor: colors.card },
          ]}
        >
          <Text style={styles.sectionIcon}>▤</Text>

          <View style={styles.inputContent}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              Notes
            </Text>

            <TextInput
              value={vm.notes}
              onChangeText={vm.setNotes}
              placeholder="How did your workout feel?"
              placeholderTextColor={colors.muted}
              multiline
              maxLength={300}
              style={[
                styles.textInput,
                styles.notesInput,
                {
                  backgroundColor: colors.background,
                  borderColor: colors.track,
                  color: colors.text,
                },
              ]}
              accessibilityLabel="Workout notes"
            />

            <Text
              style={[
                styles.characterCount,
                { color: colors.muted },
              ]}
            >
              {vm.notes.length}/300
            </Text>
          </View>
        </View>

        {/* Effort */}
        <View
          style={[
            styles.card,
            styles.compactCard,
            { backgroundColor: colors.card },
          ]}
        >
          <View style={styles.sectionHeading}>
            <Text style={styles.sectionIcon}>▥</Text>

            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              Effort Level
            </Text>
          </View>

          <View style={styles.effortRow}>
            {vm.effortLevels.map((item) => {
              const selected = vm.effort === item.id;

              return (
                <TouchableOpacity
                  key={item.id}
                  onPress={() => vm.setEffort(item.id)}
                  style={[
                    styles.effortButton,
                    {
                      backgroundColor: selected
                        ? colors.primary
                        : colors.background,
                      borderColor: colors.track,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.effortDot,
                      { backgroundColor: item.color },
                    ]}
                  />

                  <Text
                    style={[
                      styles.effortText,
                      { color: selected ? '#FFFFFF' : colors.text },
                    ]}
                  >
                    {item.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Calories */}
        <View
          style={[
            styles.caloriesCard,
            {
              backgroundColor: colors.card,
              borderColor: colors.lime,
            },
          ]}
        >
          <View style={styles.caloriesIconBox}>
            <Text style={{ fontSize: 26 }}>🔥</Text>
          </View>

          <View style={{ flex: 1 }}>
            <Text style={[styles.caloriesTitle, { color: colors.text }]}>
              Estimated Calories
            </Text>
            <Text style={[styles.helper, { color: colors.muted }]}>
              Based on duration and type
            </Text>
          </View>

          <View style={styles.caloriesValueBox}>
            <Text style={[styles.caloriesValue, { color: colors.text }]}>
              {vm.calories}
            </Text>
            <Text style={[styles.helper, { color: colors.muted }]}>
              calories
            </Text>
          </View>
        </View>

        {vm.error ? (
          <Text accessibilityRole="alert" style={styles.errorText}>
            {vm.error}
          </Text>
        ) : null}

        {vm.message ? (
          <View style={styles.successBox}>
            <Text style={styles.successText}>{vm.message}</Text>
          </View>
        ) : null}
        {vm.calendarFeedback ? <Text accessibilityRole="alert" style={[styles.helper, { color: vm.calendarFeedback.includes('failed') || vm.calendarFeedback.includes('could not') ? '#D9435F' : colors.primary, marginBottom: 12 }]}>{vm.calendarFeedback}</Text> : null}

        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() => void vm.saveWorkout()}
          disabled={vm.isSaving || vm.isLoading}
          accessibilityState={{
            disabled: vm.isSaving || vm.isLoading,
            busy: vm.isSaving || vm.isLoading,
          }}
          style={[
            styles.saveButton,
            {
              backgroundColor: colors.primary,
              opacity: vm.isSaving || vm.isLoading ? 0.65 : 1,
            },
          ]}
        >
          <Text style={styles.saveButtonText}>
            {vm.isSaving
              ? 'Saving...'
              : vm.isLoading ? 'Loading workouts...'
              : vm.editingId ? 'Update Workout  ✓' : 'Save Workout  →'}
          </Text>
        </TouchableOpacity>

        {vm.isLoading ? (
          <Text style={[styles.helper, { color: colors.muted, marginBottom: 12 }]}>Loading saved workouts...</Text>
        ) : null}
        {!vm.isLoading && vm.loadError ? (
          <TouchableOpacity onPress={() => void vm.loadWorkouts()} disabled={vm.isSaving}>
            <Text style={[styles.helper, { color: colors.primary, marginBottom: 12 }]}>Retry loading saved workouts</Text>
          </TouchableOpacity>
        ) : null}

        {/* Saved workouts */}
        {vm.workouts.length > 0 && (
          <View style={styles.savedSection}>
            <View style={styles.savedHeader}>
              <Text style={[styles.savedTitle, { color: colors.text }]}>
                Saved Workouts
              </Text>

              <TouchableOpacity onPress={vm.resetForm}>
                <Text
                  style={{ color: colors.primary, fontWeight: '700' }}
                >
                  New
                </Text>
              </TouchableOpacity>
            </View>

            {vm.workouts.map((workout) => (
              <View
                key={workout.id}
                style={[
                  styles.savedWorkout,
                  { backgroundColor: colors.card },
                ]}
              >
                <View style={{ flex: 1 }}>
                  <Text
                    style={[
                      styles.savedWorkoutTitle,
                      { color: colors.text },
                    ]}
                  >
                    {workout.type} · {workout.duration} min
                  </Text>

                  <Text style={[styles.helper, { color: colors.muted }]}>
                    {workout.date} · {workout.startTime ?? 'Time not recorded'} · {workout.calories} estimated kcal
                  </Text>
                  {vm.calendarStatuses[workout.id] ? (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 }}>
                      <Text style={[styles.helper, { color: vm.calendarStatuses[workout.id] === 'failed' ? '#D9435F' : colors.muted }]}>Calendar: {vm.calendarStatuses[workout.id]}</Text>
                      {(vm.calendarStatuses[workout.id] === 'failed' || vm.calendarStatuses[workout.id] === 'pending') && <TouchableOpacity onPress={() => void vm.retryCalendarSync(workout.id)}><Text style={{ color: colors.primary, fontSize: 11, fontWeight: '800' }}>Retry</Text></TouchableOpacity>}
                    </View>
                  ) : null}

                  {workout.notes ? (
                    <Text
                      style={[
                        styles.savedNotes,
                        { color: colors.muted },
                      ]}
                    >
                      {workout.notes}
                    </Text>
                  ) : null}
                </View>

                <View style={styles.workoutActions}>
                  <TouchableOpacity
                    disabled={vm.isSaving || Boolean(vm.deletingId)}
                    onPress={() => vm.editWorkout(workout)}
                  >
                    <Text style={{ color: colors.primary, fontWeight: '700' }}>
                      Edit
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    disabled={vm.isSaving || Boolean(vm.deletingId)}
                    accessibilityRole="button"
                    accessibilityLabel={`Delete ${workout.type} workout`}
                    onPress={() => Alert.alert(
                      'Delete workout?',
                      'This workout will be removed from your records.',
                      [
                        { text: 'Cancel', style: 'cancel' },
                        { text: 'Delete', style: 'destructive', onPress: () => { void vm.deleteWorkout(workout.id); } },
                      ],
                    )}
                  >
                    <Text style={{ color: '#D9435F', fontWeight: '700' }}>
                      {vm.deletingId === workout.id ? 'Deleting…' : 'Delete'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))}
          </View>
        )}
      </ScrollView>

      {Platform.OS === 'ios' && (
        <Modal
          visible={showDatePicker}
          transparent
          animationType="slide"
          onRequestClose={() => setShowDatePicker(false)}
        >
          <View style={styles.dateModalBackdrop}>
            <View style={[styles.dateModal, { backgroundColor: colors.card }]}>
              <View style={[styles.dateModalHeader, { borderBottomColor: colors.track }]}>
                <TouchableOpacity onPress={() => setShowDatePicker(false)}>
                  <Text style={[styles.dateModalAction, { color: colors.muted }]}>Cancel</Text>
                </TouchableOpacity>
                <Text style={[styles.dateModalTitle, { color: colors.text }]}>Choose workout date</Text>
                <TouchableOpacity
                  onPress={() => {
                    vm.setDate(formatDate(pickerDate));
                    setShowDatePicker(false);
                  }}
                >
                  <Text style={[styles.dateModalAction, { color: colors.primary }]}>Done</Text>
                </TouchableOpacity>
              </View>
              <DateTimePicker
                value={pickerDate}
                mode="date"
                display="inline"
                themeVariant={darkMode ? 'dark' : 'light'}
                textColor={colors.text}
                accentColor={colors.primary}
                maximumDate={new Date()}
                onChange={(_event, selectedDate) => {
                  if (selectedDate) setPickerDate(selectedDate);
                }}
                style={styles.iosDatePicker}
              />
            </View>
          </View>
        </Modal>
      )}

      {Platform.OS === 'ios' && (
        <Modal visible={showTimePicker} transparent animationType="slide" onRequestClose={() => setShowTimePicker(false)}>
          <View style={styles.dateModalBackdrop}>
            <View style={[styles.dateModal, { backgroundColor: colors.card }]}>
              <View style={[styles.dateModalHeader, { borderBottomColor: colors.track }]}>
                <TouchableOpacity onPress={() => setShowTimePicker(false)}><Text style={[styles.dateModalAction, { color: colors.muted }]}>Cancel</Text></TouchableOpacity>
                <Text style={[styles.dateModalTitle, { color: colors.text }]}>Choose workout time</Text>
                <TouchableOpacity onPress={() => { vm.setStartTime(formatTime(pickerDate)); setShowTimePicker(false); }}><Text style={[styles.dateModalAction, { color: colors.primary }]}>Done</Text></TouchableOpacity>
              </View>
              <DateTimePicker value={getPickerTime(vm.startTime)} mode="time" display="spinner" themeVariant={darkMode ? 'dark' : 'light'} textColor={colors.text} accentColor={colors.primary} onChange={(_event, value) => { if (value) setPickerDate(value); }} />
            </View>
          </View>
        </Modal>
      )}

      <BottomNav
        colors={colors}
        activeScreen="Record Workout"
        onNavigate={onNavigate}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },

  content: {
    paddingHorizontal: 15,
    paddingTop: 10,
    paddingBottom: 22,
  },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 18,
  },

  backButton: { width: 28, marginRight: 7 },
  backIcon: { fontSize: 38, lineHeight: 42 },
  headerText: { flex: 1 },
  heading: { fontSize: 22, fontWeight: '800' },
  subtitle: { fontSize: 11, marginTop: 4 },

  card: {
    borderRadius: 18,
    padding: 13,
    marginBottom: 11,
  },

  sectionHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },

  sectionIcon: {
    fontSize: 23,
    color: '#A38DF2',
    width: 27,
    textAlign: 'center',
  },

  sectionTitle: { fontSize: 14, fontWeight: '800' },
  helper: { fontSize: 11, marginTop: 4 },

  typeGrid: {
    flexDirection: 'row',
    gap: 7,
    marginTop: 14,
  },

  // Larger cards; photos fill the entire card.
  typeButton: {
    flex: 1,
    minWidth: 0,
    height: 115,
    borderWidth: 2,
    borderRadius: 13,
    overflow: 'hidden',
    padding: 0,
  },

  typeImageBackground: {
    flex: 1,
    width: '100%',
    justifyContent: 'flex-end',
  },

  typeImageStyle: {
    borderRadius: 11,
  },

  typeImageOverlay: {
    ...StyleSheet.absoluteFill,
  },

  typeLabel: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
    textAlign: 'center',
    paddingVertical: 9,
    paddingHorizontal: 3,
    backgroundColor: 'rgba(8, 6, 24, 0.55)',
  },

  selectedBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 21,
    height: 21,
    borderRadius: 11,
    backgroundColor: '#6F4BF2',
    alignItems: 'center',
    justifyContent: 'center',
  },

  selectedBadgeText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '900',
  },

  // Full-width background photo that changes with the workout type.
  banner: {
    height: 130,
    borderRadius: 14,
    backgroundColor: '#6340B9',
    marginTop: 11,
    overflow: 'hidden',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },

  bannerImage: {
    borderRadius: 14,
  },

  bannerOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(48, 24, 105, 0.62)',
  },

  bannerTextBox: {
    flex: 1,
    justifyContent: 'center',
  },

  bannerEyebrow: {
    color: '#CDFF7E',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.5,
    marginBottom: 5,
  },

  bannerTitle: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '800',
  },

  bannerSubtitle: {
    color: '#F1E9FF',
    fontSize: 11,
    marginTop: 6,
  },

  compactCard: { paddingVertical: 13 },

  durationControls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    marginTop: 12,
  },

  durationButton: {
    width: 55,
    height: 49,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },

  durationButtonText: { fontSize: 29, lineHeight: 34 },

  durationValueBox: {
    width: 110,
    height: 49,
    borderWidth: 1,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },

  durationValue: { fontSize: 23, fontWeight: '800' },
  durationUnit: { fontSize: 10 },

  inputCard: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'flex-start',
  },

  inputContent: { flex: 1 },

  textInput: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 8,
    fontSize: 12,
    minHeight: 42,
  },

  calendarButton: {
    marginTop: 10,
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },

  calendarButtonText: {
    fontSize: 13,
    fontWeight: '700',
  },

  notesInput: {
    minHeight: 68,
    textAlignVertical: 'top',
  },

  characterCount: {
    fontSize: 10,
    textAlign: 'right',
    marginTop: 4,
  },

  effortRow: {
    flexDirection: 'row',
    gap: 7,
    marginTop: 12,
  },

  effortButton: {
    flex: 1,
    minWidth: 0,
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 2,
  },

  effortDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },

  effortText: {
    fontSize: 10,
    fontWeight: '700',
  },

  caloriesCard: {
    borderRadius: 17,
    borderWidth: 1,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
  },

  caloriesIconBox: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: '#E9F7B8',
    alignItems: 'center',
    justifyContent: 'center',
  },

  caloriesTitle: { fontSize: 12, fontWeight: '800' },
  caloriesValueBox: { alignItems: 'flex-end' },
  caloriesValue: { fontSize: 23, fontWeight: '800' },

  errorText: {
    color: '#FF6B6B',
    fontSize: 12,
    marginBottom: 10,
  },

  successBox: {
    backgroundColor: '#DFF6C3',
    borderRadius: 10,
    padding: 10,
    marginBottom: 10,
  },

  successText: {
    color: '#285A23',
    fontSize: 12,
    fontWeight: '700',
  },

  saveButton: {
    minHeight: 51,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 22,
  },

  saveButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },

  savedSection: { marginBottom: 20 },

  savedHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },

  savedTitle: { fontSize: 17, fontWeight: '800' },

  savedWorkout: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 14,
    padding: 12,
    marginBottom: 8,
  },

  savedWorkoutTitle: { fontSize: 13, fontWeight: '800' },
  savedNotes: { fontSize: 11, marginTop: 5 },
  workoutActions: { alignItems: 'flex-end', gap: 12 },
  dateModalBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
  },
  dateModal: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingBottom: 24,
  },
  dateModalHeader: {
    minHeight: 54,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dateModalTitle: { fontSize: 15, fontWeight: '700' },
  dateModalAction: { fontSize: 15, fontWeight: '700' },
  iosDatePicker: { alignSelf: 'stretch', marginHorizontal: 10 },

});
