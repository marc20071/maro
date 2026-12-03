import { admin, body, clientIpHash, fail, getCtx, isUuid, json, notify, rateLimit, requireUser, str } from '@/lib/m/api';

export const runtime = 'nodejs';
type P = { params: Promise<{ id: string; action: string }> };
const TABLE: Record<string, string> = { like: 'content_likes', save: 'content_saves', repost: 'content_reposts' };

async function owner(sb: any, id: string) { const { data } = await sb.from('content').select('author_id, kind, title').eq('id', id).maybeSingle(); return data as { author_id: string; kind: string; title: string | null } | null; }

// POST /api/m/content/:id/{like|save|repost|share|report|view}; DELETE removes like/save/repost.
export async function POST(req: Request, { params }: P) {
  const { id, action } = await params; if (!isUuid(id)) return fail('Not found.', 404);

  if (action === 'view') { // guests allowed; billing/validity decided server-side
    const ctx = await getCtx(); const b = await body<any>(req);
    const session = str(b.session, 64) || 'anon'; const ip = clientIpHash(req);
    if (!rateLimit(`view:${ip}`, 120, 60_000)) return json({ counted: false });
    const watch = Math.max(0, Math.min(Number(b.watchSeconds) || 0, 6 * 3600));
    const { data } = await admin().rpc('record_content_view', { p_content: id, p_viewer: ctx.user?.id ?? null, p_session: session, p_ip_hash: ip, p_watch: Math.round(watch), p_completed: !!b.completed });
    return json({ counted: !!data });
  }

  const r = await requireUser(); if ('res' in r) return r.res;
  const { sb, user } = r.ctx;
  if (!rateLimit(`eng:${user.id}`, 120, 60_000)) return fail('Too many actions.', 429);

  if (TABLE[action]) {
    const own = await owner(sb, id); if (!own) return fail('This content is unavailable.', 404);
    if (action === 'repost' && own.author_id === user.id) return fail("You can't repost your own content.");
    const { error } = await sb.from(TABLE[action]).upsert({ content_id: id, user_id: user.id }, { onConflict: 'content_id,user_id', ignoreDuplicates: true });
    if (error) return fail('Action not allowed on this content.', 403);
    if (action !== 'save') notify({ user: own.author_id, actor: user.id, type: action === 'like' ? 'like' : 'repost', entityType: 'content', entityId: id });
    return json({ ok: true });
  }
  if (action === 'share') {
    const b = await body<any>(req);
    const { error } = await sb.from('content_shares').insert({ content_id: id, user_id: user.id, channel: str(b.channel, 20) || 'link' });
    return error ? fail('Could not record share.', 400) : json({ ok: true });
  }
  if (action === 'report') {
    const b = await body<any>(req); const reason = str(b.reason, 80); if (reason.length < 2) return fail('Choose a reason.');
    const { error } = await sb.from('reports').insert({ reporter_id: user.id, target_type: 'content', target_id: id, reason, details: str(b.details, 2000) || null });
    if (error && error.code === '23505') return json({ ok: true, duplicate: true });
    return error ? fail('Could not submit report.', 400) : json({ ok: true });
  }
  return fail('Unknown action.', 404);
}

export async function DELETE(_: Request, { params }: P) {
  const { id, action } = await params; const r = await requireUser(); if ('res' in r) return r.res;
  if (!TABLE[action]) return fail('Unknown action.', 404);
  const { error } = await r.ctx.sb.from(TABLE[action]).delete().eq('content_id', id).eq('user_id', r.ctx.user.id);
  return error ? fail('Failed.', 400) : json({ ok: true });
}
