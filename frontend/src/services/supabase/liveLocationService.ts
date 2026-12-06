import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';
import { supabase } from './supabaseClient';
import { isValidMapCoordinate, type MapCoordinate } from '../../domain/map';
import { isLiveLocationFresh } from '../../domain/liveLocation';

const TASK_NAME = 'MOVEWEEL_ACTIVE_CHALLENGE_LOCATION';
const ACTIVE_CHALLENGE_KEY = 'active-live-location-challenge';
const LOCATION_TTL_SECONDS = 90;

export interface SharedChallengeLocation extends MapCoordinate {
  challengeId: string;
  userId: string;
  accuracyMeters: number | null;
  updatedAt: string;
  expiresAt: string;
}

type LocationRow = {
  challenge_id: string; user_id: string; latitude: number; longitude: number;
  accuracy_meters: number | null; updated_at: string; expires_at: string;
};

async function persistLocation(challengeId: string, location: Location.LocationObject) {
  const point = { latitude: location.coords.latitude, longitude: location.coords.longitude };
  if (!isValidMapCoordinate(point)) return;
  const { data: session } = await supabase.auth.getSession();
  if (!session.session?.user.id) throw new Error('Sign in again to share your live location.');
  const now = new Date();
  const expiresAt = new Date(now.getTime() + LOCATION_TTL_SECONDS * 1000).toISOString();
  const { error } = await supabase.from('challenge_live_locations').upsert({
    challenge_id: challengeId, user_id: session.session.user.id,
    latitude: point.latitude, longitude: point.longitude,
    accuracy_meters: location.coords.accuracy ?? null,
    updated_at: now.toISOString(), expires_at: expiresAt,
  }, { onConflict: 'challenge_id,user_id' });
  if (error) throw error;
}

// Registered at module load so native background task callbacks are available
// after the JavaScript screen that started sharing has been unmounted.
if (!TaskManager.isTaskDefined(TASK_NAME)) {
  TaskManager.defineTask(TASK_NAME, async ({ data, error }) => {
    if (error) {
      console.warn('Background live location task failed:', error.message);
      try { await Location.stopLocationUpdatesAsync(TASK_NAME); } catch { /* task may already be stopped */ }
      await AsyncStorage.removeItem(ACTIVE_CHALLENGE_KEY);
      return;
    }
    const challengeId = await AsyncStorage.getItem(ACTIVE_CHALLENGE_KEY);
    const locations = (data as { locations?: Location.LocationObject[] } | undefined)?.locations ?? [];
    const latest = locations.at(-1);
    if (!challengeId || !latest) return;
    try { await persistLocation(challengeId, latest); }
    catch (cause) {
      console.warn('Background live location update could not be saved:', cause);
      if (typeof cause === 'object' && cause !== null && 'code' in cause && cause.code === '42501') {
        try { await Location.stopLocationUpdatesAsync(TASK_NAME); } catch { /* task may already be stopped */ }
        await AsyncStorage.removeItem(ACTIVE_CHALLENGE_KEY);
      }
    }
  });
}

supabase.auth.onAuthStateChange((event) => {
  if (event === 'SIGNED_OUT') {
    void Location.stopLocationUpdatesAsync(TASK_NAME).catch(() => undefined);
    void AsyncStorage.removeItem(ACTIVE_CHALLENGE_KEY);
  }
});

export async function listActiveChallengeLocations(challengeId: string): Promise<SharedChallengeLocation[]> {
  const { data, error } = await supabase.from('challenge_live_locations')
    .select('challenge_id,user_id,latitude,longitude,accuracy_meters,updated_at,expires_at')
    .eq('challenge_id', challengeId).gt('expires_at', new Date().toISOString());
  if (error) throw error;
  return ((data ?? []) as LocationRow[]).map((row) => ({
    challengeId: row.challenge_id, userId: row.user_id,
    latitude: row.latitude, longitude: row.longitude,
    accuracyMeters: row.accuracy_meters, updatedAt: row.updated_at, expiresAt: row.expires_at,
  })).filter((location) => isValidMapCoordinate(location) && isLiveLocationFresh(location));
}

export function subscribeToChallengeLocations(challengeId: string, onChange: () => void) {
  return supabase.channel(`challenge-live-location:${challengeId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'challenge_live_locations', filter: `challenge_id=eq.${challengeId}` }, onChange)
    .subscribe();
}

export async function startLiveLocationSharing(challengeId: string): Promise<void> {
  if (!challengeId.trim()) throw new Error('Open a challenge before starting location sharing.');
  if (Platform.OS === 'web') throw new Error('Background live location sharing requires an Android or iOS development build.');
  const foreground = await Location.requestForegroundPermissionsAsync();
  if (!foreground.granted) throw new Error(foreground.canAskAgain
    ? 'Allow location access while using the app before starting live sharing.'
    : 'Location access is blocked. Enable it in device Settings before starting live sharing.');
  const background = await Location.requestBackgroundPermissionsAsync();
  if (!background.granted) throw new Error(background.canAskAgain
    ? 'Allow background location access to keep sharing while the app is in the background.'
    : 'Background location access is blocked. Enable it in device Settings before starting live sharing.');
  if (!(await Location.hasServicesEnabledAsync())) throw new Error('Location services are turned off. Enable GPS and try again.');
  if (!await TaskManager.isAvailableAsync()) throw new Error('Background location is unavailable in this app build. Install a development build with background location enabled.');

  const { data: session } = await supabase.auth.getSession();
  if (!session.session?.user.id) throw new Error('Sign in before starting live location sharing.');
  await AsyncStorage.setItem(ACTIVE_CHALLENGE_KEY, challengeId);
  try {
    const current = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    await persistLocation(challengeId, current);
    if (!await Location.hasStartedLocationUpdatesAsync(TASK_NAME)) {
      await Location.startLocationUpdatesAsync(TASK_NAME, {
        accuracy: Location.Accuracy.Balanced,
        timeInterval: 20_000,
        distanceInterval: 25,
        pausesUpdatesAutomatically: false,
        showsBackgroundLocationIndicator: true,
        ...(Platform.OS === 'android' ? {
          foregroundService: {
            notificationTitle: 'Live challenge location is active',
            notificationBody: 'Your current location is shared with joined participants. Tap to stop sharing.',
            killServiceOnDestroy: true,
          },
        } : {}),
      });
    }
  } catch (error) {
    await AsyncStorage.removeItem(ACTIVE_CHALLENGE_KEY);
    const { data: currentUser } = await supabase.auth.getUser();
    if (currentUser.user?.id) {
      await supabase.from('challenge_live_locations').delete().eq('challenge_id', challengeId).eq('user_id', currentUser.user.id);
    }
    throw error instanceof Error ? error : new Error('Live location could not be started. Try again.');
  }
}

export async function stopLiveLocationSharing(challengeId: string): Promise<void> {
  try {
    if (await Location.hasStartedLocationUpdatesAsync(TASK_NAME)) await Location.stopLocationUpdatesAsync(TASK_NAME);
    await AsyncStorage.removeItem(ACTIVE_CHALLENGE_KEY);
    const { data: session } = await supabase.auth.getSession();
    if (session.session?.user.id) {
      const { error } = await supabase.from('challenge_live_locations').delete()
        .eq('challenge_id', challengeId).eq('user_id', session.session.user.id);
      if (error) throw error;
    }
  } catch (error) {
    throw error instanceof Error ? error : new Error('Live location sharing could not be stopped cleanly. Try again.');
  }
}

export async function isLiveLocationTaskRunning(): Promise<boolean> {
  try { return await Location.hasStartedLocationUpdatesAsync(TASK_NAME); }
  catch { return false; }
}

export async function getActiveLiveLocationChallenge(): Promise<string | null> {
  return AsyncStorage.getItem(ACTIVE_CHALLENGE_KEY);
}

export async function upsertForegroundLocation(challengeId: string, location: Location.LocationObject): Promise<void> {
  await persistLocation(challengeId, location);
}
