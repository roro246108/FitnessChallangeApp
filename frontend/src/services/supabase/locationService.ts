import * as Location from 'expo-location';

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
    const servicesOn = await Location.hasServicesEnabledAsync();
    if (!servicesOn) {
      return { ok: false, message: 'Location is turned off on this device. Turn it on in Settings and try again.' };
    }
    const permission = await Location.requestForegroundPermissionsAsync();
    if (permission.status !== 'granted') {
      return {
        ok: false,
        message: permission.canAskAgain
          ? 'Location permission was denied. Tap "Use my location" again to allow it.'
          : 'Location permission is blocked. Allow location for this app in your phone Settings.',
      };
    }
    const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    const { latitude, longitude } = position.coords;
    return { ok: true, location: { latitude, longitude, locationName: await describePlace(latitude, longitude) } };
  } catch {
    return { ok: false, message: 'Could not get your location. Check that location is on and try again.' };
  }
}