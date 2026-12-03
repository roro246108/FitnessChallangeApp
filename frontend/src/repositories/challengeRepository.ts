
import { supabase } from '../services/supabase/supabaseClient';

export interface ChallengeRecord {
  id: string;
  title: string;
  description: string;
  category: string;
  duration_days: number;
  goal_value: number;
  goal_unit: string;
  rules: string;
  reward_points: number;
  image_url: string | null;
  start_date: string;
  end_date: string;
  status: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

const CHALLENGE_COLUMNS =
  'id, title, description, category, duration_days, goal_value, goal_unit, rules, reward_points, image_url, start_date, end_date, status, created_by, created_at, updated_at';

function throwChallengeError(message: string): never {
  throw new Error(`Failed to fetch challenge: ${message}`);
}

export const getChallengesFromDatabase = async (): Promise<ChallengeRecord[]> => {
  const { data, error } = await supabase
    .schema('public')
    .from('challenges')
    .select(CHALLENGE_COLUMNS)
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(`Failed to fetch challenges: ${error.message}`);
  }

  return (data ?? []) as ChallengeRecord[];
};

export const getChallengeByIdFromDatabase = async (
  challengeId: string,
): Promise<ChallengeRecord | null> => {
  const { data, error } = await supabase
    .schema('public')
    .from('challenges')
    .select(CHALLENGE_COLUMNS)
    .eq('id', challengeId)
    .maybeSingle();

  if (error) throwChallengeError(error.message);
  return (data as ChallengeRecord | null) ?? null;
};
