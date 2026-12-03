import { admin, fail, getCtx, json } from '@/lib/m/api';

export const runtime = 'nodejs';
const PRIVATE = ['voice-notes', 'chat-attachments', 'chat-backgrounds'];

// Short-lived signed READ url for private media. Owner, or a member of the conversation the attachment belongs to.
export async function GET(req: Request) {
  const { sb, user } = await getCtx();
  if (!user) return fail('Sign in.', 401);
  const u = new URL(req.url); const bucket = u.searchParams.get('bucket') || ''; const path = u.searchParams.get('path') || '';
  if (!PRIVATE.includes(bucket) || !path || path.includes('..')) return fail('Bad request.', 400);
  let allowed = path.split('/')[0] === user.id;
  if (!allowed && bucket !== 'chat-backgrounds') {
    const { data } = await sb.from('dm_attachments').select('id').eq('bucket', bucket).eq('storage_path', path).limit(1); // RLS: only visible to conversation members
    allowed = !!data?.length;
  }
  if (!allowed) return fail('Forbidden.', 403);
  const { data, error } = await admin().storage.from(bucket).createSignedUrl(path, 3600);
  if (error || !data) return fail('Not found.', 404);
  return json({ url: data.signedUrl });
}
