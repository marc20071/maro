'use client';
import { COUNTRIES } from './countries';
export { COUNTRIES };

export class ApiError extends Error { constructor(message: string, public status: number) { super(message); } }

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(`/api/m${path}`, { method: opts.method ?? (opts.body ? 'POST' : 'GET'), headers: opts.body ? { 'Content-Type': 'application/json' } : undefined, body: opts.body ? JSON.stringify(opts.body) : undefined });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(j.error || `Request failed (${res.status})`, res.status);
  return j as T;
}

export function sessionKey(): string {
  try { let k = sessionStorage.getItem('maro-sk'); if (!k) { k = crypto.randomUUID(); sessionStorage.setItem('maro-sk', k); } return k; } catch { return 'anon'; }
}

export type Uploaded = { provider: 'supabase' | 'cloudflare_stream'; bucket?: string; path?: string; publicUrl?: string | null; assetId?: string; mime: string; size: number };

/** Validates server-side, then uploads straight to storage with real progress. */
export async function uploadFile(file: File | Blob, bucket: string, onProgress?: (pct: number) => void, opts: { useStream?: boolean; signal?: AbortSignal } = {}): Promise<Uploaded> {
  const mime = (file as File).type || 'application/octet-stream';
  const sign = await api<any>('/upload/sign', { body: { bucket, mime, size: file.size, useStream: opts.useStream } });
  const form = new FormData();
  let url: string;
  if (sign.provider === 'cloudflare_stream') { url = sign.uploadUrl; form.append('file', file); }
  else { url = sign.signedUrl; form.append('cacheControl', '3600'); form.append('', file); }
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(sign.provider === 'cloudflare_stream' ? 'POST' : 'PUT', url);
    if (sign.provider !== 'cloudflare_stream') xhr.setRequestHeader('x-upsert', 'false');
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Upload failed (${xhr.status}). Please try again.`)));
    xhr.onerror = () => reject(new Error('Network error during upload. Check your connection and retry.'));
    xhr.onabort = () => reject(new Error('Upload cancelled.'));
    opts.signal?.addEventListener('abort', () => xhr.abort());
    xhr.send(form);
  });
  onProgress?.(100);
  return sign.provider === 'cloudflare_stream' ? { provider: 'cloudflare_stream', assetId: sign.assetId, mime, size: file.size } : { provider: 'supabase', bucket, path: sign.path, publicUrl: sign.publicUrl, mime, size: file.size };
}

export async function privateUrl(bucket: string, path: string): Promise<string | null> {
  try { return (await api<{ url: string }>(`/upload/url?bucket=${bucket}&path=${encodeURIComponent(path)}`)).url; } catch { return null; }
}

export function probeMedia(file: File): Promise<{ duration: number; width?: number; height?: number }> {
  return new Promise((resolve) => {
    const el = document.createElement(file.type.startsWith('audio') ? 'audio' : 'video'); el.preload = 'metadata'; const u = URL.createObjectURL(file);
    el.onloadedmetadata = () => { resolve({ duration: Math.round(el.duration) || 0, width: (el as HTMLVideoElement).videoWidth, height: (el as HTMLVideoElement).videoHeight }); URL.revokeObjectURL(u); };
    el.onerror = () => { resolve({ duration: 0 }); URL.revokeObjectURL(u); }; el.src = u;
  });
}

export const fmtCount = (n: number | null | undefined) => { const v = Number(n || 0); return v >= 1e9 ? (v / 1e9).toFixed(1).replace(/\.0$/, '') + 'B' : v >= 1e6 ? (v / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : v >= 1e3 ? (v / 1e3).toFixed(1).replace(/\.0$/, '') + 'K' : String(v); };
export const fmtDuration = (s: number | null | undefined) => { const t = Math.max(0, Math.round(Number(s || 0))); const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = t % 60; return (h ? h + ':' + String(m).padStart(2, '0') : String(m)) + ':' + String(sec).padStart(2, '0'); };
export const fmtMoney = (cents: number | string | null | undefined, cur = 'USD') => new Intl.NumberFormat(undefined, { style: 'currency', currency: cur }).format(Number(cents || 0) / 100);
export function timeAgo(iso: string) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  const u: [number, string][] = [[31536000, 'y'], [2592000, 'mo'], [604800, 'w'], [86400, 'd'], [3600, 'h'], [60, 'm']];
  for (const [sec, l] of u) if (s >= sec) return `${Math.floor(s / sec)}${l} ago`; return 'just now';
}
