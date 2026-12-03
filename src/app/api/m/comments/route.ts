import { body, fail, getCtx, isUuid, json, notify, page, rateLimit, requireUser, str } from '@/lib/m/api';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  const { sb, user } = await getCtx(); const u = new URL(req.url); const { limit, offset, next } = page(u, 20, 50);
  const cid = u.searchParams.get('contentId'); const parent = u.searchParams.get('parent');
  if (!isUuid(cid)) return fail('contentId required.');
  let q = sb.from('comments').select('id, content_id, parent_id, author_id, body, likes_count, created_at').eq('content_id', cid);
  q = parent && isUuid(parent) ? q.eq('parent_id', parent).order('created_at', { ascending: true }) : q.is('parent_id', null).order('created_at', { ascending: false });
  const { data } = await q.range(offset, offset + limit - 1);
  const rows = data ?? [];
  const ids = [...new Set(rows.map((c: any) => c.author_id))];
  const [{ data: authors }, { data: liked }, { data: counts }] = await Promise.all([
    ids.length ? sb.from('public_profiles').select('id, username, display_name, avatar_url').in('id', ids) : Promise.resolve({ data: [] as any[] }),
    user && rows.length ? sb.from('comment_likes').select('comment_id').eq('user_id', user.id).in('comment_id', rows.map((c: any) => c.id)) : Promise.resolve({ data: [] as any[] }),
    !parent && rows.length ? sb.from('comments').select('parent_id').in('parent_id', rows.map((c: any) => c.id)) : Promise.resolve({ data: [] as any[] }),
  ]);
  const A = new Map((authors ?? []).map((a: any) => [a.id, a])); const L = new Set((liked ?? []).map((x: any) => x.comment_id));
  const RC = new Map<string, number>(); (counts ?? []).forEach((x: any) => RC.set(x.parent_id, (RC.get(x.parent_id) ?? 0) + 1));
  return json({ items: rows.map((c: any) => ({ ...c, author: A.get(c.author_id) ?? null, liked: L.has(c.id), replies_count: RC.get(c.id) ?? 0, mine: user?.id === c.author_id })), nextCursor: next(rows.length) });
}

export async function POST(req: Request) {
  const r = await requireUser(); if ('res' in r) return r.res; const { sb, user } = r.ctx;
  if (!rateLimit(`cmt:${user.id}`, 20, 60_000)) return fail('Commenting too fast.', 429);
  const b = await body<any>(req); const text = str(b.body, 2000);
  if (!isUuid(b.contentId) || !text) return fail('Write a comment.');
  if (b.parentId && !isUuid(b.parentId)) return fail('Bad reply target.');
  let parentAuthor: string | null = null;
  if (b.parentId) { const { data: p } = await sb.from('comments').select('author_id, parent_id, content_id').eq('id', b.parentId).maybeSingle(); if (!p || p.content_id !== b.contentId) return fail('Reply target not found.', 404); parentAuthor = p.author_id; if (p.parent_id) b.parentId = p.parent_id; /* one level of nesting */ }
  const { data, error } = await sb.from('comments').insert({ content_id: b.contentId, parent_id: b.parentId ?? null, author_id: user.id, body: text }).select('*').single();
  if (error) return fail('Comments are off or this content is unavailable.', 403);
  const { data: c } = await sb.from('content').select('author_id').eq('id', b.contentId).maybeSingle();
  if (c) notify({ user: c.author_id, actor: user.id, type: 'comment', entityType: 'content', entityId: b.contentId, message: text.slice(0, 80) });
  if (parentAuthor) notify({ user: parentAuthor, actor: user.id, type: 'reply', entityType: 'content', entityId: b.contentId, message: text.slice(0, 80) });
  const mentions = [...new Set((text.match(/@([a-zA-Z0-9_.]{3,30})/g) ?? []).map((m) => m.slice(1).toLowerCase()))].slice(0, 5);
  if (mentions.length) { const { data: ps } = await sb.from('public_profiles').select('id, username').in('username', mentions); (ps ?? []).forEach((p: any) => notify({ user: p.id, actor: user.id, type: 'mention', entityType: 'content', entityId: b.contentId, message: text.slice(0, 80) })); }
  return json(data, 201);
}
