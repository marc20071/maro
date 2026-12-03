import { fail, getCtx, isUuid, json } from '@/lib/m/api';
export const runtime = 'nodejs';
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; if (!isUuid(id)) return fail('Not found.', 404); const { sb } = await getCtx();
  const { data } = await sb.from('music_tracks').select('*, artist:artists(id, name, image_url), album:albums(id, title, cover_url)').eq('id', id).maybeSingle();
  return data ? json(data) : fail('Track unavailable.', 404);
}
