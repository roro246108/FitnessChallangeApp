import * as ImagePicker from 'expo-image-picker';

import type { PickedPhoto } from '../../models/ProfileModel';

export type PickPhotoResult =
  | { status: 'picked'; photo: PickedPhoto }
  | { status: 'cancelled' }
  | { status: 'denied' }
  | { status: 'failed' };

// "data:image/png;base64,AAAA" -> its type and Base64 part.
function readDataUri(uri: string): { mimeType: string; base64: string } | null {
  const match = /^data:([^;,]+);base64,(.*)$/.exec(uri);

  return match ? { mimeType: match[1], base64: match[2] } : null;
}

// Opens the phone's gallery (or a file chooser on the web) for one photo,
// cropped to a square and compressed.
export const photoPickerService = {
  async pickFromGallery(): Promise<PickPhotoResult> {
    try {
      const access = await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!access.granted) {
        return { status: 'denied' };
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.6,
        base64: true,
      });

      if (result.canceled || result.assets.length === 0) {
        return { status: 'cancelled' };
      }

      const asset = result.assets[0];
      const fromUri = readDataUri(asset.uri);
      const base64 = asset.base64 ?? fromUri?.base64;

      if (!base64) {
        return { status: 'failed' };
      }

      return {
        status: 'picked',
        photo: {
          previewUri: asset.uri,
          base64,
          // Photos edited on the phone are saved as JPEG.
          mimeType: asset.mimeType ?? fromUri?.mimeType ?? 'image/jpeg',
        },
      };
    } catch {
      return { status: 'failed' };
    }
  },
};
