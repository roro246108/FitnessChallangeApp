import { useCallback, useEffect, useRef, useState } from 'react';
import * as ImagePicker from 'expo-image-picker';
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';
import { EvidenceStatus } from '../models/evidence';
import { deleteEvidenceImage, uploadEvidenceImage } from '../services/supabase/storageService';
import { evidenceRepository, type EvidenceVisibility } from '../repositories/evidenceRepository';
import { challengeRepository } from '../repositories/challengeRepository';

export const MAX_PHOTOS = 3;
export const MAX_MB = 5;
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
export const haptic = (type: 'light' | 'success' = 'light') => {
  try { if (type === 'success') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); else void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); }
  catch (error) { if (__DEV__) console.warn('Haptic feedback unavailable:', error); }
};

export function useUploadEvidenceViewModel(initialStatus: EvidenceStatus | null = null) {
  const [images, setImages] = useState<ImagePicker.ImagePickerAsset[]>([]);
  const [selected, setSelected] = useState(0);
  const [note, setNote] = useState('');
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [status, setStatus] = useState<EvidenceStatus | null>(initialStatus);
  const [submittedAt, setSubmittedAt] = useState<string | null>(null);
  const [submitCount, setSubmitCount] = useState(0);
  const lock = useRef(false);
  const abortUploadRef = useRef<(() => void) | null>(null);
  const stepIndex = status ? 2 : images.length > 0 ? 1 : 0;

  const addAsset = (asset: ImagePicker.ImagePickerAsset) => {
    const type = asset.mimeType?.toLowerCase();
    if (!type || !ALLOWED_TYPES.has(type)) { setError('Choose a JPG, PNG, or WebP image.'); return; }
    if (asset.fileSize !== undefined && asset.fileSize > MAX_MB * 1024 * 1024) { setError(`Choose an image under ${MAX_MB}MB.`); return; }
    if (images.length >= MAX_PHOTOS) { setError(`You can add up to ${MAX_PHOTOS} photos.`); return; }
    setError(''); setImages((current) => [...current, asset]); setSelected(images.length);
  };
  const takePhoto = async () => {
    try {
      if (Platform.OS !== 'web') {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) { setError('Camera access is needed to take a workout photo. You can allow it in device settings.'); return; }
      }
      const result = await ImagePicker.launchCameraAsync({ quality: 0.8, mediaTypes: ['images'] });
      if (!result.canceled && result.assets[0]) addAsset(result.assets[0]);
    } catch (e) { console.warn('Camera capture failed:', e); setError('The camera could not open. Try choosing a photo from your gallery.'); }
  };
  const pickPhoto = async () => {
    try {
      if (Platform.OS !== 'web') {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) { setError('Photo library access is needed to choose workout evidence.'); return; }
      }
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
      if (!result.canceled && result.assets[0]) addAsset(result.assets[0]);
    } catch (e) { console.warn('Photo selection failed:', e); setError('The photo library could not be opened. Please try again.'); }
  };
  const removeImage = (index: number) => { haptic(); setImages((current) => current.filter((_, i) => i !== index)); setSelected((current) => Math.max(0, current > index ? current - 1 : Math.min(current, images.length - 2))); setError(''); };
  const selectImage = (index: number) => { if (index < 0 || index >= images.length) return; haptic(); setSelected(index); };
  const upload = useCallback(async (challengeId: string, visibility: EvidenceVisibility) => {
    if (lock.current) return false;
    if (!challengeId.trim()) { setError('A challenge is required to submit evidence.'); return false; }
    if (images.length === 0) { setError('Add at least one photo before uploading.'); return false; }
    lock.current = true; setUploading(true); setProgress(0); setError('');
    let completedUploads = 0;
    try {
      const participation = await challengeRepository.getParticipation(challengeId);
      if (!participation || participation.status !== 'active') throw new Error('Join an active challenge before uploading evidence.');
      for (let index = 0; index < images.length; index += 1) {
        const asset = images[index];
        const result = await uploadEvidenceImage(asset, challengeId, (value) => setProgress(((index + value / 100) / images.length) * 100), (abort) => { abortUploadRef.current = abort; });
        try { await evidenceRepository.add({ challengeId, storagePath: result.path, note, visibility }); }
        catch (metadataError) {
          try { await deleteEvidenceImage(result.path); }
          catch (cleanupError) { console.warn('Evidence cleanup after metadata failure failed:', cleanupError); }
          throw metadataError;
        }
        completedUploads += 1;
      }
      setImages([]); setSelected(0);
      setSubmitCount((count) => count + 1);
      setSubmittedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
      setStatus('pending'); haptic('success'); return true;
    } catch (e) {
      console.warn('Evidence upload failed:', e);
      if (completedUploads > 0) setImages((current) => current.slice(completedUploads));
      const detail = e instanceof Error ? e.message : 'Evidence upload failed. Check your connection and try again.';
      setError(completedUploads > 0 ? `${completedUploads} photo${completedUploads === 1 ? '' : 's'} saved. ${detail} Retry to upload the remaining photos.` : detail);
      return false;
    } finally { abortUploadRef.current = null; setUploading(false); lock.current = false; }
  }, [images, note]);
  const cancelUpload = () => { abortUploadRef.current?.(); };
  const retry = () => { haptic(); setStatus(null); setProgress(0); setError(''); };
  useEffect(() => () => { lock.current = false; }, []);
  return { images: images.map((asset) => asset.uri), selected, note, setNote, uploading, progress, error, status, submittedAt, submitCount, stepIndex, takePhoto, pickPhoto, removeImage, selectImage, upload, cancelUpload, retry };
}
