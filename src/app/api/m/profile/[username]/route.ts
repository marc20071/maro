import { fail, getCtx, json } from '@/lib/m/api';
export const runtime = 'nodejs';
export async function GET(_: Request, { params }: { params: Promise<{ username: string }> }) {
  const { username } = await params; const { sb, user } = await getCtx();
  const { data: p } = await sb.from('public_profiles').select('*').ilike('username', username.replace(/[%_]/g, '')).maybeSingle();
  if (!p) return fail('Profile not found.', 404);
  const [following, blocked, counts, rel] = await Promise.all([
    user ? sb.from('follows').select('followee_id').eq('follower_id', user.id).eq('followee_id', p.id).maybeSingle() : Promise.resolve({ data: null }),
    user ? sb.from('user_relations').select('kind').eq('user_id', user.id).eq('target_id', p.id) : Promise.resolve({ data: [] as any[] }),
    Promise.all(['post', 'video', 'short'].map((k) => sb.from('content').select('*', { count: 'exact', head: true }).eq('author_id', p.id).eq('kind', k).eq('visibility', 'public').eq('status', 'published'))),
    sb.from('artists').select('id, name').eq('owner_id', p.id).maybeSingle(),
  ]);
  const isMe = user?.id === p.id;
  const locked = p.is_private && !isMe && !following.data;
  return json({ profile: p, viewer: { me: isMe, following: !!following.data, relations: (blocked.data ?? []).map((x: any) => x.kind) }, locked, counts: { posts: counts[0].count ?? 0, videos: counts[1].count ?? 0, shorts: counts[2].count ?? 0 }, artist: rel.data ?? null });
}
