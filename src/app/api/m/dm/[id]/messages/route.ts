import { admin, body, fail, isUuid, json, notify, page, rateLimit, requireUser, str } from '@/lib/m/api';
import { checkUpload } from '@/lib/m/validate';
export const runtime = 'nodejs';
type P = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: P) {
  const { id } = await params; if (!isUuid(id)) return fail('Not found.', 404); const r = await requireUser(); if ('res' in r) return r.res; const { sb, user } = r.ctx;
  const u = new URL(req.url); const { limit, offset, next } = page(u, 40, 100); const q = str(u.searchParams.get('q'), 80); const pinned = u.searchParams.get('pinned');
  const { data: me } = await sb.from('dm_members').select('deleted_before, last_read_at').eq('conversation_id', id).eq('user_id', user.id).maybeSingle(); if (!me) return fail('Not found.', 404);
  let query = sb.from('dm_messages').select('*').eq('conversation_id', id).gt('created_at', me.deleted_before ?? '1970-01-01');
  if (q) query = query.ilike('body', `%${q.replace(/[%_]/g, ' ')}%`).is('deleted_at', null); if (pinned) query = query.eq('pinned', true);
  const { data } = await query.order('created_at', { ascending: false }).range(offset, offset + limit - 1);
  const rows = (data ?? []).reverse(); const mids = rows.map((m: any) => m.id);
  const [att, rea, rec, readers] = await Promise.all([
    mids.length ? sb.from('dm_attachments').select('*').in('message_id', mids) : { data: [] as any[] }, mids.length ? sb.from('dm_reactions').select('message_id, user_id, emoji').in('message_id', mids) : { data: [] as any[] },
    mids.length ? sb.from('dm_receipts').select('message_id, user_id, delivered_at, read_at').in('message_id', mids) : { data: [] as any[] }, sb.from('dm_members').select('user_id, last_read_at').eq('conversation_id', id),
  ]);
  const group = <T extends { message_id: string }>(l: T[]) => { const m = new Map<string, T[]>(); l.forEach((x) => { const a = m.get(x.message_id) ?? []; a.push(x); m.set(x.message_id, a); }); return m; };
  const A = group(att.data ?? []); const R = group(rea.data ?? []); const C = group(rec.data ?? []);
  const others = (readers.data ?? []).filter((x: any) => x.user_id !== user.id);
  return json({ items: rows.map((m: any) => ({ ...m, body: m.deleted_at ? null : m.body, attachments: m.deleted_at ? [] : A.get(m.id) ?? [], reactions: R.get(m.id) ?? [], status: m.sender_id !== user.id ? null : others.length && others.every((o: any) => o.last_read_at >= m.created_at) ? 'read' : (C.get(m.id) ?? []).length ? 'delivered' : 'sent' })), nextCursor: next(data?.length ?? 0) });
}

// POST {kind, body?, replyTo?, forwarded?, shareRef?, attachment?:{bucket,path,mime,size,name,duration,waveform}}
export async function POST(req: Request, { params }: P) {
  const { id } = await params; const r = await requireUser(); if ('res' in r) return r.res; const { sb, user } = r.ctx;
  if (!rateLimit(`dm:${user.id}`, 90, 60_000)) return fail('You are sending messages too fast.', 429);
  const b = await body<any>(req); const kind = b.kind ?? 'text';
  if (!['text', 'image', 'video', 'document', 'file', 'voice', 'post', 'video_share', 'short', 'music', 'profile'].includes(kind)) return fail('Invalid message type.');
  const text = str(b.body, 4000); const att = b.attachment;
  if (['image', 'video', 'document', 'file', 'voice'].includes(kind)) {
    if (!att || typeof att.path !== 'string' || !att.path.startsWith(user.id + '/')) return fail('Attach a file.');
    const bucket = kind === 'voice' ? 'voice-notes' : 'chat-attachments'; if (att.bucket !== bucket) return fail('Wrong storage area.');
    const v = checkUpload(bucket, String(att.mime || ''), Number(att.size)); if (!v.ok) return fail(v.error);
  } else if (!text && !b.shareRef) return fail('Write a message.');
  if (b.shareRef && !(['content', 'track', 'profile'].includes(b.shareRef.type) && isUuid(b.shareRef.id))) return fail('Invalid share.');
  if (b.replyTo && !isUuid(b.replyTo)) return fail('Bad reply.');
  const { data: m, error } = await sb.from('dm_messages').insert({ conversation_id: id, sender_id: user.id, kind, body: text || null, reply_to: b.replyTo ?? null, forwarded: !!b.forwarded, share_ref: b.shareRef ?? null }).select('*').single();
  if (error || !m) return fail('Could not send (are you still a member?).', 403);
  let attachment = null;
  if (att) { const { data } = await sb.from('dm_attachments').insert({ message_id: m.id, bucket: att.bucket, storage_path: att.path, mime_type: str(att.mime, 100), size_bytes: Number(att.size) || null, file_name: str(att.name, 200) || null, duration_seconds: Math.round(Number(att.duration)) || null, waveform: Array.isArray(att.waveform) ? att.waveform.slice(0, 80).map((n: unknown) => Math.round(Math.min(Math.max(Number(n) || 0, 0), 100))) : null }).select('*').single(); attachment = data; }
  const a = admin(); const { data: members } = await a.from('dm_members').select('user_id, muted').eq('conversation_id', id).neq('user_id', user.id);
  if (members?.length) { await a.from('dm_receipts').insert(members.map((x: any) => ({ message_id: m.id, user_id: x.user_id }))).then(() => null, () => null); members.filter((x: any) => !x.muted).forEach((x: any) => notify({ user: x.user_id, actor: user.id, type: 'message', entityType: 'dm', entityId: id, message: (text || kind).slice(0, 80) })); }
  await sb.from('dm_members').update({ last_read_at: new Date().toISOString() }).eq('conversation_id', id).eq('user_id', user.id);
  return json({ ...m, attachments: attachment ? [attachment] : [], reactions: [], status: 'sent' }, 201);
}
// PATCH: mark conversation read; {read:true}
export async function PATCH(req: Request, { params }: P) {
  const { id } = await params; const r = await requireUser(); if ('res' in r) return r.res; const b = await body<any>(req);
  if (b.read) await r.ctx.sb.from('dm_members').update({ last_read_at: new Date().toISOString() }).eq('conversation_id', id).eq('user_id', r.ctx.user.id);
  if (typeof b.typing === 'boolean') { if (b.typing) await r.ctx.sb.from('typing_state').upsert({ conversation_id: id, user_id: r.ctx.user.id, updated_at: new Date().toISOString() }); else await r.ctx.sb.from('typing_state').delete().eq('conversation_id', id).eq('user_id', r.ctx.user.id); }
  return json({ ok: true });
}
