import { supabase } from '../services/supabase/supabaseClient';
import {
  getAuthSession,
  exchangeAuthCode,
  isPasswordRecoveryPending,
  sendPasswordResetEmail,
  setPasswordRecoveryPending,
  signInWithEmail,
  signOut,
  signUpWithEmail,
  startGoogleOAuth,
  subscribeToAuthChanges,
  updatePassword,
} from '../services/supabase/authService';
import type { AuthChangeEvent, Session } from '@supabase/supabase-js';

export interface PublicUserProfile {
  id: string;
  full_name: string | null;
  display_name: string | null;
  email: string | null;
  role: string | null;
  status: string | null;
  username: string | null;
  age: number | null;
  gender: string | null;
}

const PROFILE_COLUMNS =
  'id, full_name, display_name, email, role, status, username, age, gender';

export const authRepository = {
  signIn: signInWithEmail,
  signUp: signUpWithEmail,
  sendPasswordResetEmail: (email: string, redirectTo: string) =>
    sendPasswordResetEmail(email, redirectTo),
  updatePassword,
  startGoogleOAuth,
  signOut,
  getSession: getAuthSession,
  exchangeAuthCode,
  isPasswordRecoveryPending,
  setPasswordRecoveryPending,
  onAuthStateChange: (
    listener: (event: AuthChangeEvent, session: Session | null) => void,
  ) => subscribeToAuthChanges(listener),

  async getProfile(userId: string): Promise<PublicUserProfile | null> {
    const { data, error } = await supabase
      .schema('public')
      .from('users')
      .select(PROFILE_COLUMNS)
      .eq('id', userId)
      .maybeSingle();

    if (error) {
      const message = error.message.toLowerCase();
      if (message.includes('fetch') || message.includes('network')) {
        throw new Error('Network error. Check your connection and try again.');
      }
      if (error.code === '42501') {
        throw new Error('Your account profile is not accessible.');
      }
      throw new Error('Unable to load your account profile. Please try again.');
    }

    return (data as PublicUserProfile | null) ?? null;
  },
};
