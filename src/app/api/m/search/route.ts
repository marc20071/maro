import { getCtx, json, page, str } from '@/lib/m/api';
export const runtime = 'nodejs';
const esc = (s: string) => s.replace(/[%_,()]/g, ' ').trim();

// tab: all | users | posts | videos | shorts | music | artists | albums | playlists. Also ?trending=1 for trending searches/hashtags.
export async function GET(req: Request) {
  const { sb, user } = await getCtx(); const u = new URL(req.url); const { limit, offset, next } = page(u, 12, 30);
  if (u.searchParams.get('trending')) {
    const [{ data: tags }, { data: hist }] = await Promise.all([sb.from('hashtag_trends').select('tag, uses').order('uses', { ascending: false }).limit(10), user ? sb.from('search_history').select('query').eq('user_id', user.id).order('created_at', { ascending: false }).limit(30) : Promise.resolve({ data: [] as any[] })]);
    const seen = new Set<string>(); const recent = (hist ?? []).map((h: any) => h.query).filter((q: string) => !seen.has(q) && seen.add(q)).slice(0, 8);
    return json({ trending: (tags ?? []).map((t: any) => t.tag), recent });
  }
  const q = esc(str(u.searchParams.get('q'), 80)); const tab = u.searchParams.get('tab') || 'all';
  if (q.length < 2) return json({ users: [], posts: [], videos: [], shorts: [], tracks: [], artists: [], albums: [], playlists: [], nextCursor: null });
  if (user && offset === 0) sb.from('search_history').insert({ user_id: user.id, query: q }).then(() => null, () => null);
  const like = `%${q}%`; const n = tab === 'all' ? 6 : limit; const o = tab === 'all' ? 0 : offset; const want = (t: string) => tab === 'all' || tab === t;
  const contentQ = (kind: string) => sb.from('content').select('id, kind, title, body, thumbnail_url, author_id, views_count, likes_count, duration_seconds, created_at').eq('kind', kind).eq('status', 'published').eq('visibility', 'public').or(`title.ilike.${like},body.ilike.${like},tags.cs.{${q.toLowerCase().replace(/^#/, '').replace(/\s+/g, '')}}`).order('likes_count', { ascending: false }).range(o, o + n - 1);
  const [users, posts, videos, shorts, tracks, artists, albums, playlists] = await Promise.all([
    want('users') ? sb.from('public_profiles').select('id, username, display_name, avatar_url, followers_count, is_creator').or(`username.ilike.${like},display_name.ilike.${like}`).order('followers_count', { ascending: false }).range(o, o + n - 1) : { data: [] },
    want('posts') ? contentQ('post') : { data: [] }, want('videos') ? contentQ('video') : { data: [] }, want('shorts') ? contentQ('short') : { data: [] },
    want('music') ? sb.from('music_tracks').select('*, artist:artists(id, name, image_url)').eq('status', 'published').or(`title.ilike.${like},genre.ilike.${like}`).order('plays_count', { ascending: false }).range(o, o + n - 1) : { data: [] },
    want('artists') ? sb.from('artists').select('id, name, image_url, followers_count').ilike('name', like).range(o, o + n - 1) : { data: [] },
    want('albums') ? sb.from('albums').select('id, title, cover_url, artist_id').eq('status', 'published').ilike('title', like).range(o, o + n - 1) : { data: [] },
    want('playlists') ? sb.from('playlists').select('id, name, cover_url, followers_count').eq('is_public', true).ilike('name', like).range(o, o + n - 1) : { data: [] },
  ]);
  const content = [...(posts.data ?? []), ...(videos.data ?? []), ...(shorts.data ?? [])];
  const aids = [...new Set(content.map((c: any) => c.author_id))];
  const { data: au } = aids.length ? await sb.from('public_profiles').select('id, username, display_name, avatar_url').in('id', aids) : { data: [] as any[] };
  const A = new Map((au ?? []).map((a: any) => [a.id, a])); const att = (rows: any[] | null) => (rows ?? []).map((c: any) => ({ ...c, author: A.get(c.author_id) ?? null }));
  const total = tab === 'all' ? 0 : [users, posts, videos, shorts, tracks, artists, albums, playlists].reduce((s, x: any) => s + (x.data?.length ?? 0), 0);
  return json({ users: users.data ?? [], posts: att(posts.data), videos: att(videos.data), shorts: att(shorts.data), tracks: tracks.data ?? [], artists: artists.data ?? [], albums: albums.data ?? [], playlists: playlists.data ?? [], nextCursor: next(total) });
}
