import { Platform } from 'react-native';
import type { MapCoordinate } from '../domain/map';
import { isValidMapCoordinate } from '../domain/map';
import { getCurrentDeviceCoordinate } from '../integrations/device/location/locationService';

const LOCATION_TIMEOUT_MS = 12_000;

function getBrowserLocation(): Promise<MapCoordinate> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return Promise.reject(new Error('Location is unavailable in this browser.'));
  }
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const { latitude, longitude } = coords;
        if (!isValidMapCoordinate({ latitude, longitude })) {
          reject(new Error('The browser returned invalid coordinates. Refresh your location and try again.'));
          return;
        }
        resolve({ latitude, longitude });
      },
      (error) => {
        if (error.code === error.PERMISSION_DENIED) reject(new Error('Location permission was denied. Allow location in your browser settings to show your position.'));
        else if (error.code === error.TIMEOUT) reject(new Error('Location lookup timed out. Try again.'));
        else reject(new Error('Your browser could not determine your location. Check device location services and try again.'));
      },
      { enableHighAccuracy: false, maximumAge: 0, timeout: LOCATION_TIMEOUT_MS },
    );
  });
}

export async function getCurrentLocation(): Promise<MapCoordinate> {
  if (Platform.OS === 'web') {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Location lookup timed out. Try again.')), LOCATION_TIMEOUT_MS);
      getBrowserLocation().then(resolve, reject).finally(() => clearTimeout(timer));
    });
  }
  return getCurrentDeviceCoordinate({ timeoutMs: LOCATION_TIMEOUT_MS });
}
