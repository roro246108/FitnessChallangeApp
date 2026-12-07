import { supabase } from '../services/supabase/supabaseClient';
import type {
  AccountReport, AdminChallenge, AdminUser, ChallengeForm, ChallengeStatus, Participation,
} from '../models/AdminModel';

const USER_STATUS_DB: Record<AdminUser['status'], string> = {
  Active: 'Active',
  Suspended: 'Suspended',
};
const CHALLENGE_STATUS_DB: Record<ChallengeStatus, string> = {
  Upcoming: 'upcoming',
  Active: 'active',
  Completed: 'completed',
  Cancelled: 'cancelled',
};
const REPORT_PENDING_DB = 'pending';
const REPORT_REVIEWED_DB = 'reviewed';
const PARTICIPANT_COMPLETED_DB = 'completed';

interface ChallengeRow {
  id: string; title: string; description: string; goal_value: number; goal_unit: string;
   reward_points: number; start_date: string; end_date: string; status: string;
  latitude: number | null; longitude: number | null; location_name: string | null;
}
interface UserRow {
  id: string; full_name: string | null; display_name: string | null; email: string | null;
  role: string | null; status: string | null; avatar_url: string | null;
}
interface ReportRow {
  id: string; reported_user_id: string; reason: string; details: string | null;
  status: string | null; created_at: string;
}
interface ParticipantRow {
  user_id: string; challenge_id: string; status: string | null; completed_at: string | null;
}

const CHALLENGE_COLUMNS =
  'id, title, description, goal_value, goal_unit, reward_points, start_date, end_date, status, latitude, longitude, location_name';
const USER_COLUMNS = 'id, full_name, display_name, email, role, status, avatar_url';
const REPORT_COLUMNS = 'id, reported_user_id, reason, details, status, created_at';
const PARTICIPANT_COLUMNS = 'user_id, challenge_id, status, completed_at';

function fail(action: string, message: string): never {
  const lower = message.toLowerCase();
  if (lower.includes('fetch') || lower.includes('network')) {
    throw new Error(`Could not ${action}. Check your connection and try again.`);
  }
  if (lower.includes('row-level security') || lower.includes('permission')) {
    throw new Error(`Could not ${action}. Your account is not allowed to do this.`);
  }
  throw new Error(`Could not ${action}: ${message}`);
}

function fromDb<T extends string>(map: Record<T, string>, value: string | null, fallback: T): T {
  const found = (Object.keys(map) as T[]).find(
    key => map[key].toLowerCase() === (value ?? '').toLowerCase(),
  );
  return found ?? fallback;
}

function daysBetween(startDate: string, endDate: string): number {
  const ms = Date.parse(`${endDate}T00:00:00Z`) - Date.parse(`${startDate}T00:00:00Z`);
  return Math.round(ms / 86_400_000) + 1;
}

function toChallenge(row: ChallengeRow): AdminChallenge {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    goal: Number(row.goal_value),
    unit: row.goal_unit,
    rewardPoints: row.reward_points,
    startDate: row.start_date,
    endDate: row.end_date,
    status: fromDb(CHALLENGE_STATUS_DB, row.status, 'Upcoming'),
    latitude: row.latitude,
    longitude: row.longitude,
    locationName: row.location_name,
  };
}

function challengeToRow(form: ChallengeForm) {
  return {
    title: form.title.trim(),
    description: form.description.trim(),
    goal_value: Number(form.goal),
    goal_unit: form.unit.trim(),
    reward_points: Number(form.rewardPoints),
    start_date: form.startDate,
    end_date: form.endDate,
    duration_days: daysBetween(form.startDate, form.endDate),
    status: CHALLENGE_STATUS_DB[form.status],
        // Saved only when the admin used "Use my location"; otherwise cleared.
    latitude: form.latitude,
    longitude: form.longitude,
    location_name: form.latitude === null ? null : form.locationName.trim() || null,
  };
}

export const adminRepository = {
  async getCurrentAdmin(): Promise<{ name: string; imageUri?: string }> {
    const { data: auth } = await supabase.auth.getUser();
    const userId = auth.user?.id;
    if (!userId) return { name: 'Admin' };
    const { data } = await supabase.from('users').select(USER_COLUMNS).eq('id', userId).maybeSingle();
    const row = data as UserRow | null;
    return {
      name: row?.full_name || row?.display_name || auth.user?.email || 'Admin',
      imageUri: row?.avatar_url ?? undefined,
    };
  },

  async getChallenges(): Promise<AdminChallenge[]> {
    const { data, error } = await supabase
      .from('challenges').select(CHALLENGE_COLUMNS).order('start_date', { ascending: false });
    if (error) fail('load challenges', error.message);
    return ((data ?? []) as ChallengeRow[]).map(toChallenge);
  },

  async createChallenge(form: ChallengeForm): Promise<AdminChallenge> {
    const { data: auth } = await supabase.auth.getUser();
    const { data, error } = await supabase
      .from('challenges')
      .insert({ ...challengeToRow(form), created_by: auth.user?.id ?? null })
      .select(CHALLENGE_COLUMNS).single();
    if (error) fail('create the challenge', error.message);
    return toChallenge(data as ChallengeRow);
  },

  async updateChallenge(id: string, form: ChallengeForm): Promise<AdminChallenge> {
    const { data, error } = await supabase
      .from('challenges')
      .update({ ...challengeToRow(form), updated_at: new Date().toISOString() })
      .eq('id', id).select(CHALLENGE_COLUMNS).single();
    if (error) fail('update the challenge', error.message);
    return toChallenge(data as ChallengeRow);
  },

  async deleteChallenge(id: string): Promise<void> {
    const { error: participantsError } = await supabase
      .from('challenge_participants').delete().eq('challenge_id', id);
    if (participantsError) fail('remove the participants', participantsError.message);
    const { error } = await supabase.from('challenges').delete().eq('id', id);
    if (error) fail('delete the challenge', error.message);
  },

  async getUsers(): Promise<AdminUser[]> {
    const { data, error } = await supabase
      .from('users').select(USER_COLUMNS).order('created_at', { ascending: false });
    if (error) fail('load users', error.message);
    return ((data ?? []) as UserRow[])
      .filter(row => (row.role ?? '').toLowerCase() !== 'admin')
      .map(row => ({
        id: row.id,
        name: row.full_name || row.display_name || row.email || 'Unnamed user',
        email: row.email ?? '',
        status: fromDb(USER_STATUS_DB, row.status, 'Active'),
      }));
  },

  async setUserStatus(userId: string, status: AdminUser['status']): Promise<void> {
    const { error } = await supabase
      .from('users').update({ status: USER_STATUS_DB[status] }).eq('id', userId);
    if (error) fail('change the account status', error.message);
  },

  async getReports(): Promise<AccountReport[]> {
    const { data, error } = await supabase
      .from('reports').select(REPORT_COLUMNS).order('created_at', { ascending: false });
    if (error) fail('load reports', error.message);
    return ((data ?? []) as ReportRow[]).map(row => ({
      id: row.id,
      userId: row.reported_user_id,
      reason: row.reason,
      details: row.details ?? '',
      date: row.created_at.slice(0, 10),
      reviewed: (row.status ?? REPORT_PENDING_DB).toLowerCase() !== REPORT_PENDING_DB,
    }));
  },

  async markReportReviewed(reportId: string, adminNote?: string): Promise<void> {
    const { data: auth } = await supabase.auth.getUser();
    const { error } = await supabase
      .from('reports')
      .update({
        status: REPORT_REVIEWED_DB,
        admin_note: adminNote?.trim() || null,
        reviewed_by: auth.user?.id ?? null,
        reviewed_at: new Date().toISOString(),
      })
      .eq('id', reportId);
    if (error) fail('update the report', error.message);
  },

  async getParticipation(): Promise<Participation[]> {
    const { data, error } = await supabase.from('challenge_participants').select(PARTICIPANT_COLUMNS);
    if (error) fail('load participation', error.message);
    return ((data ?? []) as ParticipantRow[]).map(row => ({
      userId: row.user_id,
      challengeId: row.challenge_id,
      completed: row.completed_at !== null || (row.status ?? '').toLowerCase() === PARTICIPANT_COMPLETED_DB,
    }));
  },
};