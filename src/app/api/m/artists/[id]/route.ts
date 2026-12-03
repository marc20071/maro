import { body, fail, getCtx, isUuid, json, requireUser } from '@/lib/m/api';
export const runtime = 'nodejs';
type P = { params: Promise<{ id: string }> };
export async function GET(_: Request, { params }: P) {
  const { id } = await params; if (!isUuid(id)) return fail('Not found.', 404); const { sb, user } = await getCtx();
  const { data: a } = await sb.from('artists').select('*').eq('id', id).maybeSingle(); if (!a) return fail('Artist not found.', 404);
  const [tracks, albums, f] = await Promise.all([
    sb.from('music_tracks').select('*, artist:artists(id, name, image_url), album:albums(id, title, cover_url)').eq('artist_id', id).eq('status', 'published').order('plays_count', { ascending: false }).limit(50),
    sb.from('albums').select('*').eq('artist_id', id).eq('status', 'published').order('release_date', { ascending: false }),
    user ? sb.from('artist_follows').select('artist_id').eq('artist_id', id).eq('user_id', user.id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  return json({ ...a, tracks: tracks.data ?? [], albums: albums.data ?? [], following: !!f.data, mine: user?.id === a.owner_id });
}
export async function POST(req: Request, { params }: P) { // follow/unfollow {on}
  const { id } = await params; const r = await requireUser(); if ('res' in r) return r.res; const b = await body<{ on?: boolean }>(req);
  const q = b.on === false ? r.ctx.sb.from('artist_follows').delete().eq('artist_id', id).eq('user_id', r.ctx.user.id) : r.ctx.sb.from('artist_follows').upsert({ artist_id: id, user_id: r.ctx.user.id }, { ignoreDuplicates: true });
  const { error } = await q; return error ? fail('Failed.', 400) : json({ ok: true });
}
