import type { ImagePickerAsset } from 'expo-image-picker';
import { getSupabaseConfigurationError, getSupabaseStorageEndpoint, supabase } from './supabaseClient';

const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED = new Set(['image/jpeg', 'image/png', 'image/webp']);
const bucket = process.env.EXPO_PUBLIC_SUPABASE_EVIDENCE_BUCKET || 'evidence';

export async function uploadEvidenceImage(
  asset: ImagePickerAsset,
  challengeId: string,
  onProgress?: (value: number) => void,
  onAbortAvailable?: (abort: (() => void) | null) => void,
): Promise<{ path: string }> {
  const configError = getSupabaseConfigurationError();
  if (configError) throw new Error(configError);
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  const userId = sessionData.session?.user.id;
  if (sessionError || !userId) throw new Error('Sign in before uploading workout evidence.');
  const mime = asset.mimeType?.toLowerCase() ?? '';
  if (!ALLOWED.has(mime)) throw new Error('Choose a JPG, PNG, or WebP image.');
  const response = await fetch(asset.uri);
  if (!response.ok) throw new Error('The selected photo could not be read from this device.');
  const body = await response.arrayBuffer();
  if (body.byteLength === 0 || body.byteLength > MAX_BYTES) throw new Error('Choose an image larger than 0 and no more than 5MB.');
  onProgress?.(0);
  const extension = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  const safeChallenge = challengeId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const path = `${userId}/${safeChallenge}/${Date.now()}-${Math.random().toString(36).slice(2, 9)}.${extension}`;
  const endpoint = getSupabaseStorageEndpoint();
  if (!endpoint) throw new Error('Supabase is not configured. Set its URL and publishable key.');
  const escapedPath = path.split('/').map(encodeURIComponent).join('/');
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${endpoint.url}/storage/v1/object/${encodeURIComponent(bucket)}/${escapedPath}`);
    xhr.setRequestHeader('apikey', endpoint.publishableKey);
    xhr.setRequestHeader('Authorization', `Bearer ${sessionData.session!.access_token}`);
    xhr.setRequestHeader('Content-Type', mime);
    xhr.setRequestHeader('Cache-Control', '3600');
    xhr.setRequestHeader('x-upsert', 'false');
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) onProgress?.(Math.min(95, Math.round((event.loaded / event.total) * 95)));
    };
    onAbortAvailable?.(() => xhr.abort());
    xhr.onload = () => {
      onAbortAvailable?.(null);
      if (xhr.status >= 200 && xhr.status < 300) { onProgress?.(100); resolve(); return; }
      let message = '';
      try { const payload = JSON.parse(xhr.responseText) as { message?: string; error?: string }; message = payload.message ?? payload.error ?? ''; } catch { /* keep friendly fallback */ }
      console.warn('Supabase evidence upload returned status:', xhr.status, message);
      reject(new Error(message.toLowerCase().includes('bucket not found')
        ? `Evidence storage is not configured. Create the private “${bucket}” bucket in Supabase and apply its upload policies.`
        : 'The photo could not be uploaded. Check your connection and storage permissions, then retry.'));
    };
    xhr.onerror = () => { onAbortAvailable?.(null); reject(new Error('The photo could not be uploaded. Check your connection and try again.')); };
    xhr.onabort = () => { onAbortAvailable?.(null); reject(new Error('The photo upload was cancelled. You can retry when ready.')); };
    xhr.send(body);
  });
  return { path };
}

export async function createEvidencePreviewUrl(path: string): Promise<string | null> {
  const configError = getSupabaseConfigurationError();
  if (configError) return null;
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, 60 * 60 * 24 * 7);
  if (error) { console.warn('Evidence preview URL refresh failed:', error); return null; }
  return data.signedUrl;
}

export async function deleteEvidenceImage(path: string): Promise<void> {
  const configError = getSupabaseConfigurationError();
  if (configError) throw new Error(configError);
  const { error } = await supabase.storage.from(bucket).remove([path]);
  if (error) {
    console.warn('Supabase evidence delete failed:', error);
    throw new Error('The uploaded photo could not be deleted. Check your connection and storage permissions, then retry.');
  }
}
