import { getCtx, hydrateContent, json, page, scoreContent, str } from '@/lib/m/api';

export const runtime = 'nodejs';

// tab: recommended | following | trending | new ; kind: post | video | short | all ; q: search ; category ; author ; saved/liked/reposts (own)
export async function GET(req: Request) {
  const ctx = await getCtx(); const { sb, user } = ctx;
  const u = new URL(req.url); const pg = page(u); const { limit, next } = pg;
  const tab = u.searchParams.get('tab') || 'recommended';
  const kind = u.searchParams.get('kind') || 'all';
  const category = str(u.searchParams.get('category'), 40);
  const author = u.searchParams.get('author');
  const list = u.searchParams.get('list'); // saved | liked | reposts
  const exclude = (u.searchParams.get('exclude') || '').split(',').filter((x) => /^[0-9a-f-]{36}$/i.test(x)).slice(0, 100);
  // When the client sends an exclusion list it is paging by "what it has seen", so offsets restart at 0.
  const offset = exclude.length ? 0 : pg.offset;

  const base = () => {
    let q = sb.from('content').select('*').eq('status', 'published').neq('copyright_status', 'removed');
    if (kind !== 'all') q = q.eq('kind', kind);
    if (category) q = q.eq('category', category);
    if (author) q = q.eq('author_id', author);
    if (exclude.length) q = q.not('id', 'in', `(${exclude.join(',')})`);
    return q;
  };
  if (list && user) {
    const t = list === 'saved' ? 'content_saves' : list === 'liked' ? 'content_likes' : 'content_reposts';
    const uid = u.searchParams.get('user') || user.id;
    if (list === 'liked' && uid !== user.id) { const { data: p } = await sb.from('public_profiles').select('id').eq('id', uid).maybeSingle(); const { data: pr } = await sb.from('profiles').select('show_likes').eq('id', uid).maybeSingle(); if (!p || !pr?.show_likes) return json({ items: [], nextCursor: null }); }
    if (list === 'saved' && uid !== user.id) return json({ items: [], nextCursor: null });
    const { data: ids } = await sb.from(t).select('content_id').eq('user_id', uid).order('created_at', { ascending: false }).range(offset, offset + limit - 1);
    const cids = (ids ?? []).map((x: any) => x.content_id);
    if (!cids.length) return json({ items: [], nextCursor: null });
    const { data } = await sb.from('content').select('*').in('id', cids).eq('status', 'published');
    const order = new Map(cids.map((id: string, i: number) => [id, i]));
    return json({ items: await hydrateContent(ctx, (data ?? []).sort((a: any, b: any) => (order.get(a.id)! - order.get(b.id)!))), nextCursor: next(cids.length) });
  }
  if (author) {
    const { data } = await base().eq('visibility', 'public').order('created_at', { ascending: false }).range(offset, offset + limit - 1);
    return json({ items: await hydrateContent(ctx, data ?? []), nextCursor: next(data?.length ?? 0) });
  }
  if (tab === 'following') {
    if (!user) return json({ items: [], nextCursor: null, needsLogin: true });
    const { data: f } = await sb.from('follows').select('followee_id').eq('follower_id', user.id).limit(1000);
    const ids = (f ?? []).map((x: any) => x.followee_id);
    if (!ids.length) return json({ items: [], nextCursor: null });
    const { data } = await base().in('author_id', ids).in('visibility', ['public', 'followers']).order('created_at', { ascending: false }).range(offset, offset + limit - 1);
    return json({ items: await hydrateContent(ctx, data ?? []), nextCursor: next(data?.length ?? 0) });
  }
  if (tab === 'new') {
    const { data } = await base().eq('visibility', 'public').order('created_at', { ascending: false }).range(offset, offset + limit - 1);
    return json({ items: await hydrateContent(ctx, data ?? []), nextCursor: next(data?.length ?? 0) });
  }
  if (tab === 'trending') {
    const since = new Date(Date.now() - 7 * 864e5).toISOString();
    const { data } = await base().eq('visibility', 'public').gte('created_at', since).order('likes_count', { ascending: false }).order('views_count', { ascending: false }).range(offset, offset + limit - 1);
    return json({ items: await hydrateContent(ctx, data ?? []), nextCursor: next(data?.length ?? 0) });
  }
  // recommended: score a recent candidate window; paginate the ranked list (stable within a short time window)
  const window = Math.min(offset + limit + 100, 400);
  const { data: cands } = await base().eq('visibility', 'public').order('created_at', { ascending: false }).limit(window);
  const following = new Set<string>(); const prefs = new Map<string, number>();
  if (user) {
    const [{ data: f }, { data: liked }] = await Promise.all([
      sb.from('follows').select('followee_id').eq('follower_id', user.id).limit(1000),
      sb.from('content_likes').select('content_id').eq('user_id', user.id).order('created_at', { ascending: false }).limit(50),
    ]);
    (f ?? []).forEach((x: any) => following.add(x.followee_id));
    if (liked?.length) { const { data: lc } = await sb.from('content').select('category').in('id', liked.map((x: any) => x.content_id)); (lc ?? []).forEach((c: any) => c.category && prefs.set(c.category, (prefs.get(c.category) ?? 0) + 1)); }
  }
  const now = Date.now();
  const ranked = (cands ?? []).map((r: any) => ({ r, s: scoreContent(r, { following, prefs, now }) })).sort((a, b) => b.s - a.s).map((x) => x.r);
  const slice = ranked.slice(offset, offset + limit);
  return json({ items: await hydrateContent(ctx, slice), nextCursor: slice.length === limit ? String(offset + limit) : null });
}
