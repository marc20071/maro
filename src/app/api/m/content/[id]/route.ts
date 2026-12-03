import { admin, body, fail, getCtx, hydrateContent, isUuid, json, requireUser, str } from '@/lib/m/api';
import { getVideoStatus } from '@/lib/m/providers/media';

export const runtime = 'nodejs';
type P = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: P) {
  const { id } = await params; if (!isUuid(id)) return fail('Not found.', 404);
  const ctx = await getCtx();
  const { data } = await ctx.sb.from('content').select('*').eq('id', id).maybeSingle();
  if (!data) return fail('This content is unavailable.', 404);
  // Refresh Cloudflare processing state lazily.
  if (data.status === 'processing') {
    const { data: ms } = await ctx.sb.from('content_media').select('*').eq('content_id', id).eq('provider', 'cloudflare_stream');
    const a = admin(); let allReady = !!ms?.length;
    for (const m of ms ?? []) {
      const s = await getVideoStatus(m.provider_asset_id);
      if (s.status === 'ready') { await a.from('content_media').update({ processing_status: 'ready', playback_url: s.hls ?? null }).eq('id', m.id); if (!data.thumbnail_url && s.thumbnail) { await a.from('content').update({ thumbnail_url: s.thumbnail, duration_seconds: s.duration ?? data.duration_seconds }).eq('id', id); } }
      else if (s.status === 'failed') { await a.from('content_media').update({ processing_status: 'failed' }).eq('id', m.id); await a.from('content').update({ status: 'failed' }).eq('id', id); allReady = false; }
      else allReady = false;
    }
    if (allReady) await a.from('content').update({ status: 'published' }).eq('id', id);
    const { data: fresh } = await ctx.sb.from('content').select('*').eq('id', id).maybeSingle();
    if (fresh) return json((await hydrateContent(ctx, [fresh]))[0]);
  }
  return json((await hydrateContent(ctx, [data]))[0]);
}

export async function PATCH(req: Request, { params }: P) {
  const { id } = await params; const r = await requireUser(); if ('res' in r) return r.res;
  const b = await body<any>(req); const patch: Record<string, unknown> = {};
  if ('title' in b) patch.title = str(b.title, 150) || null;
  if ('body' in b) patch.body = str(b.body, 5000) || null;
  if ('category' in b) patch.category = str(b.category, 40) || null;
  if ('thumbnail_url' in b) patch.thumbnail_url = str(b.thumbnail_url, 600) || null;
  if ('comments_enabled' in b) patch.comments_enabled = !!b.comments_enabled;
  if (['public', 'unlisted', 'private', 'followers'].includes(b.visibility)) patch.visibility = b.visibility;
  if (Array.isArray(b.tags)) patch.tags = b.tags.map((t: unknown) => str(t, 30).toLowerCase().replace(/[^a-z0-9_]/g, '')).filter(Boolean).slice(0, 15);
  if (!Object.keys(patch).length) return fail('Nothing to update.');
  const { data, error } = await r.ctx.sb.from('content').update(patch).eq('id', id).eq('author_id', r.ctx.user.id).select('id').maybeSingle();
  if (error || !data) return fail('Could not update (not yours, or not found).', 403);
  return json({ ok: true });
}

export async function DELETE(_: Request, { params }: P) {
  const { id } = await params; const r = await requireUser(); if ('res' in r) return r.res;
  const { data: media } = await r.ctx.sb.from('content_media').select('bucket, storage_path').eq('content_id', id).eq('owner_id', r.ctx.user.id);
  const { data, error } = await r.ctx.sb.from('content').delete().eq('id', id).eq('author_id', r.ctx.user.id).select('id').maybeSingle();
  if (error || !data) return fail('Could not delete (not yours, or not found).', 403);
  try { const a = admin(); for (const m of media ?? []) if (m.bucket && m.storage_path) await a.storage.from(m.bucket).remove([m.storage_path]); } catch { /* storage cleanup is best-effort */ }
  return json({ ok: true });
}
