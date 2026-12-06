import { useCallback, useEffect, useState } from 'react';
import { evidenceRepository, type EvidenceRecord, type EvidenceVisibility } from '../repositories/evidenceRepository';
import { deleteEvidenceImage } from '../services/supabase/storageService';
import { deleteEvidenceObjectThenMetadata } from '../domain/evidenceWorkflow';

export type { EvidenceRecord, EvidenceVisibility };
export default function useEvidenceHistory() {
  const [records, setRecords] = useState<EvidenceRecord[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const saved = await evidenceRepository.getAll();
      setRecords(saved); setError('');
    }
    catch (e) { console.warn('Evidence history load failed:', e); setError('Evidence history could not be loaded.'); }
    finally { setLoaded(true); setLoading(false); }
  }, []);
  const refreshPreview = useCallback(async (id: string): Promise<string | null> => {
    const record = records.find((item) => item.id === id);
    if (!record?.storagePath) return null;
    const uri = await evidenceRepository.refreshOwnerImageUrl(id);
    setRecords((current) => current.map((row) => row.id === id ? { ...row, uri } : row));
    return uri;
  }, [records]);
  useEffect(() => { void Promise.resolve().then(reload); }, [reload]);
  const add = useCallback(async (input: { challengeId: string; storagePath: string; note: string; visibility: EvidenceVisibility }) => {
    try { await evidenceRepository.add(input); await reload(); return true; }
    catch (e) { console.warn('Evidence history save failed:', e); setError('Your photo uploaded, but its evidence record could not be saved. Please retry after checking storage.'); return false; }
  }, [reload]);
  const remove = useCallback(async (id: string) => {
    try {
      const record = records.find((item) => item.id === id);
      if (!record) { setError('Evidence record not found.'); return; }
      await deleteEvidenceObjectThenMetadata(
        record.storagePath,
        (path) => deleteEvidenceImage(path),
        async () => { await evidenceRepository.remove(id); },
      );
      setRecords((current) => current.filter((item) => item.id !== id)); setError('');
    }
    catch (e) {
      console.warn('Evidence history delete failed:', e);
      setError('The evidence record could not be removed completely. Refresh your history and retry.');
    }
  }, [records]);
  const toggleVisibility = useCallback(async (id: string) => {
    const record = records.find((row) => row.id === id);
    if (!record) { setError('Evidence record not found.'); return; }
    const visibility = record.visibility === 'community' ? 'private' : 'community';
    try { await evidenceRepository.setVisibility(id, visibility); setRecords((current) => current.map((row) => row.id === id ? { ...row, visibility } : row)); }
    catch (e) { console.warn('Evidence visibility update failed:', e); setError('Visibility could not be updated.'); }
  }, [records]);
  return { records, loaded, loading, error, reload, refreshPreview, add, remove, toggleVisibility };
}
