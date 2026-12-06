import { Platform } from 'react-native';
import * as Location from 'expo-location';

import type { GpsPoint } from '../../models/ActivityTrackingModel';

export type LocationAccess = 'granted' | 'denied' | 'services_off';

export interface LocationWatch {
  stop: () => void;
}

// GPS while MoveWell is open (Expo Go cannot track in the background).
export const locationService = {
  // Distance is tracked in the phone app only.
  isSupported: Platform.OS === 'ios' || Platform.OS === 'android',

  // Asks for location "While using the app" only.
  async requestAccess(): Promise<LocationAccess> {
    if (!(await Location.hasServicesEnabledAsync())) {
      return 'services_off';
    }

    const { granted } = await Location.requestForegroundPermissionsAsync();

    return granted ? 'granted' : 'denied';
  },

  async watch(
    onPoint: (point: GpsPoint) => void,
    onError: (reason: string) => void,
  ): Promise<LocationWatch> {
    const subscription = await Location.watchPositionAsync(
      {
        accuracy: Location.Accuracy.BestForNavigation,
        // A new point every 5 metres or 2 seconds, whichever comes later.
        distanceInterval: 5,
        timeInterval: 2000,
      },
      ({ coords, timestamp }) =>
        onPoint({
          latitude: coords.latitude,
          longitude: coords.longitude,
          accuracy: coords.accuracy,
          timestamp,
        }),
      onError,
    );

    return { stop: () => subscription.remove() };
  },
};
