import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export function getSupabaseConfigurationError(): string | null {
  if (!supabaseUrl || !supabaseKey) return 'Supabase is not configured. Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY.';
  let parsed: URL;
  try { parsed = new URL(supabaseUrl); } catch { return 'Supabase URL must be a valid HTTPS project URL.'; }
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(parsed.hostname))) return 'Supabase URL must use HTTPS.';
  if (supabaseKey.startsWith('sb_secret_') || supabaseKey.startsWith('service_role')) return 'A public publishable or anon key is required in the frontend.';
  return null;
}

export function getSupabaseStorageEndpoint(): { url: string; publishableKey: string } | null {
  if (getSupabaseConfigurationError()) return null;
  return { url: supabaseUrl.replace(/\/$/, ''), publishableKey: supabaseKey };
}

export const supabase = createClient(
  supabaseUrl || 'https://invalid.supabase.co',
  supabaseKey || 'invalid-public-key-not-configured',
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
