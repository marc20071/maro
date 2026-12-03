import { body, fail, getCtx, json, page, requireUser, str } from '@/lib/m/api';
export const runtime = 'nodejs';
export async function GET(req: Request) {
  const { sb, user } = await getCtx(); const u = new URL(req.url); const { limit, offset, next } = page(u, 24, 50);
  const scope = u.searchParams.get('scope') || 'public';
  let q = sb.from('playlists').select('*');
  if (scope === 'mine') { if (!user) return fail('Sign in.', 401); q = q.eq('owner_id', user.id); }
  else if (scope === 'followed') { if (!user) return json({ items: [], nextCursor: null }); const { data: f } = await sb.from('playlist_follows').select('playlist_id').eq('user_id', user.id); const ids = (f ?? []).map((x: any) => x.playlist_id); if (!ids.length) return json({ items: [], nextCursor: null }); q = q.in('id', ids); }
  else q = q.eq('is_public', true);
  const { data } = await q.order('followers_count', { ascending: false }).order('created_at', { ascending: false }).range(offset, offset + limit - 1);
  const rows = data ?? []; const oids = [...new Set(rows.map((p: any) => p.owner_id))];
  const { data: ow } = oids.length ? await sb.from('public_profiles').select('id, username, display_name').in('id', oids) : { data: [] as any[] };
  const O = new Map((ow ?? []).map((o: any) => [o.id, o]));
  return json({ items: rows.map((p: any) => ({ ...p, owner: O.get(p.owner_id) ?? null })), nextCursor: next(rows.length) });
}
export async function POST(req: Request) {
  const r = await requireUser(); if ('res' in r) return r.res; const b = await body<any>(req);
  const name = str(b.name, 100); if (!name) return fail('Name your playlist.');
  const { data, error } = await r.ctx.sb.from('playlists').insert({ owner_id: r.ctx.user.id, name, description: str(b.description, 500) || null, cover_url: str(b.cover_url, 600) || null, is_public: b.is_public !== false }).select('*').single();
  return error ? fail('Could not create playlist.', 400) : json(data, 201);
}
