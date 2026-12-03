import { admin, body, clientIpHash, fail, getCtx, isUuid, json, rateLimit, requireUser, str } from '@/lib/m/api';
export const runtime = 'nodejs';
type P = { params: Promise<{ id: string; action: string }> };

export async function POST(req: Request, { params }: P) {
  const { id, action } = await params; if (!isUuid(id)) return fail('Not found.', 404);
  if (action === 'play') { // counts only after 20s of listening, server-validated and deduped per session/hour
    const ctx = await getCtx(); const b = await body<any>(req); const ip = clientIpHash(req);
    if (!rateLimit(`play:${ip}`, 60, 60_000)) return json({ counted: false });
    const { data } = await admin().rpc('record_music_play', { p_track: id, p_user: ctx.user?.id ?? null, p_session: str(b.session, 64) || 'anon', p_seconds: Math.round(Math.min(Number(b.seconds) || 0, 3600)) });
    return json({ counted: !!data });
  }
  const r = await requireUser(); if ('res' in r) return r.res; const { sb, user } = r.ctx;
  if (action === 'like') { const { error } = await sb.from('music_likes').upsert({ track_id: id, user_id: user.id }, { ignoreDuplicates: true }); return error ? fail('Failed.', 400) : json({ ok: true }); }
  if (action === 'report') { const b = await body<any>(req); const { error } = await sb.from('reports').insert({ reporter_id: user.id, target_type: 'track', target_id: id, reason: str(b.reason, 80) || 'other', details: str(b.details, 2000) || null }); return error && error.code !== '23505' ? fail('Failed.', 400) : json({ ok: true }); }
  return fail('Unknown action.', 404);
}
export async function DELETE(_: Request, { params }: P) {
  const { id, action } = await params; const r = await requireUser(); if ('res' in r) return r.res;
  if (action === 'like') { await r.ctx.sb.from('music_likes').delete().eq('track_id', id).eq('user_id', r.ctx.user.id); return json({ ok: true }); }
  if (action === 'track') { // delete own track + file
    const { data: t } = await r.ctx.sb.from('music_tracks').select('storage_path').eq('id', id).eq('owner_id', r.ctx.user.id).maybeSingle();
    const { error } = await r.ctx.sb.from('music_tracks').delete().eq('id', id).eq('owner_id', r.ctx.user.id);
    if (error || !t) return fail('Not allowed.', 403);
    if (t.storage_path) await admin().storage.from('music').remove([t.storage_path]).then(() => null, () => null);
    return json({ ok: true });
  }
  return fail('Unknown action.', 404);
}
