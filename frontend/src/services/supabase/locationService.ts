import * as Location from 'expo-location';
import { DeviceLocationError, getCurrentDeviceCoordinate } from '../../integrations/device/location/locationService';

// A place picked with the phone's GPS, ready to save on a challenge.
export interface ChallengeLocation {
  latitude: number;
  longitude: number;
  locationName: string;
}

// Either the location, or a message the screen can show.
export type LocationResult =
  | { ok: true; location: ChallengeLocation }
  | { ok: false; message: string };

// "30.04442, 31.23571": used when the phone cannot turn the point into a place name.
export function formatCoordinates(latitude: number, longitude: number): string {
  return `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
}

// Turns coordinates into a short name such as "Zamalek, Cairo, Egypt".
async function describePlace(latitude: number, longitude: number): Promise<string> {
  try {
    const [place] = await Location.reverseGeocodeAsync({ latitude, longitude });
    if (place) {
      const parts = [place.district ?? place.street, place.city ?? place.subregion, place.country]
        .filter((part): part is string => Boolean(part));
      if (parts.length) return parts.join(', ');
    }
  } catch {
    // Reverse geocoding is not available everywhere (for example on web). Fall back to numbers.
  }
  return formatCoordinates(latitude, longitude);
}

// Asks for permission, then reads the current position once.
export async function getCurrentChallengeLocation(): Promise<LocationResult> {
  try {
    const { latitude, longitude } = await getCurrentDeviceCoordinate({ requireEnabledServices: true });
    return { ok: true, location: { latitude, longitude, locationName: await describePlace(latitude, longitude) } };
  } catch (error) {
    if (error instanceof DeviceLocationError) return { ok: false, message: error.message };
    console.warn('Challenge location lookup failed:', error);
    return { ok: false, message: 'Could not get your location. Check that location is on and try again.' };
  }
}
