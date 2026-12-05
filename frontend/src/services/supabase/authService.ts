import type { AuthChangeEvent, Session } from '@supabase/supabase-js';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Linking from 'expo-linking';
import type { AccountDetails } from '../../models/ProfileModel';
import { supabase } from './supabaseClient';

const PASSWORD_RECOVERY_PENDING_KEY = 'movewell:password-recovery-pending';

export const getEmailRedirectUrl = (): string => Linking.createURL('auth/callback');

export const signInWithEmail = (email: string, password: string) =>
  supabase.auth.signInWithPassword({ email: email.trim(), password });

export const signUpWithEmail = (
  details: AccountDetails,
  email: string,
  password: string,
) =>
  supabase.auth.signUp({
    email: email.trim(),
    password,
    options: {
      data: {
        full_name: details.fullName,
        username: details.username,
        age: Number(details.age),
        gender: details.gender,
      },
      emailRedirectTo: getEmailRedirectUrl(),
    },
  });

export const exchangeAuthCode = (code: string) =>
  supabase.auth.exchangeCodeForSession(code);

export const sendPasswordResetEmail = (email: string, redirectTo: string) => {
  if (__DEV__) {
    console.info('[Auth] Password recovery redirect URL:', redirectTo);
  }

  return supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo });
};

export const updatePassword = (password: string) =>
  supabase.auth.updateUser({ password });

export const startGoogleOAuth = (redirectTo: string) =>
  supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo,
      skipBrowserRedirect: true,
      queryParams: { prompt: 'select_account' },
    },
  });

export const setPasswordRecoveryPending = (pending: boolean) =>
  pending
    ? AsyncStorage.setItem(PASSWORD_RECOVERY_PENDING_KEY, 'true')
    : AsyncStorage.removeItem(PASSWORD_RECOVERY_PENDING_KEY);

export const isPasswordRecoveryPending = async (): Promise<boolean> =>
  (await AsyncStorage.getItem(PASSWORD_RECOVERY_PENDING_KEY)) === 'true';

export const signOut = () => supabase.auth.signOut();

export const getAuthSession = () => supabase.auth.getSession();

export const subscribeToAuthChanges = (
  listener: (event: AuthChangeEvent, session: Session | null) => void,
) => supabase.auth.onAuthStateChange(listener);
