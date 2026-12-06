import { Platform } from 'react-native';
import { Pedometer } from 'expo-sensors';

import type { StepDay } from '../../models/ActivityTrackingModel';

export type StepAccess = 'granted' | 'denied' | 'unavailable';

// The iPhone's own step counter (Motion & Fitness). Expo Go on Android cannot
// read steps, and browsers have no step counter.
export const stepService = {
  isSupported: Platform.OS === 'ios',

  async requestAccess(): Promise<StepAccess> {
    if (Platform.OS !== 'ios' || !(await Pedometer.isAvailableAsync())) {
      return 'unavailable';
    }

    const current = await Pedometer.getPermissionsAsync();

    if (current.granted) {
      return 'granted';
    }

    if (!current.canAskAgain) {
      return 'denied';
    }

    const { granted } = await Pedometer.requestPermissionsAsync();

    return granted ? 'granted' : 'denied';
  },

  // The phone's step total for each day. A day the phone cannot read is
  // left out (not saved as 0), so a saved total is never replaced by mistake.
  async readDays(days: StepDay[]): Promise<{ day: string; steps: number }[]> {
    const results: { day: string; steps: number }[] = [];

    for (const { day, start, end } of days) {
      try {
        const { steps } = await Pedometer.getStepCountAsync(start, end);
        results.push({ day, steps: Math.max(0, Math.round(steps)) });
      } catch {
        // Skipped; it is tried again at the next sync.
      }
    }

    return results;
  },
};
