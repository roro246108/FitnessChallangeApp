import { EvidenceStatus } from '../models/evidence';
import { createEvidencePreviewUrl } from '../services/supabase/storageService';
import { getSupabaseConfigurationError, supabase } from '../services/supabase/supabaseClient';
import { canRefreshCommunityEvidenceImage, canViewChallengeCommunity, isCommunityFeedEligible } from '../domain/phase2';

export type EvidenceVisibility = 'community' | 'private';
export interface EvidenceRecord {
  id: string; challengeId: string | null; challenge: string | null; uri: string | null; storagePath: string | null;
  note: string; submittedAt: string; status: EvidenceStatus; visibility: EvidenceVisibility; uploaderName?: string;
}
type EvidenceRow = { id: string; user_id: string; challenge_id: string | null; image_path: string | null; image_url: string | null; note: string | null; status: EvidenceStatus; visibility: EvidenceVisibility; submitted_at: string };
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
  return { id: row.id, challengeId: row.challenge_id, challenge: null, uri: null,
    storagePath: row.image_path?.trim() || null, note: row.note ?? '', submittedAt: row.submitted_at,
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
        const uri = record.storagePath ? await createEvidencePreviewUrl(record.storagePath) : null;
        if (record.challengeId) {
          const { data: challenge } = await supabase.from('challenges').select('title').eq('id', record.challengeId).maybeSingle();
          if (challenge?.title) record.challenge = challenge.title;
        }
        return { ...record, uri };
      }));
    } catch (error) { throw friendly(error); }
  },
  async refreshOwnerImageUrl(evidenceId: string): Promise<string | null> {
    try {
      if (!evidenceId.trim()) return null;
      const uid = await userId();
      const { data, error } = await supabase.from('evidence').select('image_path')
        .eq('id', evidenceId).eq('user_id', uid).maybeSingle();
      if (error || !data?.image_path?.trim()) return null;
      return await createEvidencePreviewUrl(data.image_path);
    } catch {
      return null;
    }
  },
  async add(input: { challengeId: string; storagePath: string; note: string; visibility: EvidenceVisibility }): Promise<EvidenceRecord> {
    try {
      if (!input.challengeId.trim()) throw new Error('A challenge is required to submit evidence.');
      if (!input.storagePath.trim()) throw new Error('An uploaded media file is required to submit evidence.');
      await userId();
      const { data, error } = await supabase.rpc('submit_challenge_evidence', {
        p_challenge_id: input.challengeId,
        p_image_path: input.storagePath,
        p_note: input.note.trim() || null,
        p_visibility: input.visibility,
      });
      if (error) throw error;
      if (!data || typeof data !== 'object') throw new Error('Evidence submission did not return a saved record.');
      return fromRow(data as EvidenceRow);
    } catch (error) { throw friendly(error); }
  },
  async getCommunity(challengeId: string): Promise<EvidenceRecord[]> {
    try {
      if (!challengeId.trim()) return [];
      const uid = await userId();
      const { data: participation, error: participationError } = await supabase.from('challenge_participants').select('status').eq('challenge_id', challengeId).eq('user_id', uid).in('status', ['joined', 'completed']).maybeSingle();
      if (participationError) throw participationError;
      if (!participation || !canViewChallengeCommunity(participation.status)) throw new Error('Join or complete this challenge to view its community evidence.');
      const { data, error } = await supabase.from('evidence').select('id,user_id,challenge_id,image_path,image_url,note,status,visibility,submitted_at').eq('challenge_id', challengeId).eq('visibility', 'community').eq('status', 'verified').order('submitted_at', { ascending: false });
      if (error) throw error;
      const rows = [...new Map(((data ?? []) as EvidenceRow[]).filter(isCommunityFeedEligible).map((row) => [row.id, row])).values()];
      if (!rows.length) return [];
      const { data: users } = await supabase.from('users').select('id,full_name,display_name,username').in('id', [...new Set(rows.map((row) => row.user_id))]);
      const names = new Map((users ?? []).map((user) => [user.id, user.full_name?.trim() || user.display_name?.trim() || user.username?.trim() || 'Community member']));
      return await Promise.all(rows.map(async (row) => ({
        ...fromRow(row),
        challenge: null,
        uploaderName: names.get(row.user_id) ?? 'Community member',
        uri: row.image_path ? await createEvidencePreviewUrl(row.image_path) : null,
      })));
    } catch (error) {
      if (error instanceof Error && error.message.startsWith('Join or complete this challenge')) throw error;
      throw friendly(error);
    }
  },
  async refreshCommunityImageUrl(challengeId: string, evidenceId: string): Promise<string | null> {
    try {
      if (!challengeId.trim() || !evidenceId.trim()) return null;
      const uid = await userId();
      const { data: participation, error: participationError } = await supabase.from('challenge_participants')
        .select('status').eq('challenge_id', challengeId).eq('user_id', uid)
        .in('status', ['joined', 'completed']).maybeSingle();
      if (participationError || !participation || !canViewChallengeCommunity(participation.status)) return null;

      const { data: evidence, error: evidenceError } = await supabase.from('evidence')
        .select('challenge_id,image_path,status,visibility').eq('id', evidenceId)
        .eq('challenge_id', challengeId).eq('visibility', 'community').eq('status', 'verified').maybeSingle();
      if (evidenceError || !evidence || !canRefreshCommunityEvidenceImage(participation.status, {
        challengeId: evidence.challenge_id,
        imagePath: evidence.image_path,
        status: evidence.status,
        visibility: evidence.visibility,
      })) return null;

      return await createEvidencePreviewUrl(evidence.image_path);
    } catch {
      return null;
    }
  },
  async remove(id: string): Promise<string | null> {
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
