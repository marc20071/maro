import { body, fail, isUuid, json, notify, requireUser, str, admin, getCtx } from '@/lib/m/api';
export const runtime = 'nodejs';
type P = { params: Promise<{ id: string }> };

export async function GET(_: Request, { params }: P) { // viewers + reactions (author only, enforced by RLS)
  const { id } = await params; const r = await requireUser(); if ('res' in r) return r.res; const { sb } = r.ctx;
  const [{ data: v }, { data: re }] = await Promise.all([sb.from('story_views').select('viewer_id, viewed_at').eq('story_id', id).order('viewed_at', { ascending: false }).limit(200), sb.from('story_reactions').select('user_id, emoji').eq('story_id', id)]);
  const ids = [...new Set((v ?? []).map((x: any) => x.viewer_id))];
  const { data: ps } = ids.length ? await sb.from('public_profiles').select('id, username, display_name, avatar_url').in('id', ids) : { data: [] as any[] };
  const P2 = new Map((ps ?? []).map((p: any) => [p.id, p])); const R = new Map((re ?? []).map((x: any) => [x.user_id, x.emoji]));
  return json({ viewers: (v ?? []).map((x: any) => ({ ...x, profile: P2.get(x.viewer_id) ?? null, emoji: R.get(x.viewer_id) ?? null })) });
}
// POST {action:'view'|'react'|'reply'|'report', emoji?, text?}
export async function POST(req: Request, { params }: P) {
  const { id } = await params; if (!isUuid(id)) return fail('Not found.', 404); const r = await requireUser(); if ('res' in r) return r.res; const { sb, user } = r.ctx; const b = await body<any>(req);
  const { data: s } = await sb.from('stories').select('id, author_id').eq('id', id).maybeSingle(); if (!s) return fail('This story is no longer available.', 404);
  if (b.action === 'view') { if (s.author_id !== user.id) await sb.from('story_views').upsert({ story_id: id, viewer_id: user.id }, { ignoreDuplicates: true }); return json({ ok: true }); }
  if (b.action === 'react') { const emoji = str(b.emoji, 8); if (!emoji) return fail('Pick a reaction.'); const { error } = await sb.from('story_reactions').upsert({ story_id: id, user_id: user.id, emoji }); if (error) return fail('Failed.', 400); notify({ user: s.author_id, actor: user.id, type: 'story_reaction', entityType: 'story', entityId: id, message: emoji }); return json({ ok: true }); }
  if (b.action === 'reply') { // delivered through Messages as a direct message
    const text = str(b.text, 1000); if (!text) return fail('Write a reply.'); if (s.author_id === user.id) return fail('You cannot reply to your own story.');
    try { const a = admin(); const { data: cid, error } = await a.rpc('dm_start_direct', { p_me: user.id, p_other: s.author_id }); if (error) return fail('You cannot message this person.', 403);
      const { error: e2 } = await sb.from('dm_messages').insert({ conversation_id: cid, sender_id: user.id, kind: 'text', body: `↩ Replied to your story: ${text}` }); if (e2) return fail('Could not send reply.', 400);
      notify({ user: s.author_id, actor: user.id, type: 'message', entityType: 'dm', entityId: cid, message: text.slice(0, 80) }); return json({ ok: true, conversationId: cid }); } catch { return fail('Messaging unavailable.', 500); }
  }
  if (b.action === 'report') { const { error } = await sb.from('reports').insert({ reporter_id: user.id, target_type: 'story', target_id: id, reason: str(b.reason, 80) || 'other' }); return error && error.code !== '23505' ? fail('Failed.', 400) : json({ ok: true }); }
  return fail('Unknown action.', 400);
}
export async function DELETE(_: Request, { params }: P) {
  const { id } = await params; const r = await requireUser(); if ('res' in r) return r.res;
  const { data: s } = await r.ctx.sb.from('stories').select('media_bucket, media_path').eq('id', id).eq('author_id', r.ctx.user.id).maybeSingle();
  const { error } = await r.ctx.sb.from('stories').delete().eq('id', id).eq('author_id', r.ctx.user.id);
  if (error || !s) return fail('Not allowed.', 403);
  if (s.media_path) await admin().storage.from(s.media_bucket!).remove([s.media_path]).then(() => null, () => null);
  return json({ ok: true });
}
