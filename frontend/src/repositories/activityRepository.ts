import { supabase } from '../services/supabase/supabaseClient';
import { toCommunityError } from './communityErrors';

// The answer of save_my_steps.
export type SaveActivityResult =
  | 'saved'
  | 'invalid_day'
  | 'invalid_value'
  | 'daily_limit';

// Steps are saved only through the database function, which checks every
// value. The app cannot write to daily_activity directly.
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

};
