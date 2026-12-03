// Media provider abstraction. Default: Supabase Storage (direct signed uploads; progressive playback).
// Optional: Cloudflare Stream for transcoding + adaptive HLS for long videos (set CLOUDFLARE_* env vars).
export type VideoUpload = { provider: 'cloudflare_stream'; uploadUrl: string; assetId: string } | { provider: 'supabase' };

export const mediaConfig = () => ({
  cloudflareConfigured: !!(process.env.CLOUDFLARE_ACCOUNT_ID && process.env.CLOUDFLARE_STREAM_API_TOKEN),
  customerCode: process.env.CLOUDFLARE_STREAM_CUSTOMER_CODE || '',
});

export async function createVideoUpload(maxDurationSeconds = 6 * 3600): Promise<VideoUpload> {
  const { cloudflareConfigured } = mediaConfig();
  if (!cloudflareConfigured) return { provider: 'supabase' };
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/stream/direct_upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.CLOUDFLARE_STREAM_API_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ maxDurationSeconds, requireSignedURLs: false }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`Cloudflare Stream returned ${res.status}`);
  const j = await res.json();
  return { provider: 'cloudflare_stream', uploadUrl: j.result.uploadURL, assetId: j.result.uid };
}

/** Poll Cloudflare for processing status and playback URLs. */
export async function getVideoStatus(assetId: string): Promise<{ status: 'processing' | 'ready' | 'failed'; hls?: string; thumbnail?: string; duration?: number }> {
  const { cloudflareConfigured, customerCode } = mediaConfig();
  if (!cloudflareConfigured) return { status: 'failed' };
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/stream/${assetId}`, { headers: { Authorization: `Bearer ${process.env.CLOUDFLARE_STREAM_API_TOKEN}` }, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) return { status: 'processing' };
  const r = (await res.json()).result;
  if (r?.status?.state === 'error') return { status: 'failed' };
  if (!r?.readyToStream) return { status: 'processing' };
  const base = customerCode ? `https://customer-${customerCode}.cloudflarestream.com/${assetId}` : '';
  return { status: 'ready', hls: base ? `${base}/manifest/video.m3u8` : r.playback?.hls, thumbnail: base ? `${base}/thumbnails/thumbnail.jpg` : r.thumbnail, duration: Math.round(r.duration || 0) || undefined };
}
