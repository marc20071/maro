import { randomUUID } from 'crypto';
import { admin, body, fail, json, requireUser, rateLimit, str } from '@/lib/m/api';
import { BUCKETS, checkUpload } from '@/lib/m/validate';
import { createVideoUpload, mediaConfig } from '@/lib/m/providers/media';

export const runtime = 'nodejs';

// Issues a short-lived signed upload target after validating type and size. Files never pass through this server.
export async function POST(req: Request) {
  const r = await requireUser(); if ('res' in r) return r.res;
  const { user } = r.ctx;
  if (!rateLimit(`upl:${user.id}`, 40, 60_000)) return fail('Too many uploads. Slow down.', 429);
  const b = await body<{ bucket?: string; mime?: string; size?: number; useStream?: boolean }>(req);
  const bucket = str(b.bucket, 40); const mime = str(b.mime, 100);
  const v = checkUpload(bucket, mime, Number(b.size));
  if (!v.ok) return fail(v.error, 400);
  try {
    if (bucket === 'videos' && b.useStream && mediaConfig().cloudflareConfigured) {
      const up = await createVideoUpload();
      if (up.provider === 'cloudflare_stream') return json({ provider: 'cloudflare_stream', uploadUrl: up.uploadUrl, assetId: up.assetId });
    }
    const path = `${user.id}/${randomUUID()}.${v.ext}`;
    const { data, error } = await admin().storage.from(bucket).createSignedUploadUrl(path);
    if (error || !data) return fail('Could not prepare the upload. Is the storage bucket created (run migration 006)?', 500);
    const pub = (BUCKETS as any)[bucket].public ? admin().storage.from(bucket).getPublicUrl(path).data.publicUrl : null;
    return json({ provider: 'supabase', bucket, path, signedUrl: data.signedUrl, token: data.token, publicUrl: pub });
  } catch (e) { console.error('[upload/sign]', e); return fail('Upload service error.', 500); }
}
