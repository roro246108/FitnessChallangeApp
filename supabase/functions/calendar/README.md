# Google Calendar Edge Function setup

This function keeps Google OAuth tokens server-side. Do not put these values in the Expo app or its `.env` file.

## Required Supabase secrets

- `GOOGLE_CALENDAR_CLIENT_ID`
- `GOOGLE_CALENDAR_CLIENT_SECRET`
- `GOOGLE_CALENDAR_REDIRECT_URI` set to `https://qzenilinmasdjyhxsbxc.supabase.co/functions/v1/calendar?action=callback`
- `CALENDAR_TOKEN_ENCRYPTION_KEY` set to a randomly generated base64 encoding of exactly 32 bytes
- `CALENDAR_APP_WEB_ORIGINS` set to the exact HTTPS origin(s) of the deployed web app; native uses the fixed `movewell://calendar-callback` scheme

Supabase supplies `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to Edge Functions. Keep the service role key in Supabase's server environment only.

## Google Cloud setup

Enable Google Calendar API and configure an OAuth consent screen. Add the exact callback URL above as an authorized redirect URI on a confidential Web OAuth client. The requested scope is `https://www.googleapis.com/auth/calendar.events`. Google may require consent-screen testing users or verification before general release.

## Deployment

Deploy `calendar` with JWT verification disabled at the gateway because Google's callback cannot supply a Supabase JWT. The function verifies the Supabase JWT itself for every app operation; only the single callback route is unauthenticated and its state is single-use, hashed, and expires after ten minutes. Review the migration first, apply it to MOVEWEEL, then deploy the function and set the secrets above in the Supabase Dashboard. Do not paste secret values into chat or source control.

The remote function has not been deployed from this workspace. Real OAuth and Calendar API behavior remains unverified until the secrets and Google Cloud configuration are present.

## Live Location expiry cleanup

Live Location expiry uses direct Database Cron only. The migration requires `pg_cron` to be installed before it can complete, then ensures exactly one active job named `expire-challenge-live-locations` runs every minute and calls `public.delete_expired_challenge_live_locations()`. The function runs as its trusted `postgres` owner, physically deletes expired rows, and returns only a deleted-row count. The cleanup Edge Function in this repository is not the scheduled cleanup path.

Verify successful runs in `cron.job_run_details` and prove physical deletion with a purpose-created disposable production fixture after the read-only preflight and authorized migration succeed. Remove only the fixture rows created for that test. RLS hiding expired rows is not a substitute for physical cleanup.
