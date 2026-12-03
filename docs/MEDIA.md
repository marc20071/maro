# Media storage and video processing
Buckets (created by migration 006): profile-images, cover-images, post-media, story-media, video-thumbnails, videos, music, music-covers (public); voice-notes, chat-attachments, chat-backgrounds (private, signed URLs); ad-creatives (public). Type and size are validated in the bucket config **and** by `/api/m/upload/sign` before a signed upload URL is issued; files go browser → storage directly with real progress.

## Default: Supabase Storage
Videos are stored as files and played progressively (single quality). Works with no extra setup; no transcoding, no adaptive bitrate, no captions.

## Recommended for long videos: Cloudflare Stream
Set `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_STREAM_API_TOKEN` (Stream:Edit) and `CLOUDFLARE_STREAM_CUSTOMER_CODE`. Long videos then upload via direct-upload URLs, are transcoded by Cloudflare, appear as `processing` until ready (the watch page polls lazily), and play via HLS with a quality selector. Shorts always use Supabase Storage for fast start.
**Not verified:** this integration was written against Cloudflare's documented API but has not been exercised with real credentials.
