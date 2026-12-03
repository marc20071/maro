# MARO setup

MARO extends the original MARO AI app. The AI assistant (`/`, `/coding`, `/medicine`, `/learning`, `/history`, `/api/chat`, Groq config) is unchanged.

## 1. Database
Run in the Supabase SQL editor, in order (each is idempotent):
1. `supabase/schema.sql` and existing migrations `001`–`004` (already applied for existing installs)
2. `supabase/migrations/005_maro_platform_core.sql` – profiles extension, follows, content, engagement, comments, views, notifications, reports
3. `supabase/migrations/006_maro_music_stories_messaging.sql` – music, stories, `dm_*` messaging, chat settings, storage buckets
4. `supabase/migrations/007_maro_monetization_ads_copyright.sql` – monetization, ads + billing function, copyright, payments

Notes
- Existing tables `conversations`/`messages` are the **AI** chat tables and are not touched. Social messaging uses `dm_conversations`, `dm_members`, `dm_messages`, …
- Existing users get a username automatically (backfill in 005). No one has to re-register.
- `profiles.email`/`is_admin` stay private: the app reads other people through the `public_profiles` view.
- Phone numbers live in `user_phones` (owner-only RLS) and are matched server-side only when the owner allows discovery.
- Make yourself super admin: `update profiles set is_admin = true, admin_role = 'super' where email = 'you@example.com';`
- Enable **Realtime** for `dm_messages`, `dm_reactions`, `notifications` (006 tries to add them). Without Realtime, chats fall back to 15 s polling.

## 2. Environment
Copy `.env.example`. Required for the platform: Supabase keys (`SUPABASE_SERVICE_ROLE_KEY` is needed server-side for uploads, notifications, billing, admin), `IP_HASH_SALT`, `CRON_SECRET`.

## 3. Scheduled jobs
`vercel.json` calls `/api/m/cron` every 15 minutes: deletes expired stories (rows **and** files) and advances ad campaigns (approved → active → completed). On other hosts call it with `Authorization: Bearer $CRON_SECRET`. Story visibility is also enforced in the database (`can_view_story` checks `expires_at`) so an expired story is never served even between runs.

## 4. Deploy
Standard Next.js deploy (Vercel recommended). Set all env vars. Run `npm run build` locally first.

## Routes
`/home`, `/videos`, `/watch/:id`, `/shorts`, `/music`, `/messages`, `/stories`, `/search`, `/notifications`, `/u/:username`, `/profile/edit`, `/studio`, `/studio/upload`, `/advertise`, `/admin/platform`. The AI assistant stays at `/` (labelled “AI Assistant”).
