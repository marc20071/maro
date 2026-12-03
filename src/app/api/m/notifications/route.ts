import { body, fail, json, page, requireUser } from '@/lib/m/api';
export const runtime = 'nodejs';
export async function GET(req: Request) {
  const r = await requireUser(); if ('res' in r) return r.res; const { sb, user } = r.ctx; const u = new URL(req.url); const { limit, offset, next } = page(u, 30, 60);
  if (u.searchParams.get('count')) { const { count } = await sb.from('notifications').select('*', { count: 'exact', head: true }).eq('user_id', user.id).is('read_at', null); return json({ unread: count ?? 0 }); }
  const { data } = await sb.from('notifications').select('*').eq('user_id', user.id).order('created_at', { ascending: false }).range(offset, offset + limit - 1);
  const rows = data ?? []; const aids = [...new Set(rows.map((n: any) => n.actor_id).filter(Boolean))];
  const { data: au } = aids.length ? await sb.from('public_profiles').select('id, username, display_name, avatar_url').in('id', aids) : { data: [] as any[] };
  const A = new Map((au ?? []).map((a: any) => [a.id, a]));
  const [{ data: s }] = await Promise.all([sb.from('notification_settings').select('*').eq('user_id', user.id).maybeSingle()]);
  return json({ items: rows.map((n: any) => ({ ...n, actor: A.get(n.actor_id) ?? null })), nextCursor: next(rows.length), settings: s ?? { muted_types: [], push_enabled: false } });
}
// PATCH {ids?:[], all?:true} mark read | {muted_types:[]} settings
export async function PATCH(req: Request) {
  const r = await requireUser(); if ('res' in r) return r.res; const { sb, user } = r.ctx; const b = await body<any>(req); const now = new Date().toISOString();
  if (Array.isArray(b.muted_types)) { const { error } = await sb.from('notification_settings').upsert({ user_id: user.id, muted_types: b.muted_types.slice(0, 20).map(String) }); return error ? fail('Failed.', 400) : json({ ok: true }); }
  let q = sb.from('notifications').update({ read_at: now }).eq('user_id', user.id).is('read_at', null);
  if (!b.all) { if (!Array.isArray(b.ids) || !b.ids.length) return fail('Nothing to mark.'); q = q.in('id', b.ids.slice(0, 100)); }
  const { error } = await q; return error ? fail('Failed.', 400) : json({ ok: true });
}
