# Verification report (honest)

## Actually run (in a sandbox with no network, so `npm install` was impossible)
- `node scripts/check.mjs`: every `.ts/.tsx` file parses (TypeScript parser) and every `@/` and relative import resolves to a file → 121 files, 0 problems.
- A stubbed `tsc` pass (React/Next/Supabase typings replaced by `any`) to catch undefined identifiers and local type mistakes. Remaining reports were artifacts of the stubs.
- Diff against the original ZIP: the AI code (`/api/chat`, prompts, ChatPanel, ModePage, `lib/*`), `public/icons/*` and the logo SVG are byte-identical. Files changed are listed in the final report.

## NOT run
- `npm install`, `tsc` with real types, `next lint`, `next build`, a dev server, any browser test.
- SQL migrations were reviewed but **not executed against Postgres/Supabase**.
- RLS policies, storage policies, realtime, uploads, billing SQL, Flutterwave, Cloudflare Stream, copyright providers: untested.
- Expect to fix some TypeScript/SQL errors on the first `npm run build` / migration run.

## Known limitations
- Web push notifications are not implemented (service worker untouched). In-app notifications work.
- Copyright fingerprinting: no working provider (adapter is a skeleton). Manual claims/disputes/appeals/strikes work.
- Cloudflare Stream and Flutterwave are coded to documentation only. Stripe is a stub. No creator payout API is called; payouts are processed manually by finance admins.
- Story video trimming, stickers and image cropping are not implemented (zoom/position and text overlays are). Story music is attached by reference and plays alongside; it is not mixed into the video file.
- Forwarding attachments between chats is not supported (text/shared items only).
- Rate limiting is in-memory per server instance.
- Interest targeting for ads is stored but not used for ad selection.
- The Monetag ad scripts in the existing service worker/AdSlot were preserved as-is (they can show vignette/push-style ads outside the new Sponsored system).
- The AI assistant still lives at `/` (labelled "AI Assistant"); social Home is `/home`.
