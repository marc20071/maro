import { body, fail, isUuid, json, requireUser } from '@/lib/m/api';
export const runtime = 'nodejs';
const KINDS = ['block', 'restrict', 'close_friend', 'story_hidden'];
export async function GET() {
  const r = await requireUser(); if ('res' in r) return r.res;
  const { data } = await r.ctx.sb.from('user_relations').select('target_id, kind, created_at').eq('user_id', r.ctx.user.id);
  const ids = [...new Set((data ?? []).map((x: any) => x.target_id))];
  const { data: ps } = ids.length ? await r.ctx.sb.from('public_profiles').select('id, username, display_name, avatar_url').in('id', ids) : { data: [] as any[] };
  const P = new Map((ps ?? []).map((p: any) => [p.id, p]));
  return json({ items: (data ?? []).map((x: any) => ({ ...x, profile: P.get(x.target_id) ?? null })) });
}
export async function POST(req: Request) {
  const r = await requireUser(); if ('res' in r) return r.res; const { sb, user } = r.ctx;
  const b = await body<{ userId?: string; kind?: string; on?: boolean }>(req);
  if (!isUuid(b.userId) || b.userId === user.id || !KINDS.includes(b.kind ?? '')) return fail('Invalid request.');
  if (b.on === false) { await sb.from('user_relations').delete().eq('user_id', user.id).eq('target_id', b.userId).eq('kind', b.kind!); return json({ on: false }); }
  const { error } = await sb.from('user_relations').upsert({ user_id: user.id, target_id: b.userId, kind: b.kind }, { ignoreDuplicates: true });
  if (error) return fail('Failed.', 400);
  if (b.kind === 'block') { await sb.from('follows').delete().eq('follower_id', user.id).eq('followee_id', b.userId); await sb.from('follows').delete().eq('follower_id', b.userId).eq('followee_id', user.id).then(() => null, () => null); }
  return json({ on: true });
}
