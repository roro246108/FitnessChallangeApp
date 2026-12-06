import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import {
  addGpsPoint,
  createGpsSession,
  formatDistance,
  getMetersToSave,
  getSessionMeters,
  isSessionFull,
  pauseGpsSession,
  type GpsPoint,
  type GpsSession,
} from '../models/ActivityTrackingModel';
import {
  activityRepository,
  type SaveActivityResult,
} from '../repositories/activityRepository';
import { toCommunityError } from '../repositories/communityErrors';
import {
  locationService,
  type LocationWatch,
} from '../services/tracking/locationService';

export type TrackerStatus =
  | 'idle'
  | 'starting'
  | 'tracking'
  | 'paused'
  | 'saving';

export interface TrackerNotice {
  type: 'info' | 'success' | 'error';
  text: string;
}

const ACCESS_MESSAGES = {
  denied:
    'MoveWell needs location access "While using the app" to measure distance. You can allow it in your phone settings.',
  services_off: 'Turn on Location Services on your phone, then try again.',
} as const;

const SAVE_PROBLEMS: Record<Exclude<SaveActivityResult, 'saved'>, string> = {
  invalid_day:
    'Part of this session is too old to save. Only today and yesterday can be saved.',
  invalid_value: 'This distance cannot be saved.',
  daily_limit: 'You reached the 150 km limit for one day.',
};

// Tracks distance with GPS while MoveWell is open, then adds it to today's
// total. Expo Go cannot track in the background, so leaving the app pauses.
export default function useDistanceTrackerViewModel(
  onSaved: () => Promise<void> | void,
) {
  const [status, setStatusState] = useState<TrackerStatus>('idle');
  const [meters, setMeters] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [waitingForSignal, setWaitingForSignal] = useState(false);
  const [notice, setNotice] = useState<TrackerNotice | null>(null);

  const session = useRef<GpsSession>(createGpsSession());
  const watch = useRef<LocationWatch | null>(null);
  const statusRef = useRef<TrackerStatus>('idle');
  // Time already tracked before the current run, and when the run started.
  const elapsedBefore = useRef(0);
  const activeSince = useRef<number | null>(null);
  // Changes on every reset, so a late reply cannot bring old data back.
  const generation = useRef(0);
  const savedCallback = useRef(onSaved);

  useEffect(() => {
    savedCallback.current = onSaved;
  }, [onSaved]);

  const setStatus = (next: TrackerStatus): void => {
    statusRef.current = next;
    setStatusState(next);
  };

  const stopWatching = (): void => {
    watch.current?.stop();
    watch.current = null;

    if (activeSince.current !== null) {
      elapsedBefore.current += Date.now() - activeSince.current;
      activeSince.current = null;
    }

    setElapsedSeconds(Math.floor(elapsedBefore.current / 1000));
    session.current = pauseGpsSession(session.current);
    setWaitingForSignal(false);
  };

  // Clears the session without saving. Also used after logout.
  const reset = useCallback((): void => {
    generation.current += 1;
    watch.current?.stop();
    watch.current = null;
    session.current = createGpsSession();
    elapsedBefore.current = 0;
    activeSince.current = null;
    statusRef.current = 'idle';
    setStatusState('idle');
    setMeters(0);
    setElapsedSeconds(0);
    setWaitingForSignal(false);
    setNotice(null);
  }, []);

  const pauseWith = useCallback((next: TrackerNotice | null): void => {
    if (statusRef.current !== 'tracking') {
      return;
    }

    stopWatching();
    setStatus('paused');
    setNotice(next);
  }, []);

  const handlePoint = useCallback(
    (point: GpsPoint): void => {
      if (statusRef.current !== 'tracking') {
        return;
      }

      session.current = addGpsPoint(session.current, point);
      setMeters(getSessionMeters(session.current));
      setWaitingForSignal(session.current.anchor === null);

      if (isSessionFull(session.current)) {
        pauseWith({
          type: 'info',
          text: 'You reached 50 km, the most for one session. Tap Stop & save.',
        });
      }
    },
    [pauseWith],
  );

  // Starts a new session or continues a paused one.
  const run = async (): Promise<void> => {
    if (statusRef.current !== 'idle' && statusRef.current !== 'paused') {
      return;
    }

    if (!locationService.isSupported) {
      setNotice({
        type: 'info',
        text: 'Track distance from the MoveWell phone app.',
      });
      return;
    }

    const previous = statusRef.current;
    const current = generation.current;
    setStatus('starting');
    setNotice(null);

    try {
      const access = await locationService.requestAccess();

      if (current !== generation.current) return;

      if (access !== 'granted') {
        setStatus(previous);
        setNotice({ type: 'error', text: ACCESS_MESSAGES[access] });
        return;
      }

      const started = await locationService.watch(handlePoint, (reason) =>
        pauseWith({ type: 'error', text: `Location stopped: ${reason}` }),
      );

      if (current !== generation.current) {
        started.stop();
        return;
      }

      watch.current = started;
      activeSince.current = Date.now();
      setWaitingForSignal(true);
      setStatus('tracking');
    } catch (error) {
      if (current === generation.current) {
        setStatus(previous);
        setNotice({
          type: 'error',
          text: `Could not start location: ${
            error instanceof Error ? error.message : 'please try again.'
          }`,
        });
      }
    }
  };

  const pause = (): void => pauseWith(null);

  // Saves the session day by day. Days that were saved are removed, so
  // "Try again" can never add the same distance twice.
  const stopAndSave = async (): Promise<void> => {
    const from = statusRef.current;

    if (from !== 'tracking' && from !== 'paused') {
      return;
    }

    stopWatching();
    const days = getMetersToSave(session.current);

    if (days.length === 0) {
      reset();
      setNotice({ type: 'info', text: 'No distance was recorded.' });
      return;
    }

    const current = generation.current;
    setStatus('saving');
    setNotice(null);
    let savedMeters = 0;
    let problem: string | null = null;

    for (const { day, meters: dayMeters } of days) {
      try {
        const result = await activityRepository.addGpsDistance(day, dayMeters);

        if (current !== generation.current) return;

        if (result === 'saved') {
          savedMeters += dayMeters;
          const rest = { ...session.current.metersByDay };
          delete rest[day];
          session.current = { ...session.current, metersByDay: rest };
        } else {
          problem = SAVE_PROBLEMS[result];
        }
      } catch (error) {
        if (current !== generation.current) return;
        problem = toCommunityError(error).message;
      }
    }

    if (savedMeters > 0) {
      void savedCallback.current();
    }

    if (problem) {
      setMeters(getSessionMeters(session.current));
      setStatus('paused');
      setNotice({
        type: 'error',
        text:
          savedMeters > 0
            ? `${formatDistance(savedMeters)} saved. ${problem}`
            : problem,
      });
      return;
    }

    reset();
    setNotice({
      type: 'success',
      text: `${formatDistance(savedMeters)} saved to your Distance challenges.`,
    });
  };

  // Updates the clock once a second while tracking.
  useEffect(() => {
    if (status !== 'tracking') {
      return;
    }

    const timer = setInterval(() => {
      if (activeSince.current !== null) {
        setElapsedSeconds(
          Math.floor(
            (elapsedBefore.current + Date.now() - activeSince.current) / 1000,
          ),
        );
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [status]);

  // Expo Go stops GPS in the background, so leaving MoveWell pauses tracking.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background') {
        pauseWith({
          type: 'info',
          text: 'Paused: keep MoveWell open while tracking. Tap Resume to continue.',
        });
      }
    });

    return () => subscription.remove();
  }, [pauseWith]);

  useEffect(
    () => () => {
      watch.current?.stop();
      watch.current = null;
    },
    [],
  );

  return {
    isSupported: locationService.isSupported,
    status,
    meters,
    elapsedSeconds,
    waitingForSignal,
    notice,
    start: run,
    resume: run,
    pause,
    stopAndSave,
    discard: reset,
    reset,
  };
}

export type DistanceTracker = ReturnType<typeof useDistanceTrackerViewModel>;
