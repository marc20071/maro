import { admin, body, fail, isUuid, json, notify, requireUser } from '@/lib/m/api';
export const runtime = 'nodejs';
type P = { params: Promise<{ id: string }> };
async function guard(id: string, uid: string, needAdmin: boolean) {
  const a = admin(); const { data: c } = await a.from('dm_conversations').select('is_group, name').eq('id', id).maybeSingle(); if (!c?.is_group) return null;
  const { data: me } = await a.from('dm_members').select('role').eq('conversation_id', id).eq('user_id', uid).maybeSingle(); if (!me || (needAdmin && me.role !== 'admin')) return null; return { a, c };
}
export async function GET(_: Request, { params }: P) {
  const { id } = await params; const r = await requireUser(); if ('res' in r) return r.res;
  const { data: mem } = await r.ctx.sb.from('dm_members').select('user_id, role, joined_at').eq('conversation_id', id);
  const { data: ps } = await r.ctx.sb.from('public_profiles').select('id, username, display_name, avatar_url').in('id', (mem ?? []).map((m: any) => m.user_id));
  const P2 = new Map((ps ?? []).map((p: any) => [p.id, p])); return json({ items: (mem ?? []).map((m: any) => ({ ...m, profile: P2.get(m.user_id) ?? null })) });
}
// POST {add:[ids]} | {remove:id} | {role:{userId, role}} ; admins only. Removing yourself = leave (any member).
export async function POST(req: Request, { params }: P) {
  const { id } = await params; const r = await requireUser(); if ('res' in r) return r.res; const { user } = r.ctx; const b = await body<any>(req);
  if (b.leave) { const g = await guard(id, user.id, false); if (!g) return fail('Not allowed.', 403); await g.a.from('dm_members').delete().eq('conversation_id', id).eq('user_id', user.id);
    const { data: left } = await g.a.from('dm_members').select('user_id, role').eq('conversation_id', id);
    if (left?.length && !left.some((m: any) => m.role === 'admin')) await g.a.from('dm_members').update({ role: 'admin' }).eq('conversation_id', id).eq('user_id', left[0].user_id);
    return json({ ok: true }); }
  const g = await guard(id, user.id, true); if (!g) return fail('Only group admins can do that.', 403);
  if (Array.isArray(b.add)) { const ids = b.add.filter(isUuid).slice(0, 100); if (ids.length) { await g.a.from('dm_members').upsert(ids.map((u: string) => ({ conversation_id: id, user_id: u, role: 'member' })), { ignoreDuplicates: true }); ids.forEach((u: string) => notify({ user: u, actor: user.id, type: 'group_invite', entityType: 'dm', entityId: id, message: g.c.name ?? 'a group' })); } }
  if (isUuid(b.remove) && b.remove !== user.id) await g.a.from('dm_members').delete().eq('conversation_id', id).eq('user_id', b.remove);
  if (b.role && isUuid(b.role.userId) && ['admin', 'member'].includes(b.role.role)) await g.a.from('dm_members').update({ role: b.role.role }).eq('conversation_id', id).eq('user_id', b.role.userId);
  return json({ ok: true });
}
