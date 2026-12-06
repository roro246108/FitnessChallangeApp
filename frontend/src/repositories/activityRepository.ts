import { supabase } from '../services/supabase/supabaseClient';
import { toCommunityError } from './communityErrors';

// The answers of save_my_steps and add_my_gps_distance.
export type SaveActivityResult =
  | 'saved'
  | 'invalid_day'
  | 'invalid_value'
  | 'daily_limit';

// Steps and distance are saved only through these database functions, which
// check every value. The app cannot write to daily_activity directly.
export const activityRepository = {
  // Replaces the step total of one day (today or up to 7 days back).
  async saveSteps(day: string, steps: number): Promise<SaveActivityResult> {
    try {
      const { data, error } = await supabase.rpc('save_my_steps', {
        p_day: day,
        p_steps: steps,
      });

      if (error) throw error;

      return data as SaveActivityResult;
    } catch (error) {
      throw toCommunityError(error);
    }
  },

  // Adds one finished GPS session to the day's total (today or yesterday).
  async addGpsDistance(
    day: string,
    meters: number,
  ): Promise<SaveActivityResult> {
    try {
      const { data, error } = await supabase.rpc('add_my_gps_distance', {
        p_day: day,
        p_meters: meters,
      });

      if (error) throw error;

      return data as SaveActivityResult;
    } catch (error) {
      throw toCommunityError(error);
    }
  },
};
