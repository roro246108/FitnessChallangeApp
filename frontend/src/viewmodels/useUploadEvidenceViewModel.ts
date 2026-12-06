import { useCallback, useEffect, useRef, useState } from 'react';
import * as ImagePicker from 'expo-image-picker';
import * as Haptics from 'expo-haptics';
import { Alert, Linking } from 'react-native';
import { captureImage, pickImage, type MediaResult } from '../integrations/device/media/mediaService';
import type { UserEvidenceStatus } from '../models/evidence';
import { deleteEvidenceImage, uploadEvidenceImage } from '../services/supabase/storageService';
import { evidenceRepository, type EvidenceVisibility } from '../repositories/evidenceRepository';
import { challengeRepository } from '../repositories/challengeRepository';
import { validateEvidenceSelection, isEvidenceEligible } from '../domain/phase2';
import { EvidenceCleanupPendingError, saveEvidenceWithCleanup } from '../domain/evidenceWorkflow';

export const MAX_PHOTOS = 3;
export const MAX_MB = 5;
export const haptic = (type: 'light' | 'success' = 'light') => {
  try { if (type === 'success') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); else void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); }
  catch (error) { if (__DEV__) console.warn('Haptic feedback unavailable:', error); }
};

export function useUploadEvidenceViewModel() {
  const [images, setImages] = useState<ImagePicker.ImagePickerAsset[]>([]);
  const [selected, setSelected] = useState(0);
  const [note, setNote] = useState('');
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [status, setStatus] = useState<Exclude<UserEvidenceStatus, 'pending'> | null>(null);
  const [submittedAt, setSubmittedAt] = useState<string | null>(null);
  const [submitCount, setSubmitCount] = useState(0);
  const [cleanupPending, setCleanupPending] = useState<string[]>([]);
  const pendingPaths = useRef(new WeakMap<ImagePicker.ImagePickerAsset, string>());
  const lock = useRef(false);
  const abortUploadRef = useRef<(() => void) | null>(null);
  const stepIndex = status ? 2 : images.length > 0 ? 1 : 0;

  const addAsset = (asset: ImagePicker.ImagePickerAsset) => {
    if (images.length >= MAX_PHOTOS) { setError(`You can add up to ${MAX_PHOTOS} evidence items.`); return; }
    const invalid = validateEvidenceSelection({ mimeType: asset.mimeType, fileSize: asset.fileSize, selectedCount: images.length, maxPhotos: MAX_PHOTOS, maxBytes: MAX_MB * 1024 * 1024 });
    if (invalid) { setError(invalid); return; }
    setError(''); setImages((current) => [...current, asset]); setSelected(images.length);
  };
  const handleDeniedPermission = (resource: 'camera' | 'photo library', canAskAgain: boolean) => {
    const capitalizedResource = resource === 'camera' ? 'Camera' : 'Photo library';
    if (canAskAgain) {
      setError(`${capitalizedResource} permission was denied. Allow access to ${resource === 'camera' ? 'take a photo' : 'choose a workout photo'}, or choose another source.`);
      return;
    }

    const message = `${capitalizedResource} access is turned off. Enable it in device settings${resource === 'camera' ? ', or choose a photo from your gallery' : ''}.`;
    setError(message);
    Alert.alert(`${capitalizedResource} access is off`, message, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Open Settings', onPress: () => { void Linking.openSettings().catch(() => setError(message)); } },
    ]);
  };
  const consumeMediaResult = (result: MediaResult, resource: 'camera' | 'photo library') => {
    if (result.kind === 'success') { addAsset(result.asset); return; }
    if (result.kind === 'permission-denied') { handleDeniedPermission(resource, result.canAskAgain); return; }
    if (result.kind === 'failure') setError(result.message);
    if (result.kind === 'unavailable') setError(result.reason);
  };
  const takePhoto = async () => {
    setError('');
    consumeMediaResult(await captureImage(), 'camera');
  };
  const pickPhoto = async () => {
    setError('');
    consumeMediaResult(await pickImage(), 'photo library');
  };
  const removeImage = (index: number) => {
    haptic();
    const asset = images[index];
    const path = asset ? pendingPaths.current.get(asset) : undefined;
    if (path) { setCleanupPending((paths) => paths.includes(path) ? paths : [...paths, path]); pendingPaths.current.delete(asset); }
    setImages((current) => current.filter((_, i) => i !== index));
    setSelected((current) => Math.max(0, current > index ? current - 1 : Math.min(current, images.length - 2)));
    setError('');
  };
  const selectImage = (index: number) => { if (index < 0 || index >= images.length) return; haptic(); setSelected(index); };
  const upload = useCallback(async (challengeId: string, visibility: EvidenceVisibility) => {
    if (lock.current) return false;
    const requiredChallengeId = challengeId.trim();
    if (!requiredChallengeId) { setError('A challenge is required to submit evidence.'); return false; }
    if (images.length === 0) { setError('Add at least one photo before uploading.'); return false; }
    lock.current = true; setUploading(true); setProgress(0); setError('');
    let completedUploads = 0;
    try {
      const participation = await challengeRepository.getParticipation(requiredChallengeId);
      if (!participation || !isEvidenceEligible(participation.status)) throw new Error('Join an active challenge before uploading evidence.');
      for (let index = 0; index < images.length; index += 1) {
        const asset = images[index];
        const retryPath = pendingPaths.current.get(asset);
        const result = await uploadEvidenceImage(asset, requiredChallengeId, (value) => setProgress(((index + value / 100) / images.length) * 100), (abort) => { abortUploadRef.current = abort; }, retryPath, (path) => pendingPaths.current.set(asset, path));
        pendingPaths.current.set(asset, result.path);
        try {
          const saved = await saveEvidenceWithCleanup(result.path, () => evidenceRepository.add({ challengeId: requiredChallengeId, storagePath: result.path, note, visibility }), deleteEvidenceImage);
          if (saved.status !== 'verified') {
            pendingPaths.current.delete(asset);
            throw new Error('This photo is already attached to a record from the previous review workflow. That record was preserved; choose another photo to submit.');
          }
        }
        catch (metadataError) {
          if (metadataError instanceof EvidenceCleanupPendingError) setCleanupPending((paths) => paths.includes(result.path) ? paths : [...paths, result.path]);
          throw metadataError;
        }
        pendingPaths.current.delete(asset);
        setCleanupPending((paths) => paths.filter((path) => path !== result.path));
        completedUploads += 1;
      }
      setImages([]); setSelected(0);
      setSubmitCount((count) => count + 1);
      setSubmittedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
      setStatus('verified'); haptic('success'); return true;
    } catch (e) {
      console.warn('Evidence upload failed:', e);
      if (completedUploads > 0) setImages((current) => current.slice(completedUploads));
      const detail = e instanceof Error ? e.message : 'Evidence upload failed. Check your connection and try again.';
      setError(completedUploads > 0 ? `${completedUploads} media item${completedUploads === 1 ? '' : 's'} saved. ${detail} Retry to upload the remaining items.` : detail);
      return false;
    } finally { abortUploadRef.current = null; setUploading(false); lock.current = false; }
  }, [images, note]);
  const cancelUpload = () => { abortUploadRef.current?.(); };
  const retryCleanup = useCallback(async (path: string) => {
    try { await deleteEvidenceImage(path); setCleanupPending((paths) => paths.filter((item) => item !== path)); }
    catch (e) { console.warn('Evidence object cleanup retry failed:', e); setError('An uploaded photo still needs cleanup. Check your connection and retry cleanup.'); }
  }, []);
  const retry = () => { haptic(); setStatus(null); setProgress(0); setError(''); };
  useEffect(() => () => { lock.current = false; }, []);
  return { images: images.map((asset) => asset.uri), selected, note, setNote, uploading, progress, error, status, submittedAt, submitCount, stepIndex, cleanupPending, retryCleanup, takePhoto, pickPhoto, removeImage, selectImage, upload, cancelUpload, retry };
}
