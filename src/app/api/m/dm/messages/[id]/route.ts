import { body, fail, isUuid, json, requireUser, str } from '@/lib/m/api';
export const runtime = 'nodejs';
type P = { params: Promise<{ id: string }> };
// PATCH {body} edit (15 min window) | {pinned} | {react:emoji|null}
export async function PATCH(req: Request, { params }: P) {
  const { id } = await params; if (!isUuid(id)) return fail('Not found.', 404); const r = await requireUser(); if ('res' in r) return r.res; const { sb, user } = r.ctx; const b = await body<any>(req);
  const { data: m } = await sb.from('dm_messages').select('id, sender_id, created_at, kind, deleted_at').eq('id', id).maybeSingle(); if (!m || m.deleted_at) return fail('Message not found.', 404);
  if ('react' in b) { if (b.react) { const { error } = await sb.from('dm_reactions').upsert({ message_id: id, user_id: user.id, emoji: str(b.react, 8) }); return error ? fail('Failed.', 400) : json({ ok: true }); } await sb.from('dm_reactions').delete().eq('message_id', id).eq('user_id', user.id); return json({ ok: true }); }
  if (typeof b.pinned === 'boolean') { const { error } = await sb.from('dm_messages').update({ pinned: b.pinned }).eq('id', id); return error ? fail('Not allowed.', 403) : json({ ok: true }); }
  if (typeof b.body === 'string') {
    if (m.sender_id !== user.id || m.kind !== 'text') return fail('You can only edit your own text messages.', 403);
    if (Date.now() - new Date(m.created_at).getTime() > 15 * 60_000) return fail('Messages can only be edited for 15 minutes.');
    const t = str(b.body, 4000); if (!t) return fail('Message cannot be empty.');
    const { error } = await sb.from('dm_messages').update({ body: t, edited_at: new Date().toISOString() }).eq('id', id).eq('sender_id', user.id); return error ? fail('Failed.', 400) : json({ ok: true });
  }
  return fail('Nothing to update.');
}
export async function DELETE(_: Request, { params }: P) { // delete for everyone (sender or group admin); content is blanked
  const { id } = await params; const r = await requireUser(); if ('res' in r) return r.res;
  const { data, error } = await r.ctx.sb.from('dm_messages').update({ deleted_at: new Date().toISOString(), body: null }).eq('id', id).select('id').maybeSingle();
  return error || !data ? fail('Not allowed.', 403) : json({ ok: true });
}
