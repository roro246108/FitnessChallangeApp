import * as Location from 'expo-location';
import type { MapCoordinate } from '../../../domain/map';
import { isValidMapCoordinate } from '../../../domain/map';

export type DeviceLocationErrorCode = 'services-disabled' | 'permission-denied' | 'timeout' | 'unavailable' | 'invalid-coordinate';

export class DeviceLocationError extends Error {
  constructor(readonly code: DeviceLocationErrorCode, message: string) {
    super(message);
    this.name = 'DeviceLocationError';
  }
}

const LOCATION_TIMEOUT_MS = 12_000;

export async function checkForegroundLocationPermission() {
  return Location.getForegroundPermissionsAsync();
}

export async function requestForegroundLocationPermission() {
  return Location.requestForegroundPermissionsAsync();
}

export async function requestBackgroundLocationPermission() {
  return Location.requestBackgroundPermissionsAsync();
}

export async function getCurrentDeviceCoordinate(options: {
  accuracy?: Location.LocationAccuracy;
  timeoutMs?: number;
  requireEnabledServices?: boolean;
} = {}): Promise<MapCoordinate> {
  if (options.requireEnabledServices && !(await Location.hasServicesEnabledAsync())) {
    throw new DeviceLocationError('services-disabled', 'Location services are turned off. Enable GPS and try again.');
  }
  const permission = await requestForegroundLocationPermission();
  if (!permission.granted) {
    throw new DeviceLocationError('permission-denied', permission.canAskAgain
      ? 'Location permission was denied. Allow location access and try again.'
      : 'Location permission is blocked. Allow location for this app in device Settings.');
  }
  if (!options.requireEnabledServices && !(await Location.hasServicesEnabledAsync())) {
    throw new DeviceLocationError('services-disabled', 'Location services are turned off. Enable GPS and try again.');
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const position = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: options.accuracy ?? Location.Accuracy.Balanced }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new DeviceLocationError('timeout', 'Location lookup timed out. Try again in an area with a clearer GPS signal.')), options.timeoutMs ?? LOCATION_TIMEOUT_MS);
      }),
    ]);
    const coordinate = { latitude: position.coords.latitude, longitude: position.coords.longitude };
    if (!isValidMapCoordinate(coordinate)) {
      throw new DeviceLocationError('invalid-coordinate', 'The device returned invalid coordinates. Refresh your location and try again.');
    }
    return coordinate;
  } catch (error) {
    if (error instanceof DeviceLocationError) throw error;
    throw new DeviceLocationError('unavailable', 'Your device could not determine your location. Check GPS and try again.');
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function watchForegroundLocation(
  onLocation: (coordinate: MapCoordinate) => void,
  onError: (error: DeviceLocationError) => void,
  options: { accuracy?: Location.LocationAccuracy; timeInterval?: number; distanceInterval?: number } = {},
): Promise<Location.LocationSubscription> {
  const permission = await checkForegroundLocationPermission();
  if (!permission.granted) throw new DeviceLocationError('permission-denied', 'Foreground location permission is required to track your location.');
  if (!(await Location.hasServicesEnabledAsync())) throw new DeviceLocationError('services-disabled', 'Location services are turned off. Enable GPS and try again.');
  try {
    return await Location.watchPositionAsync({
      accuracy: options.accuracy ?? Location.Accuracy.Balanced,
      timeInterval: options.timeInterval ?? 15_000,
      distanceInterval: options.distanceInterval ?? 25,
    }, (position) => {
      const coordinate = { latitude: position.coords.latitude, longitude: position.coords.longitude };
      if (!isValidMapCoordinate(coordinate)) {
        onError(new DeviceLocationError('invalid-coordinate', 'The device returned invalid coordinates.'));
        return;
      }
      onLocation(coordinate);
    }, (reason) => onError(new DeviceLocationError('unavailable', reason)));
  } catch {
    throw new DeviceLocationError('unavailable', 'Device location updates are unavailable. Try again.');
  }
}
