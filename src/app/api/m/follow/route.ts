import { body, fail, isUuid, json, notify, rateLimit, requireUser } from '@/lib/m/api';
export const runtime = 'nodejs';
export async function POST(req: Request) {
  const r = await requireUser(); if ('res' in r) return r.res; const { sb, user } = r.ctx;
  if (!rateLimit(`fol:${user.id}`, 60, 60_000)) return fail('Too many follow actions.', 429);
  const b = await body<{ userId?: string; on?: boolean }>(req);
  if (!isUuid(b.userId) || b.userId === user.id) return fail('Invalid user.');
  if (b.on === false) { await sb.from('follows').delete().eq('follower_id', user.id).eq('followee_id', b.userId); return json({ following: false }); }
  const { error } = await sb.from('follows').upsert({ follower_id: user.id, followee_id: b.userId }, { onConflict: 'follower_id,followee_id', ignoreDuplicates: true });
  if (error) return fail('You cannot follow this account.', 403);
  notify({ user: b.userId, actor: user.id, type: 'follow', entityType: 'user', entityId: user.id });
  return json({ following: true });
}
