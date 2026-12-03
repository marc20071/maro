import { admin, body, fail, getCtx, isUuid, json, page, rateLimit, requireUser, str } from '@/lib/m/api';
import { runCopyrightScan } from '@/lib/m/copyrightRun';
export const runtime = 'nodejs';

const SEL = '*, artist:artists(id, name, image_url, owner_id), album:albums(id, title, cover_url)';

// section: trending | new | popular | recent | liked | mine ; genre ; artist ; album
export async function GET(req: Request) {
  const { sb, user } = await getCtx(); const u = new URL(req.url); const { limit, offset, next } = page(u, 24, 50);
  const section = u.searchParams.get('section') || 'popular'; const genre = str(u.searchParams.get('genre'), 40);
  const artist = u.searchParams.get('artist'); const album = u.searchParams.get('album');
  if (section === 'genres') { const { data } = await sb.from('music_tracks').select('genre').eq('status', 'published').not('genre', 'is', null).limit(1000); const m = new Map<string, number>(); (data ?? []).forEach((x: any) => m.set(x.genre, (m.get(x.genre) ?? 0) + 1)); return json({ genres: [...m.entries()].sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, count })) }); }
  if (section === 'recent') {
    if (!user) return json({ items: [], nextCursor: null });
    const { data: pl } = await sb.from('music_plays').select('track_id, created_at').eq('user_id', user.id).order('created_at', { ascending: false }).limit(60);
    const ids = [...new Set((pl ?? []).map((x: any) => x.track_id))].slice(0, limit);
    if (!ids.length) return json({ items: [], nextCursor: null });
    const { data } = await sb.from('music_tracks').select(SEL).in('id', ids);
    const o = new Map(ids.map((id, i) => [id, i])); return json({ items: await withLiked(sb, user, (data ?? []).sort((a: any, b: any) => o.get(a.id)! - o.get(b.id)!)), nextCursor: null });
  }
  if (section === 'liked') {
    if (!user) return json({ items: [], nextCursor: null });
    const { data: l } = await sb.from('music_likes').select('track_id').eq('user_id', user.id).order('created_at', { ascending: false }).range(offset, offset + limit - 1);
    const ids = (l ?? []).map((x: any) => x.track_id); if (!ids.length) return json({ items: [], nextCursor: null });
    const { data } = await sb.from('music_tracks').select(SEL).in('id', ids); return json({ items: await withLiked(sb, user, data ?? []), nextCursor: next(ids.length) });
  }
  let q = sb.from('music_tracks').select(SEL).eq('status', 'published');
  if (section === 'mine') { if (!user) return fail('Sign in.', 401); q = sb.from('music_tracks').select(SEL).eq('owner_id', user.id); }
  if (genre) q = q.eq('genre', genre); if (isUuid(artist)) q = q.eq('artist_id', artist); if (isUuid(album)) q = q.eq('album_id', album);
  if (section === 'new') q = q.order('release_date', { ascending: false }).order('created_at', { ascending: false });
  else if (section === 'trending') { q = q.gte('created_at', new Date(Date.now() - 30 * 864e5).toISOString()).order('plays_count', { ascending: false }).order('likes_count', { ascending: false }); }
  else q = q.order('plays_count', { ascending: false }).order('likes_count', { ascending: false }).order('created_at', { ascending: false });
  const { data } = await q.range(offset, offset + limit - 1);
  return json({ items: await withLiked(sb, user, data ?? []), nextCursor: next(data?.length ?? 0) });
}
async function withLiked(sb: any, user: any, rows: any[]) {
  if (!user || !rows.length) return rows.map((r) => ({ ...r, liked: false }));
  const { data } = await sb.from('music_likes').select('track_id').eq('user_id', user.id).in('track_id', rows.map((r) => r.id));
  const L = new Set((data ?? []).map((x: any) => x.track_id)); return rows.map((r) => ({ ...r, liked: L.has(r.id) }));
}

export async function POST(req: Request) { // publish a track (uploader becomes/uses their artist profile)
  const r = await requireUser(); if ('res' in r) return r.res; const { sb, user } = r.ctx;
  if (!rateLimit(`trk:${user.id}`, 10, 60_000)) return fail('Too many uploads.', 429);
  const b = await body<any>(req);
  const title = str(b.title, 150); if (!title) return fail('Track title is required.');
  if (b.ownership_declared !== true || b.copyright_declared !== true) return fail('You must declare ownership and copyright of this track.');
  if (typeof b.path !== 'string' || !b.path.startsWith(user.id + '/')) return fail('Upload the audio file first.');
  const a = admin();
  let { data: artist } = await sb.from('artists').select('id').eq('owner_id', user.id).maybeSingle();
  if (!artist) {
    const name = str(b.artist_name, 80); if (!name) return fail('Enter an artist name.');
    const { data: created, error } = await sb.from('artists').insert({ owner_id: user.id, name, slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) + '-' + Math.random().toString(36).slice(2, 6), bio: str(b.artist_bio, 600) || null }).select('id').single();
    if (error) return fail('Could not create artist profile.', 400); artist = created;
    await a.from('profiles').update({ is_creator: true }).eq('id', user.id);
  }
  let albumId: string | null = null;
  if (str(b.album, 120)) {
    const { data: ex } = await sb.from('albums').select('id').eq('artist_id', artist!.id).ilike('title', str(b.album, 120)).maybeSingle();
    if (ex) albumId = ex.id; else { const { data: al } = await sb.from('albums').insert({ artist_id: artist!.id, owner_id: user.id, title: str(b.album, 120), album_type: ['album', 'single', 'ep'].includes(b.album_type) ? b.album_type : 'album', cover_url: str(b.cover_url, 600) || null, genre: str(b.genre, 40) || null }).select('id').single(); albumId = al?.id ?? null; }
  }
  const publicUrl = a.storage.from('music').getPublicUrl(b.path).data.publicUrl;
  const { data: t, error } = await sb.from('music_tracks').insert({
    owner_id: user.id, artist_id: artist!.id, album_id: albumId, title, genre: str(b.genre, 40) || null, description: str(b.description, 2000) || null, lyrics: str(b.lyrics, 20000) || null,
    release_date: /^\d{4}-\d{2}-\d{2}$/.test(b.release_date ?? '') ? b.release_date : new Date().toISOString().slice(0, 10), explicit: !!b.explicit, cover_url: str(b.cover_url, 600) || null,
    bucket: 'music', storage_path: b.path, mime_type: str(b.mime, 60), size_bytes: Number(b.size) || null, duration_seconds: Math.round(Number(b.duration_seconds)) || null,
    downloadable: !!b.downloadable, ownership_declared: true, copyright_declared: true, status: 'published', copyright_status: 'pending',
  }).select('*').single();
  if (error || !t) return fail('Could not publish track: ' + (error?.message ?? ''), 400);
  try { await runCopyrightScan({ type: 'track', id: t.id, mediaUrl: publicUrl, kind: 'audio', title }); } catch (e) { console.error('[copyright]', e); }
  return json({ id: t.id }, 201);
}
