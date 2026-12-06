import { Platform } from 'react-native';
import * as ExpoLocation from 'expo-location';
import type { MapCoordinate } from '../components/ChallengeMap.types';

const LOCATION_TIMEOUT_MS = 12_000;

function withTimeout<T>(request: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Location lookup timed out. Try again in an area with a clearer GPS signal.')), LOCATION_TIMEOUT_MS);
    request.then((value) => { clearTimeout(timer); resolve(value); }, (error: unknown) => { clearTimeout(timer); reject(error); });
  });
}

function getBrowserLocation(): Promise<MapCoordinate> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return Promise.reject(new Error('Location is unavailable in this browser.'));
  }
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ latitude: coords.latitude, longitude: coords.longitude }),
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
  if (Platform.OS === 'web') return withTimeout(getBrowserLocation());

  const permission = await ExpoLocation.requestForegroundPermissionsAsync();
  if (!permission.granted) throw new Error('Location permission was denied. You can still view the challenge without your location.');
  if (!(await ExpoLocation.hasServicesEnabledAsync())) throw new Error('Location services are turned off. Enable GPS and try again.');
  const position = await withTimeout(ExpoLocation.getCurrentPositionAsync({ accuracy: ExpoLocation.Accuracy.Balanced }));
  const { latitude, longitude } = position.coords;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
    throw new Error('The device returned invalid coordinates. Try refreshing your location.');
  }
  return { latitude, longitude };
}
