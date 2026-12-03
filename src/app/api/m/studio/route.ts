import { fail, json, requireUser } from '@/lib/m/api';
export const runtime = 'nodejs';

// Creator analytics from real stored data only. Nothing here is estimated or fabricated.
export async function GET(req: Request) {
  const r = await requireUser(); if ('res' in r) return r.res; const { sb, user } = r.ctx;
  const days = Math.min(Math.max(parseInt(new URL(req.url).searchParams.get('days') || '28') || 28, 1), 365); const since = new Date(Date.now() - days * 864e5).toISOString();
  const [{ data: me }, { data: items }, { data: artist }] = await Promise.all([
    sb.from('profiles').select('followers_count, following_count').eq('id', user.id).maybeSingle(),
    sb.from('content').select('id, kind, title, thumbnail_url, status, visibility, copyright_status, views_count, likes_count, comments_count, shares_count, reposts_count, saves_count, watch_seconds_total, completions_count, duration_seconds, created_at').eq('author_id', user.id).order('created_at', { ascending: false }).limit(500),
    sb.from('artists').select('id, plays_count, followers_count').eq('owner_id', user.id).maybeSingle(),
  ]);
  const rows = items ?? []; const sum = (k: string, f?: (r: any) => boolean) => rows.filter(f ?? (() => true)).reduce((s: number, r: any) => s + Number(r[k] || 0), 0);
  const kinds = ['post', 'video', 'short'].map((k) => { const f = (r: any) => r.kind === k; const views = sum('views_count', f); return { kind: k, count: rows.filter(f).length, views, likes: sum('likes_count', f), comments: sum('comments_count', f), shares: sum('shares_count', f), reposts: sum('reposts_count', f), watchSeconds: sum('watch_seconds_total', f), avgWatchSeconds: views ? Math.round(sum('watch_seconds_total', f) / views) : 0, completionRate: views ? +(sum('completions_count', f) / views).toFixed(3) : 0 }; });
  const ids = rows.map((x: any) => x.id);
  const [{ data: gained }, { data: dayViews }, { data: tracks }] = await Promise.all([
    sb.from('follows').select('created_at').eq('followee_id', user.id).gte('created_at', since),
    ids.length ? sb.from('content_views').select('created_at, content_id').in('content_id', ids.slice(0, 200)).eq('is_valid', true).gte('created_at', since).limit(20000) : Promise.resolve({ data: [] as any[] }),
    artist ? sb.from('music_tracks').select('id, title, plays_count, likes_count, copyright_status, status, created_at').eq('artist_id', artist.id).order('plays_count', { ascending: false }) : Promise.resolve({ data: [] as any[] }),
  ]);
  const series = new Map<string, number>(); (dayViews ?? []).forEach((v: any) => { const d = String(v.created_at).slice(0, 10); series.set(d, (series.get(d) ?? 0) + 1); });
  const uniqueViewers = ids.length ? new Set((dayViews ?? []).map((v: any) => v.content_id)).size : 0; void uniqueViewers;
  const { data: stories } = await sb.from('stories').select('id, story_type, views_count, expires_at, created_at').eq('author_id', user.id).gt('expires_at', new Date().toISOString());
  return json({ days, followers: me?.followers_count ?? 0, followersGained: gained?.length ?? 0, totals: { views: sum('views_count'), likes: sum('likes_count'), comments: sum('comments_count'), shares: sum('shares_count'), reposts: sum('reposts_count'), saves: sum('saves_count') }, kinds, viewsByDay: [...series.entries()].sort().map(([day, views]) => ({ day, views })), music: { plays: artist?.plays_count ?? 0, tracks: tracks ?? [] }, activeStories: stories ?? [], content: rows, copyrightFlagged: rows.filter((x: any) => ['potential_match', 'claim_submitted', 'restricted', 'removed', 'disputed'].includes(x.copyright_status)).length });
}
