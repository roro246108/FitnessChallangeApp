import { useCallback, useEffect, useState } from 'react';
import { evidenceRepository, type EvidenceRecord, type EvidenceVisibility } from '../repositories/evidenceRepository';
import { createEvidencePreviewUrl, deleteEvidenceImage } from '../services/supabase/storageService';

export type { EvidenceRecord, EvidenceVisibility };
export default function useEvidenceHistory() {
  const [records, setRecords] = useState<EvidenceRecord[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const reload = useCallback(async () => {
    try {
      const saved = await evidenceRepository.getAll();
      const refreshed = await Promise.all(saved.map(async (record) => {
        if (!record.storagePath) return record;
        const uri = await createEvidencePreviewUrl(record.storagePath);
        return uri ? { ...record, uri } : record;
      }));
      setRecords(refreshed); setError('');
    }
    catch (e) { console.warn('Evidence history load failed:', e); setError('Evidence history could not be loaded.'); }
    finally { setLoaded(true); }
  }, []);
  useEffect(() => { void Promise.resolve().then(reload); }, [reload]);
  const add = useCallback(async (input: { challengeId: string; storagePath: string; note: string; visibility: EvidenceVisibility }) => {
    try { await evidenceRepository.add(input); await reload(); return true; }
    catch (e) { console.warn('Evidence history save failed:', e); setError('Your photo uploaded, but its evidence record could not be saved. Please retry after checking storage.'); return false; }
  }, [reload]);
  const remove = useCallback(async (id: string) => {
    try {
      const record = records.find((item) => item.id === id);
      if (!record) { setError('Evidence record not found.'); return; }
      if (record.storagePath) await deleteEvidenceImage(record.storagePath);
      await evidenceRepository.remove(id);
      setRecords((current) => current.filter((item) => item.id !== id));
    }
    catch (e) { console.warn('Evidence history delete failed:', e); setError('Evidence could not be removed from your history.'); }
  }, [records]);
  const toggleVisibility = useCallback(async (id: string) => {
    const record = records.find((row) => row.id === id);
    if (!record) { setError('Evidence record not found.'); return; }
    const visibility = record.visibility === 'community' ? 'private' : 'community';
    try { await evidenceRepository.setVisibility(id, visibility); setRecords((current) => current.map((row) => row.id === id ? { ...row, visibility } : row)); }
    catch (e) { console.warn('Evidence visibility update failed:', e); setError('Visibility could not be updated.'); }
  }, [records]);
  return { records, loaded, error, reload, add, remove, toggleVisibility };
}
