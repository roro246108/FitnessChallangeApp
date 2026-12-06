import type { ImagePickerAsset } from 'expo-image-picker';
import { getSupabaseConfigurationError, getSupabaseStorageEndpoint, supabase } from './supabaseClient';
import { validateEvidenceBytes } from '../../domain/phase2';
import { createEvidenceStoragePath, evidenceMimeTypeFromBytes, MAX_EVIDENCE_IMAGE_BYTES, validateEvidenceMedia } from '../../domain/evidenceMedia';

const bucket = process.env.EXPO_PUBLIC_SUPABASE_EVIDENCE_BUCKET?.trim();
function requireBucket(): string {
  if (!bucket) throw new Error('Evidence storage is not configured. Set EXPO_PUBLIC_SUPABASE_EVIDENCE_BUCKET to the existing private bucket name.');
  return bucket;
}

export async function uploadEvidenceImage(
  asset: ImagePickerAsset,
  challengeId: string,
  onProgress?: (value: number) => void,
  onAbortAvailable?: (abort: (() => void) | null) => void,
  retryPath?: string,
  onPathAvailable?: (path: string) => void,
): Promise<{ path: string; mimeType: string; sizeBytes: number; mediaType: 'image' }> {
  const configError = getSupabaseConfigurationError();
  if (configError) throw new Error(configError);
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  const userId = sessionData.session?.user.id;
  if (sessionError || !userId) throw new Error('Sign in before uploading workout evidence.');
  const mime = asset.mimeType?.toLowerCase() ?? '';
  const invalid = validateEvidenceMedia({ mimeType: mime });
  if (invalid) throw new Error(invalid);
  const bucketName = requireBucket();
  const response = await fetch(asset.uri);
  if (!response.ok) throw new Error('The selected photo could not be read from this device.');
  const body = await response.arrayBuffer();
  const actualMimeType = evidenceMimeTypeFromBytes(new Uint8Array(body));
  if (!actualMimeType || actualMimeType !== mime) throw new Error('The selected file contents do not match a supported JPG, PNG, or WebP image.');
  const sizeError = validateEvidenceBytes(body.byteLength, MAX_EVIDENCE_IMAGE_BYTES)
    ?? validateEvidenceMedia({ mimeType: actualMimeType, fileSize: body.byteLength });
  if (sizeError) throw new Error(sizeError);
  onProgress?.(0);
  const extension = actualMimeType === 'image/png' ? 'png' : actualMimeType === 'image/webp' ? 'webp' : 'jpg';
  const safeChallenge = challengeId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const path = retryPath ?? createEvidenceStoragePath(userId, challengeId, actualMimeType);
  const pathPattern = new RegExp('^' + userId + '/' + safeChallenge + '/[0-9]+-[a-z0-9]+\\.' + extension + '$');
  if (!pathPattern.test(path)) throw new Error('The evidence retry path is invalid. Choose the photo again.');
  onPathAvailable?.(path);
  const endpoint = getSupabaseStorageEndpoint();
  if (!endpoint) throw new Error('Supabase is not configured. Set its URL and publishable key.');
  const escapedPath = path.split('/').map(encodeURIComponent).join('/');
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${endpoint.url}/storage/v1/object/${encodeURIComponent(bucketName)}/${escapedPath}`);
    xhr.setRequestHeader('apikey', endpoint.publishableKey);
    xhr.setRequestHeader('Authorization', `Bearer ${sessionData.session!.access_token}`);
    xhr.setRequestHeader('Content-Type', mime);
    xhr.setRequestHeader('Cache-Control', '3600');
    xhr.setRequestHeader('x-upsert', retryPath ? 'true' : 'false');
    xhr.upload.onprogress = (event) => { if (event.lengthComputable && event.total > 0) onProgress?.(Math.min(95, Math.round((event.loaded / event.total) * 95))); };
    onAbortAvailable?.(() => xhr.abort());
    xhr.onload = () => {
      onAbortAvailable?.(null);
      if (xhr.status >= 200 && xhr.status < 300) { onProgress?.(100); resolve(); return; }
      let message = '';
      try { const payload = JSON.parse(xhr.responseText) as { message?: string; error?: string }; message = payload.message ?? payload.error ?? ''; } catch { /* friendly fallback below */ }
      console.warn('Supabase evidence upload returned status:', xhr.status, message);
      reject(new Error(message.toLowerCase().includes('bucket not found')
        ? `The configured evidence bucket "${bucketName}" was not found. Verify its name and storage policies in Supabase.`
        : 'The photo could not be uploaded. Check your connection and storage permissions, then retry.'));
    };
    xhr.onerror = () => { onAbortAvailable?.(null); reject(new Error('The photo could not be uploaded. Check your connection and try again.')); };
    xhr.onabort = () => { onAbortAvailable?.(null); reject(new Error('The photo upload was cancelled. You can retry when ready.')); };
    xhr.send(body);
  });
  return { path, mimeType: mime, sizeBytes: body.byteLength, mediaType: 'image' };
}

export const uploadEvidenceMedia = uploadEvidenceImage;

export async function createEvidencePreviewUrl(path: string): Promise<string | null> {
  const configError = getSupabaseConfigurationError();
  if (configError || !bucket) return null;
  const { data, error } = await supabase.storage.from(requireBucket()).createSignedUrl(path, 900);
  if (error) { console.warn('Evidence preview URL refresh failed:', error); return null; }
  return data.signedUrl;
}

export async function deleteEvidenceImage(path: string): Promise<void> {
  const configError = getSupabaseConfigurationError();
  if (configError) throw new Error(configError);
  const { error } = await supabase.storage.from(requireBucket()).remove([path]);
  if (error) {
    console.warn('Supabase evidence delete failed:', error);
    throw new Error('The uploaded evidence photo could not be deleted. Check your connection and storage permissions, then retry.');
  }
}
