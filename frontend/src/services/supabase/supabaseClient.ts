import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export function getSupabaseConfigurationError(): string | null {
  if (!supabaseUrl || !supabaseKey) return 'Supabase is not configured. Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY.';
  return null;
}

export function getSupabaseStorageEndpoint(): { url: string; publishableKey: string } | null {
  if (!supabaseUrl || !supabaseKey) return null;
  return { url: supabaseUrl.replace(/\/$/, ''), publishableKey: supabaseKey };
}

export const supabase = createClient(
  supabaseUrl || 'http://127.0.0.1:54321',
  supabaseKey || 'missing-supabase-publishable-key',
  {
    auth: {
      storage: AsyncStorage,
      flowType: 'pkce',
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
  }
);
