import { admin, body, fail, getCtx, hydrateContent, json, rateLimit, requireUser, str, getSetting, isUuid } from '@/lib/m/api';
import { runCopyrightScan } from '@/lib/m/copyrightRun';

export const runtime = 'nodejs';
const VIS = ['public', 'unlisted', 'private', 'followers'];

export async function POST(req: Request) {
  const r = await requireUser(); if ('res' in r) return r.res;
  const { sb, user } = r.ctx;
  if (!rateLimit(`post:${user.id}`, 20, 60_000)) return fail('You are posting too fast.', 429);
  const b = await body<any>(req);
  const kind = b.kind;
  if (!['post', 'video', 'short'].includes(kind)) return fail('Invalid content type.');
  const media: any[] = Array.isArray(b.media) ? b.media.slice(0, 10) : [];
  const text = str(b.body, 5000); const title = str(b.title, 150);
  if (kind === 'post' && !text && !media.length && !b.link_url) return fail('Write something or add media.');
  if (kind !== 'post' && !media.length) return fail('Upload a video file first.');
  if (kind !== 'post' && !title) return fail('Add a title.');
  if (kind === 'video' || kind === 'short') { if (b.ownership_declared !== true) return fail('You must confirm you own or have the rights to this content.'); }
  const limits = await getSetting<any>('limits', { max_short_seconds: 180 });
  const duration = Number.isFinite(Number(b.duration_seconds)) ? Math.round(Number(b.duration_seconds)) : null;
  if (kind === 'short' && duration && duration > (limits.max_short_seconds ?? 180)) return fail(`Shorts can be at most ${limits.max_short_seconds ?? 180} seconds. Upload it as a Video instead.`);
  let link: string | null = null;
  if (b.link_url) { try { const l = new URL(String(b.link_url)); if (!/^https?:$/.test(l.protocol)) throw 0; link = l.toString().slice(0, 500); } catch { return fail('That link is not a valid web address.'); } }
  for (const m of media) { if (typeof m.path === 'string' && m.provider !== 'cloudflare_stream' && !m.path.startsWith(user.id + '/')) return fail('Invalid media reference.', 403); }
  const tags = (Array.isArray(b.tags) ? b.tags : []).map((t: unknown) => str(t, 30).toLowerCase().replace(/[^a-z0-9_]/g, '')).filter(Boolean).slice(0, 15);
  const hasStream = media.some((m) => m.provider === 'cloudflare_stream');
  const row = {
    author_id: user.id, kind, title: title || null, body: text || null, link_url: link, category: str(b.category, 40) || null, tags,
    visibility: VIS.includes(b.visibility) ? b.visibility : 'public', audience: ['general', 'made_for_kids', 'adults'].includes(b.audience) ? b.audience : 'general',
    comments_enabled: b.comments_enabled !== false, thumbnail_url: str(b.thumbnail_url, 600) || null, duration_seconds: duration,
    music_track_id: isUuid(b.music_track_id) ? b.music_track_id : null, status: hasStream ? 'processing' : 'published', copyright_status: 'pending',
  };
  const { data: c, error } = await sb.from('content').insert(row).select('*').single();
  if (error || !c) return fail('Could not publish: ' + (error?.message ?? 'unknown error'), 400);
  const a = admin();
  const rows = media.map((m, i) => {
    const isStream = m.provider === 'cloudflare_stream';
    const publicUrl = !isStream && m.bucket && m.path ? a.storage.from(String(m.bucket)).getPublicUrl(String(m.path)).data.publicUrl : null;
    return { content_id: c.id, owner_id: user.id, position: i, media_type: m.type === 'video' ? 'video' : 'image', provider: isStream ? 'cloudflare_stream' : 'supabase', bucket: isStream ? null : str(m.bucket, 40), storage_path: isStream ? null : str(m.path, 300), public_url: publicUrl, provider_asset_id: isStream ? str(m.assetId, 100) : null, mime_type: str(m.mime, 100), size_bytes: Number(m.size) || null, processing_status: isStream ? 'processing' : 'ready' };
  });
  if (rows.length) { const { error: me } = await sb.from('content_media').insert(rows); if (me) { await sb.from('content').delete().eq('id', c.id); return fail('Could not save media: ' + me.message, 400); } }
  if (tags.length && row.visibility === 'public') { for (const t of tags) { const { data: h } = await a.from('hashtag_trends').select('uses').eq('tag', t).maybeSingle(); await a.from('hashtag_trends').upsert({ tag: t, uses: (h?.uses ?? 0) + 1, updated_at: new Date().toISOString() }); } }
  if (kind !== 'post') {
    const url = rows.find((m) => m.media_type === 'video')?.public_url ?? null;
    try { await runCopyrightScan({ type: 'content', id: c.id, mediaUrl: url, kind: 'video', title }); } catch (e) { console.error('[copyright]', e); }
  }
  return json({ id: c.id, status: c.status }, 201);
}

export async function GET(req: Request) { // creator's own content list (all statuses/visibilities)
  const r = await requireUser(); if ('res' in r) return r.res;
  const ctx = r.ctx; const kind = new URL(req.url).searchParams.get('kind');
  let q = ctx.sb.from('content').select('*').eq('author_id', ctx.user.id).order('created_at', { ascending: false }).limit(100);
  if (kind) q = q.eq('kind', kind);
  const { data } = await q;
  return json({ items: await hydrateContent(ctx, data ?? []) });
}
