
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  WORKOUT_TYPES,
  EFFORT_LEVELS,
  getTodayDate,
  estimateCalories,
} from '../models/WorkoutModel';
import type { Workout, WorkoutDraft } from '../models/WorkoutModel';
import { workoutRepository } from '../repositories/workoutRepository';

type WorkoutType = (typeof WORKOUT_TYPES)[number]['id'];
type EffortLevel = (typeof EFFORT_LEVELS)[number]['id'];

export default function useRecordWorkoutViewModel() {
  const [workoutType, setWorkoutType] =
    useState<WorkoutType>('Running');

  const [duration, setDuration] = useState<number>(45);
  const [date, setDate] = useState<string>(getTodayDate());
  const [notes, setNotes] = useState<string>('');
  const [effort, setEffort] =
    useState<EffortLevel>('Moderate');

  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState<string>('');
  const [loadError, setLoadError] = useState<string>('');
  const [message, setMessage] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const savingRef = useRef(false);

  const loadWorkouts = useCallback(async (): Promise<void> => {
    setIsLoading(true);
    try {
      const savedWorkouts = await workoutRepository.fetchWorkouts();
      setWorkouts(savedWorkouts);
      setLoadError('');
      setError('');
    } catch (loadError) {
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
    setNotes(workout.notes);
    setEffort(workout.effort);
    setEditingId(workout.id);
    setError('');
    setMessage('');
  };

  const saveWorkout = async (): Promise<boolean> => {
    if (savingRef.current || isLoading) return false;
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

      setWorkouts((current) => editingId
        ? current.map((item) => item.id === savedWorkout.id ? savedWorkout : item)
        : [savedWorkout, ...current]);
      setEditingId(null);
      setLoadError('');
      setMessage(editingId ? 'Workout updated successfully!' : 'Workout saved successfully!');
      setError('');
      return true;
    } catch (saveError) {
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
    try {
      await workoutRepository.deleteWorkout(id);
      setWorkouts((current) => current.filter((item) => item.id !== id));
      setLoadError('');
      setMessage('Workout deleted successfully.');
      setError('');
      return true;
    } catch (deleteError) {
      setError(
        deleteError instanceof Error
          ? deleteError.message
          : 'Unable to delete workout. Please try again.',
      );
      return false;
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

    notes,
    setNotes: updateNotes,

    effort,
    setEffort: updateEffort,

    calories,

    workouts,
    isLoading,
    isSaving,
    loadWorkouts,
    editingId,
    editWorkout,
    deleteWorkout,

    saveWorkout,
    resetForm,

    error,
    loadError,
    message,

    clearMessage: (): void => setMessage(''),
  };
}
