// Shared upload rules (also enforced by bucket config in migration 006 and re-checked server-side).
export const BUCKETS = {
  'profile-images': { kinds: ['image'], maxMB: 5, public: true },
  'cover-images': { kinds: ['image'], maxMB: 8, public: true },
  'post-media': { kinds: ['image', 'video'], maxMB: 500, public: true },
  'story-media': { kinds: ['image', 'video'], maxMB: 100, public: true },
  'video-thumbnails': { kinds: ['image'], maxMB: 5, public: true },
  videos: { kinds: ['video'], maxMB: 2048, public: true },
  music: { kinds: ['audio'], maxMB: 100, public: true },
  'music-covers': { kinds: ['image'], maxMB: 5, public: true },
  'voice-notes': { kinds: ['audio'], maxMB: 25, public: false },
  'chat-attachments': { kinds: ['image', 'video', 'audio', 'doc'], maxMB: 100, public: false },
  'chat-backgrounds': { kinds: ['image'], maxMB: 5, public: false },
  'ad-creatives': { kinds: ['image', 'video'], maxMB: 200, public: true },
} as const;
export type BucketId = keyof typeof BUCKETS;

const MIME: Record<string, { kind: string; ext: string }> = {
  'image/png': { kind: 'image', ext: 'png' }, 'image/jpeg': { kind: 'image', ext: 'jpg' }, 'image/webp': { kind: 'image', ext: 'webp' }, 'image/gif': { kind: 'image', ext: 'gif' },
  'video/mp4': { kind: 'video', ext: 'mp4' }, 'video/webm': { kind: 'video', ext: 'webm' }, 'video/quicktime': { kind: 'video', ext: 'mov' },
  'audio/mpeg': { kind: 'audio', ext: 'mp3' }, 'audio/wav': { kind: 'audio', ext: 'wav' }, 'audio/x-wav': { kind: 'audio', ext: 'wav' }, 'audio/flac': { kind: 'audio', ext: 'flac' },
  'audio/aac': { kind: 'audio', ext: 'aac' }, 'audio/mp4': { kind: 'audio', ext: 'm4a' }, 'audio/ogg': { kind: 'audio', ext: 'ogg' }, 'audio/webm': { kind: 'audio', ext: 'webm' },
  'application/pdf': { kind: 'doc', ext: 'pdf' }, 'text/plain': { kind: 'doc', ext: 'txt' }, 'text/csv': { kind: 'doc', ext: 'csv' },
  'application/msword': { kind: 'doc', ext: 'doc' }, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': { kind: 'doc', ext: 'docx' },
  'application/vnd.ms-excel': { kind: 'doc', ext: 'xls' }, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { kind: 'doc', ext: 'xlsx' },
  'application/zip': { kind: 'doc', ext: 'zip' },
};

export function checkUpload(bucket: string, mime: string, size: number): { ok: true; ext: string } | { ok: false; error: string } {
  const b = (BUCKETS as Record<string, (typeof BUCKETS)[BucketId]>)[bucket];
  if (!b) return { ok: false, error: 'Unknown storage area.' };
  const base = mime.split(';')[0].trim().toLowerCase();
  const m = MIME[base];
  if (!m || !(b.kinds as readonly string[]).includes(m.kind)) return { ok: false, error: `This file type (${base || 'unknown'}) is not allowed here.` };
  if (!Number.isFinite(size) || size <= 0) return { ok: false, error: 'Empty file.' };
  if (size > b.maxMB * 1024 * 1024) return { ok: false, error: `File too large (max ${b.maxMB} MB).` };
  return { ok: true, ext: m.ext };
}
