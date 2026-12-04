import { EvidenceStatus } from '../models/evidence';
import { createEvidencePreviewUrl } from '../services/supabase/storageService';
import { getSupabaseConfigurationError, supabase } from '../services/supabase/supabaseClient';

export type EvidenceVisibility = 'community' | 'private';
export interface EvidenceRecord {
  id: string; challengeId?: string; challenge: string; uri: string; storagePath: string;
  note: string; submittedAt: string; status: EvidenceStatus; visibility: EvidenceVisibility;
}
type EvidenceRow = { id: string; user_id: string; challenge_id: string | null; image_path: string; image_url: string | null; note: string | null; status: EvidenceStatus; visibility: EvidenceVisibility; submitted_at: string };
async function userId() {
  const configError = getSupabaseConfigurationError(); if (configError) throw new Error(configError);
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new Error('Sign in to access evidence history.');
  return data.user.id;
}
function friendly(error: unknown) {
  console.warn('Supabase evidence metadata operation failed:', error);
  if (error instanceof Error && (error.message.startsWith('Sign in') || error.message.startsWith('Supabase is not configured'))) return error;
  return new Error('Evidence history could not be updated. Check your connection and try again.');
}
function fromRow(row: EvidenceRow): EvidenceRecord {
  return { id: row.id, challengeId: row.challenge_id ?? undefined, challenge: row.challenge_id ?? 'Workout', uri: '',
    storagePath: row.image_path, note: row.note ?? '', submittedAt: row.submitted_at,
    status: row.status, visibility: row.visibility };
}

export const evidenceRepository = {
  async getAll(): Promise<EvidenceRecord[]> {
    try {
      const uid = await userId();
      const { data, error } = await supabase.from('evidence').select('*').eq('user_id', uid).order('submitted_at', { ascending: false });
      if (error) throw error;
      const rows = ((data ?? []) as EvidenceRow[]).map(fromRow);
      return await Promise.all(rows.map(async (record) => {
        if (!record.storagePath) throw new Error('Evidence image reference is missing.');
        const uri = await createEvidencePreviewUrl(record.storagePath);
        if (!uri) throw new Error('A secure preview could not be loaded. Pull to refresh and try again.');
        if (record.challengeId) {
          const { data: challenge } = await supabase.from('challenges').select('title').eq('id', record.challengeId).maybeSingle();
          if (challenge?.title) record.challenge = challenge.title;
        }
        return { ...record, uri };
      }));
    } catch (error) { throw friendly(error); }
  },
  async add(input: { challengeId: string; storagePath: string; note: string; visibility: EvidenceVisibility }): Promise<EvidenceRecord> {
    try {
      const uid = await userId();
      const { data, error } = await supabase.from('evidence').insert({ user_id: uid, challenge_id: input.challengeId, image_path: input.storagePath, image_url: null, note: input.note.trim() || null, status: 'pending', visibility: input.visibility }).select('*').single();
      if (error) throw error;
      return fromRow(data as EvidenceRow);
    } catch (error) { throw friendly(error); }
  },
  async remove(id: string): Promise<string> {
    try {
      const uid = await userId();
      const { data, error } = await supabase.from('evidence').delete().eq('id', id).eq('user_id', uid).select('image_path').single();
      if (error) throw error;
      return data.image_path;
    } catch (error) { throw friendly(error); }
  },
  async setVisibility(id: string, visibility: EvidenceVisibility): Promise<void> {
    try {
      const uid = await userId();
      const { error } = await supabase.from('evidence').update({ visibility }).eq('id', id).eq('user_id', uid);
      if (error) throw error;
    } catch (error) { throw friendly(error); }
  },
};
