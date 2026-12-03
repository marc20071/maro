import { admin, fail, json } from '@/lib/m/api';
export const runtime = 'nodejs';
// Scheduled maintenance: purge expired stories (rows + files) and advance ad campaign lifecycle.
// Protect with CRON_SECRET: call with `Authorization: Bearer $CRON_SECRET` (Vercel Cron sends this automatically).
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) return fail('Unauthorized.', 401);
  const a = admin();
  const { data: purged, error } = await a.rpc('purge_expired_stories');
  let files = 0;
  const byBucket = new Map<string, string[]>();
  for (const p of (purged ?? []) as { media_bucket: string; media_path: string }[]) { const l = byBucket.get(p.media_bucket) ?? []; l.push(p.media_path); byBucket.set(p.media_bucket, l); }
  for (const [bucket, paths] of byBucket) { const { error: e } = await a.storage.from(bucket).remove(paths); if (!e) files += paths.length; }
  await a.rpc('ad_advance_lifecycle');
  return json({ ok: !error, storiesPurged: purged?.length ?? 0, filesRemoved: files });
}
