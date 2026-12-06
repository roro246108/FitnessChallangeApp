import { createClient } from 'npm:@supabase/supabase-js@2';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const CLEANUP_SECRET = Deno.env.get('LIVE_LOCATION_CLEANUP_SECRET') ?? '';
const supabaseAdmin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

function equalSecret(left: string, right: string): boolean {
  const encoder = new TextEncoder();
  const a = encoder.encode(left);
  const b = encoder.encode(right);
  let difference = a.length ^ b.length;
  const length = Math.max(a.length, b.length);
  for (let index = 0; index < length; index += 1) difference |= (a[index] ?? 0) ^ (b[index] ?? 0);
  return difference === 0;
}

Deno.serve(async (request) => {
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  if (CLEANUP_SECRET.length < 32) return new Response('Cleanup is not configured', { status: 503 });
  const supplied = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  if (!equalSecret(supplied, CLEANUP_SECRET)) return new Response('Unauthorized', { status: 401 });

  const { count, error } = await supabaseAdmin.from('challenge_live_locations')
    .delete({ count: 'exact' }).lte('expires_at', new Date().toISOString());
  if (error) {
    console.error('Expired live-location cleanup failed:', error.code ?? 'unknown');
    return new Response('Cleanup failed', { status: 500 });
  }
  return new Response(JSON.stringify({ deleted: count ?? 0 }), {
    status: 200,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
});
