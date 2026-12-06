import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

export type MediaResult =
  | { kind: 'success'; asset: ImagePicker.ImagePickerAsset }
  | { kind: 'cancelled' }
  | { kind: 'permission-denied'; canAskAgain: boolean; source: 'camera' | 'library' }
  | { kind: 'unavailable'; reason: string }
  | { kind: 'failure'; message: string };

function failureMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Media could not be opened. Try again.';
}

async function permission(source: 'camera' | 'library'): Promise<MediaResult | null> {
  if (Platform.OS === 'web') return null;
  try {
    const result = source === 'camera'
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    return result.granted ? null : { kind: 'permission-denied', canAskAgain: result.canAskAgain, source };
  } catch (error) {
    return { kind: 'failure', message: failureMessage(error) };
  }
}

export async function captureImage(): Promise<MediaResult> {
  const denied = await permission('camera');
  if (denied) return denied;
  try {
    const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.8 });
    if (result.canceled || !result.assets[0]) return { kind: 'cancelled' };
    return { kind: 'success', asset: result.assets[0] };
  } catch (error) {
    return { kind: 'failure', message: failureMessage(error) };
  }
}

export async function pickImage(): Promise<MediaResult> {
  const denied = await permission('library');
  if (denied) return denied;
  try {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
    if (result.canceled || !result.assets[0]) return { kind: 'cancelled' };
    return { kind: 'success', asset: result.assets[0] };
  } catch (error) {
    return { kind: 'failure', message: failureMessage(error) };
  }
}

