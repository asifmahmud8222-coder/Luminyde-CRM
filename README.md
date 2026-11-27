# Luminyde CRM

A lightweight customer relationship manager for a small internal sales and business development team. It includes a usable browser-based demo, a Supabase-backed production mode, spreadsheet import, lead collaboration, task reminders, and Slack/Google OAuth integration routes.

## Run the local demo

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. With no Supabase variables set, the app starts in demo mode as **Asif** and saves changes in this browser's local storage. Seed data is illustrative and stays in the browser. Demo mode does not provide shared team storage or real Slack/Google connections.

## Configure Supabase

1. Create a Supabase project and run the SQL files in `supabase/migrations/` in numeric order (`0001` through `0005`) in its SQL editor. The later migrations add the `Created` stage, restrict unassigned leads and their related records to administrators, add the lead website field, and create role-protected revenue and product tables.
2. Create the first Auth user in the Supabase dashboard, then promote that user to administrator:

   ```sql
   update public.profiles set role = 'admin' where email = 'admin@your-company.example';
   ```

3. Disable public sign-ups in Supabase Auth. Administrators can invite teammates from Settings.
4. Copy `.env.example` to `.env.local` and set:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (server only; never expose it to the browser)
   - `APP_BASE_URL` to the deployed app origin
   - `CRM_TOKEN_ENCRYPTION_KEY` to a random 32-byte key encoded as 64 hexadecimal characters
   - `CRON_SECRET` to a long random value
5. Restart the app. With Supabase configured, the app requires an authenticated team account. Row Level Security enforces the lead ownership and role rules.

Generate secrets with a trusted local password generator. For a development key only, Node can print one with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Keep `.env.local` private and out of version control.

## Schedule Slack notifications

Use Supabase Cron to call the notification outbox worker once per minute. Replace the two values in `supabase/cron_setup.sql.example` with your production app origin and the same `CRON_SECRET` configured in the app, then run the SQL once. The worker claims queued notifications, verifies the task is still pending, sends the Slack message, records delivery, and retries failed deliveries up to five attempts.

## Configure Slack

Create a Slack app for your workspace. Set its OAuth redirect URL to the HTTPS URL ending in `/api/integrations/slack/callback`, set bot scopes `chat:write`, `im:write`, `users:read`, and `users:read.email`, and under **Features → App Home → Show Tabs** enable the **Messages Tab** so the app can send direct-message notifications. Add `SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET`, and the same redirect URL as `SLACK_REDIRECT_URI`. Each CRM user links their Slack identity from Settings (or an administrator can sync/link them there); the app token and mapping are server-side only. Slack workspace approval and API limits still apply.

## Configure Google Sheets

Enable the Google Sheets API in a Google Cloud project. Create a web OAuth client with a redirect URL ending in `/api/integrations/google/callback`, then set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI`. The app requests read-only spreadsheet access. Users can paste a sheet URL, choose an optional range, map columns, review potential duplicates, and import once. There is no continuous sync.

## Data and security notes

- Database timestamps use UTC and the UI displays them in Asia/Kolkata.
- All signed-in teammates can view leads. Administrators can edit any lead; team members can edit assigned leads. RLS policies apply to direct API requests.
- Team members can view their own revenue records; administrators can view all records, attribute deals to a team member, manage the product catalog, and export team reports.
- Integration access tokens are encrypted with AES-256-GCM and are only read by server routes using the service role.
- Slack and Google connections need OAuth credentials and HTTPS callback URLs before their Settings actions can complete.
- The app does not include a multi-organisation tenancy model, native mobile clients, or email/WhatsApp automation.

## Useful commands

```bash
npm run dev
npm run typecheck
npm run build
```
