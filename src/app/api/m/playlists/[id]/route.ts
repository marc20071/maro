import { body, fail, getCtx, isUuid, json, requireUser, str } from '@/lib/m/api';
export const runtime = 'nodejs';
type P = { params: Promise<{ id: string }> };
export async function GET(_: Request, { params }: P) {
  const { id } = await params; if (!isUuid(id)) return fail('Not found.', 404); const { sb, user } = await getCtx();
  const { data: p } = await sb.from('playlists').select('*').eq('id', id).maybeSingle(); if (!p) return fail('Playlist not found.', 404);
  const { data: pt } = await sb.from('playlist_tracks').select('track_id, position').eq('playlist_id', id).order('position');
  const ids = (pt ?? []).map((x: any) => x.track_id);
  const { data: tr } = ids.length ? await sb.from('music_tracks').select('*, artist:artists(id, name, image_url)').in('id', ids) : { data: [] as any[] };
  const T = new Map((tr ?? []).map((t: any) => [t.id, t]));
  const [{ data: owner }, f] = await Promise.all([sb.from('public_profiles').select('username, display_name').eq('id', p.owner_id).maybeSingle(), user ? sb.from('playlist_follows').select('playlist_id').eq('user_id', user.id).eq('playlist_id', id).maybeSingle() : Promise.resolve({ data: null })]);
  return json({ ...p, owner, mine: user?.id === p.owner_id, following: !!f.data, tracks: ids.map((i: string) => T.get(i)).filter(Boolean) });
}
// PATCH: {name?, description?, cover_url?, is_public?, add?:trackId, remove?:trackId, order?:[trackId...], follow?:boolean}
export async function PATCH(req: Request, { params }: P) {
  const { id } = await params; const r = await requireUser(); if ('res' in r) return r.res; const { sb, user } = r.ctx; const b = await body<any>(req);
  if (typeof b.follow === 'boolean') { const q = b.follow ? sb.from('playlist_follows').upsert({ playlist_id: id, user_id: user.id }, { ignoreDuplicates: true }) : sb.from('playlist_follows').delete().eq('playlist_id', id).eq('user_id', user.id); const { error } = await q; return error ? fail('Failed.', 400) : json({ ok: true }); }
  const patch: any = {}; if ('name' in b) { const n = str(b.name, 100); if (!n) return fail('Name required.'); patch.name = n; } if ('description' in b) patch.description = str(b.description, 500) || null; if ('cover_url' in b) patch.cover_url = str(b.cover_url, 600) || null; if ('is_public' in b) patch.is_public = !!b.is_public;
  if (Object.keys(patch).length) { patch.updated_at = new Date().toISOString(); const { data, error } = await sb.from('playlists').update(patch).eq('id', id).eq('owner_id', user.id).select('id').maybeSingle(); if (error || !data) return fail('Not allowed.', 403); }
  if (isUuid(b.add)) { const { count } = await sb.from('playlist_tracks').select('*', { count: 'exact', head: true }).eq('playlist_id', id); const { error } = await sb.from('playlist_tracks').upsert({ playlist_id: id, track_id: b.add, position: count ?? 0 }, { ignoreDuplicates: true }); if (error) return fail('Could not add that track.', 403); }
  if (isUuid(b.remove)) await sb.from('playlist_tracks').delete().eq('playlist_id', id).eq('track_id', b.remove);
  if (Array.isArray(b.order)) { const ids = b.order.filter(isUuid).slice(0, 500); for (let i = 0; i < ids.length; i++) await sb.from('playlist_tracks').update({ position: i }).eq('playlist_id', id).eq('track_id', ids[i]); }
  return json({ ok: true });
}
export async function DELETE(_: Request, { params }: P) {
  const { id } = await params; const r = await requireUser(); if ('res' in r) return r.res;
  const { data, error } = await r.ctx.sb.from('playlists').delete().eq('id', id).eq('owner_id', r.ctx.user.id).select('id').maybeSingle();
  return error || !data ? fail('Not allowed.', 403) : json({ ok: true });
}
