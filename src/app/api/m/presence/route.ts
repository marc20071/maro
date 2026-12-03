import { admin, json, requireUser } from '@/lib/m/api';
export const runtime = 'nodejs';
// Heartbeat: records last-seen (shown to others only if the user allows it, see public_profiles).
export async function POST() {
  const r = await requireUser(); if ('res' in r) return r.res;
  await admin().from('profiles').update({ last_seen_at: new Date().toISOString() }).eq('id', r.ctx.user.id);
  return json({ ok: true });
}
