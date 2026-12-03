import { admin, body, fail, getCtx, json, notify, rateLimit, requireUser, str, isUuid } from '@/lib/m/api';
export const runtime = 'nodejs';

// Active stories grouped by author, ordered: me, then people I follow with unseen stories first. RLS (can_view_story) enforces audience, blocks and hidden lists.
export async function GET() {
  const { sb, user } = await getCtx();
  const { data } = await sb.from('stories').select('*, track:music_tracks(id, title, storage_path, cover_url, artist:artists(id, name))').gt('expires_at', new Date().toISOString()).order('created_at', { ascending: true }).limit(300);
  const rows = data ?? []; if (!rows.length) return json({ groups: [] });
  const aids = [...new Set(rows.map((s: any) => s.author_id))];
  const [{ data: au }, { data: seen }, { data: mine }, { data: fol }] = await Promise.all([
    sb.from('public_profiles').select('id, username, display_name, avatar_url').in('id', aids),
    user ? sb.from('story_views').select('story_id').eq('viewer_id', user.id).in('story_id', rows.map((s: any) => s.id)) : Promise.resolve({ data: [] as any[] }),
    Promise.resolve({ data: null }),
    user ? sb.from('follows').select('followee_id').eq('follower_id', user.id) : Promise.resolve({ data: [] as any[] }),
  ]);
  void mine; const A = new Map((au ?? []).map((a: any) => [a.id, a])); const S = new Set((seen ?? []).map((x: any) => x.story_id)); const F = new Set((fol ?? []).map((x: any) => x.followee_id));
  const by = new Map<string, any[]>();
  for (const s of rows) { const l = by.get(s.author_id) ?? []; l.push({ ...s, seen: S.has(s.id) }); by.set(s.author_id, l); }
  const groups = [...by.entries()].map(([id, stories]) => ({ author: A.get(id), stories, unseen: stories.some((s) => !s.seen), mine: user?.id === id, following: F.has(id) })).filter((g) => g.author);
  groups.sort((a, b) => Number(b.mine) - Number(a.mine) || Number(b.unseen && b.following) - Number(a.unseen && a.following) || Number(b.unseen) - Number(a.unseen));
  return json({ groups });
}

export async function POST(req: Request) {
  const r = await requireUser(); if ('res' in r) return r.res; const { sb, user } = r.ctx;
  if (!rateLimit(`story:${user.id}`, 30, 3600_000)) return fail('Story limit reached for this hour.', 429);
  const b = await body<any>(req); const type = b.story_type;
  if (!['text', 'image', 'video'].includes(type)) return fail('Invalid story type.');
  const text = str(b.text_content, 700);
  if (type === 'text' && !text) return fail('Write something for your story.');
  if (type !== 'text' && (typeof b.path !== 'string' || !b.path.startsWith(user.id + '/'))) return fail('Upload media first.');
  const style = typeof b.style === 'object' && b.style ? JSON.parse(JSON.stringify(b.style).slice(0, 2000)) : {};
  const url = type !== 'text' ? admin().storage.from('story-media').getPublicUrl(b.path).data.publicUrl : null;
  const clamp = (v: unknown) => Math.min(Math.max(Number(v) || 0, 0), 1);
  const { data, error } = await sb.from('stories').insert({
    author_id: user.id, story_type: type, text_content: text || null, style, media_bucket: type !== 'text' ? 'story-media' : null, media_path: type !== 'text' ? b.path : null, media_url: url, mime_type: str(b.mime, 60) || null,
    music_track_id: isUuid(b.music_track_id) ? b.music_track_id : null, music_volume: b.music_volume == null ? 1 : clamp(b.music_volume), original_volume: b.original_volume == null ? 1 : clamp(b.original_volume), mute_original: !!b.mute_original,
    audience: ['public', 'followers', 'close_friends'].includes(b.audience) ? b.audience : 'followers',
  }).select('id, expires_at').single();
  return error ? fail('Could not publish story: ' + error.message, 400) : json(data, 201);
}
