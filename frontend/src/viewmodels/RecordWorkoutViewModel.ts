
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  WORKOUT_TYPES,
  EFFORT_LEVELS,
  getTodayDate,
  estimateCalories,
} from '../models/WorkoutModel';
import type { Workout, WorkoutDraft } from '../models/WorkoutModel';
import { workoutRepository } from '../repositories/workoutRepository';
import { calendarRepository } from '../repositories/calendarRepository';
import { getDeviceTimeZone } from '../models/CalendarEventModel';
import { imageRepository } from '../repositories/imageRepository';

type WorkoutType = (typeof WORKOUT_TYPES)[number]['id'];
type EffortLevel = (typeof EFFORT_LEVELS)[number]['id'];

export default function useRecordWorkoutViewModel() {
  const [workoutImageUrls] = useState(() => imageRepository.getWorkoutImageUrls());
  const [workoutType, setWorkoutType] =
    useState<WorkoutType>('Running');

  const [duration, setDuration] = useState<number>(45);
  const [date, setDate] = useState<string>(getTodayDate());
  const [startTime, setStartTime] = useState<string>(() => {
    const now = new Date();
    return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  });
  const [notes, setNotes] = useState<string>('');
  const [effort, setEffort] =
    useState<EffortLevel>('Moderate');

  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState<string>('');
  const [loadError, setLoadError] = useState<string>('');
  const [message, setMessage] = useState<string>('');
  const [calendarFeedback, setCalendarFeedback] = useState<string>('');
  const [calendarStatuses, setCalendarStatuses] = useState<Record<string, string>>({});
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const savingRef = useRef(false);
  const deletingRef = useRef(false);

  const logFailure = (operation: string, cause: unknown): void => {
    if (__DEV__) {
      // Repository errors are already sanitized; avoid logging auth/session data.
      console.error(`[RecordWorkout] ${operation} failed`, cause instanceof Error ? cause.message : 'Unexpected error');
    }
  };

  const loadWorkouts = useCallback(async (): Promise<void> => {
    setIsLoading(true);
    try {
      const savedWorkouts = await workoutRepository.fetchWorkouts();
      setWorkouts(savedWorkouts);
      const syncResults = await Promise.allSettled(savedWorkouts.map((workout) => calendarRepository.getWorkoutSyncRecord(workout.id)));
      setCalendarStatuses(Object.fromEntries(syncResults.flatMap((result, index) => result.status === 'fulfilled' && result.value ? [[savedWorkouts[index].id, result.value.status]] : [])));
      setLoadError('');
      setError('');
    } catch (loadError) {
      logFailure('load', loadError);
      const message =
        loadError instanceof Error
          ? loadError.message
          : 'Unable to load workouts. Please try again.';
      setLoadError(message);
      setError(message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(loadWorkouts);
  }, [loadWorkouts]);

  const calories = useMemo(
    () => estimateCalories(workoutType, duration, effort),
    [workoutType, duration, effort]
  );

  const updateDuration = (amount: number): void => {
    setDuration((current) =>
      Math.max(1, Math.min(300, current + amount))
    );

    setError('');
    setMessage('');
  };

  const clearFeedback = (): void => {
    setError('');
    setMessage('');
    setCalendarFeedback('');
  };

  const updateWorkoutType = (value: WorkoutType): void => {
    setWorkoutType(value);
    clearFeedback();
  };

  const updateDate = (value: string): void => {
    setDate(value);
    clearFeedback();
  };

  const updateNotes = (value: string): void => {
    // Enforce the same limit as the TextInput for callers outside the screen.
    setNotes(value.slice(0, 300));
    clearFeedback();
  };

  const updateEffort = (value: EffortLevel): void => {
    setEffort(value);
    clearFeedback();
  };

  const resetForm = (): void => {
    setWorkoutType('Running');
    setDuration(45);
    setDate(getTodayDate());
    const now = new Date();
    setStartTime(`${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`);
    setNotes('');
    setEffort('Moderate');
    setEditingId(null);
    setError('');
    setMessage('');
  };

  const editWorkout = (workout: Workout): void => {
    setWorkoutType(workout.type);
    setDuration(workout.duration);
    setDate(workout.date);
    setStartTime(workout.startTime ?? '');
    setNotes(workout.notes);
    setEffort(workout.effort);
    setEditingId(workout.id);
    setError('');
    setMessage('');
  };

  const saveWorkout = async (): Promise<boolean> => {
    if (savingRef.current || deletingRef.current || isLoading) return false;
    const trimmedDate = date.trim();

    clearFeedback();

    if (!WORKOUT_TYPES.some((item) => item.id === workoutType)) {
      setError('Select a valid workout type.');
      return false;
    }

    if (!EFFORT_LEVELS.some((item) => item.id === effort)) {
      setError('Select a valid effort level.');
      return false;
    }

    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(startTime)) {
      setError('Choose a valid workout start time.');
      return false;
    }

    if (notes.length > 300) {
      setError('Notes must be 300 characters or fewer.');
      return false;
    }

    // 1. Check that the date is not empty.
    if (!trimmedDate) {
      setError('Please enter a workout date.');
      return false;
    }

    // 2. Validate YYYY-MM-DD format.
    const dateMatch =
      /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmedDate);

    if (!dateMatch) {
      setError('Enter a valid date in YYYY-MM-DD format.');
      return false;
    }

    const year = Number(dateMatch[1]);
    const month = Number(dateMatch[2]);
    const day = Number(dateMatch[3]);

    // 3. Validate the actual calendar date using local time.
    // Do not use toISOString(), because it converts to UTC.
    const parsedDate = new Date(year, month - 1, day);

    const validDate =
      parsedDate.getFullYear() === year &&
      parsedDate.getMonth() === month - 1 &&
      parsedDate.getDate() === day;

    if (!validDate) {
      setError('Enter a valid date in YYYY-MM-DD format.');
      return false;
    }

    // 4. Prevent future workout dates.
    // Both values use YYYY-MM-DD, so string comparison is safe.
    if (trimmedDate > getTodayDate()) {
      setError('Workout date cannot be in the future.');
      return false;
    }

    // 5. Validate workout duration.
    if (
      !Number.isFinite(duration) ||
      duration < 1 ||
      duration > 300
    ) {
      setError('Duration must be between 1 and 300 minutes.');
      return false;
    }

    // 6. Create the workout payload. Database IDs are generated by Supabase.
    const workout: WorkoutDraft = {
      type: workoutType,
      duration,
      date: trimmedDate,
      startTime,
      notes: notes.trim(),
      effort,
      calories,
    };

    savingRef.current = true;
    setIsSaving(true);
    try {
      const savedWorkout = editingId
        ? await workoutRepository.updateWorkout(editingId, workout)
        : await workoutRepository.createWorkout(workout);

      const wasEditing = Boolean(editingId);
      setWorkouts((current) => editingId
        ? current.map((item) => item.id === savedWorkout.id ? savedWorkout : item)
        : [savedWorkout, ...current]);
      if (!wasEditing) {
        setWorkoutType('Running');
        setDuration(45);
        setDate(getTodayDate());
        setNotes('');
        setEffort('Moderate');
      }
      setEditingId(null);
      setLoadError('');
      try {
        await calendarRepository.syncWorkout(savedWorkout, { startTime, timeZone: getDeviceTimeZone() });
        setCalendarStatuses((current) => ({ ...current, [savedWorkout.id]: 'synced' }));
        setCalendarFeedback('Google Calendar event synced.');
      } catch (syncError) {
        try {
          const record = await calendarRepository.getWorkoutSyncRecord(savedWorkout.id);
          if (record) setCalendarStatuses((current) => ({ ...current, [savedWorkout.id]: record.status }));
        } catch { /* Keep the visible save result even if sync status cannot be read. */ }
        setCalendarFeedback(`Workout ${wasEditing ? 'updated' : 'saved'}, but Google Calendar sync failed: ${syncError instanceof Error ? syncError.message : 'Please retry from Calendar sync status.'}`);
      }
      setMessage(wasEditing ? 'Workout updated successfully!' : 'Workout saved successfully!');
      setError('');
      return true;
    } catch (saveError) {
      logFailure(editingId ? 'update' : 'save', saveError);
      setError(
        saveError instanceof Error
          ? saveError.message
          : 'Unable to save workout. Please try again.',
      );
      return false;
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  };

  const deleteWorkout = async (id: string): Promise<boolean> => {
    if (savingRef.current || deletingRef.current) return false;
    if (typeof id !== 'string' || !id.trim()) {
      setError('This workout has an invalid ID. Refresh the list and try again.');
      return false;
    }
    deletingRef.current = true;
    setDeletingId(id);
    clearFeedback();
    try {
      await workoutRepository.deleteWorkout(id);
      setWorkouts((current) => current.filter((item) => item.id !== id));
      if (editingId === id) resetForm();
      setLoadError('');
      setMessage('Workout deleted successfully.');
      setError('');
      try {
        await calendarRepository.removeWorkoutEvent(id);
        setCalendarFeedback('Google Calendar event deleted.');
      } catch (syncError) {
        setCalendarFeedback(`Workout deleted, but its Google Calendar event could not be deleted: ${syncError instanceof Error ? syncError.message : 'Please retry synchronization.'}`);
      }
      return true;
    } catch (deleteError) {
      logFailure('delete', deleteError);
      setError(
        deleteError instanceof Error
          ? deleteError.message
          : 'Unable to delete workout. Please try again.',
      );
      return false;
    } finally {
      deletingRef.current = false;
      setDeletingId(null);
    }
  };

  const retryCalendarSync = async (id: string): Promise<void> => {
    if (calendarStatuses[id] === 'pending') return;
    setCalendarStatuses((current) => ({ ...current, [id]: 'pending' }));
    setCalendarFeedback('');
    try {
      const result = await calendarRepository.retrySync('workout', id);
      const record = await calendarRepository.getWorkoutSyncRecord(id);
      setCalendarStatuses((current) => ({ ...current, [id]: record?.status ?? result.status ?? 'unknown' }));
      setCalendarFeedback(record?.status === 'synced' ? 'Workout event synced.' : 'No pending workout event needed retry.');
    } catch (cause) {
      try { const record = await calendarRepository.getWorkoutSyncRecord(id); if (record) setCalendarStatuses((current) => ({ ...current, [id]: record.status })); }
      catch { setCalendarStatuses((current) => ({ ...current, [id]: 'failed' })); }
      setCalendarFeedback(cause instanceof Error ? cause.message : 'Workout event sync could not be retried.');
    }
  };

  return {
    workoutTypes: WORKOUT_TYPES,
    effortLevels: EFFORT_LEVELS,

    workoutType,
    setWorkoutType: updateWorkoutType,

    duration,
    updateDuration,

    date,
    setDate: updateDate,
    startTime,
    setStartTime: (value: string) => { setStartTime(value); clearFeedback(); },

    notes,
    setNotes: updateNotes,

    effort,
    setEffort: updateEffort,

    calories,

    workouts,
    workoutImageUrls,
    isLoading,
    isSaving,
    deletingId,
    loadWorkouts,
    editingId,
    editWorkout,
    deleteWorkout,

    saveWorkout,
    resetForm,

    error,
    loadError,
    message,
    calendarFeedback,
    calendarStatuses,
    retryCalendarSync,

    clearMessage: (): void => setMessage(''),
  };
}
