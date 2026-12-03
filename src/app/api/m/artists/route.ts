import { getCtx, json, page } from '@/lib/m/api';
export const runtime = 'nodejs';
export async function GET(req: Request) {
  const { sb } = await getCtx(); const { limit, offset, next } = page(new URL(req.url), 24, 50);
  const { data } = await sb.from('artists').select('id, name, image_url, bio, followers_count, plays_count').order('followers_count', { ascending: false }).order('plays_count', { ascending: false }).range(offset, offset + limit - 1);
  return json({ items: data ?? [], nextCursor: next(data?.length ?? 0) });
}
