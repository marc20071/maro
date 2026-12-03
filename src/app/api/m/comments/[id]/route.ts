import { body, fail, requireUser, json } from '@/lib/m/api';
type P = { params: Promise<{ id: string }> };
export async function DELETE(_: Request, { params }: P) {
  const { id } = await params; const r = await requireUser(); if ('res' in r) return r.res;
  const { data, error } = await r.ctx.sb.from('comments').delete().eq('id', id).select('id').maybeSingle();
  return error || !data ? fail('Not allowed.', 403) : json({ ok: true });
}
export async function POST(req: Request, { params }: P) { // like / unlike {on:boolean}
  const { id } = await params; const r = await requireUser(); if ('res' in r) return r.res;
  const b = await body<{ on?: boolean }>(req);
  const q = b.on === false ? r.ctx.sb.from('comment_likes').delete().eq('comment_id', id).eq('user_id', r.ctx.user.id) : r.ctx.sb.from('comment_likes').upsert({ comment_id: id, user_id: r.ctx.user.id }, { ignoreDuplicates: true });
  const { error } = await q; return error ? fail('Failed.', 400) : json({ ok: true });
}
