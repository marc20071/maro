'use client';
import { Suspense, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { api, fmtDuration, probeMedia, uploadFile } from '@/lib/m/client';
import { LoginPrompt, Notice, ProgressBar, useToast, useViewer } from '@/components/m/ui';

function Inner() {
  const viewer = useViewer(); const toast = useToast(); const router = useRouter(); const sp = useSearchParams(); const [kind, setKind] = useState<'video' | 'short'>(sp.get('kind') === 'short' ? 'short' : 'video');
  const [file, setFile] = useState<File | null>(null); const [thumb, setThumb] = useState<File | null>(null); const [url, setUrl] = useState<string | null>(null); const [thumbUrl, setThumbUrl] = useState<string | null>(null); const [meta, setMeta] = useState<{ duration: number; width?: number; height?: number } | null>(null);
  const [f, setF] = useState({ title: '', body: '', category: '', tags: '', visibility: 'public', audience: 'general', comments_enabled: true, own: false }); const [cats, setCats] = useState<string[]>([]); const [limits, setLimits] = useState<any>({}); const [integ, setInteg] = useState<any>({});
  const [phase, setPhase] = useState<'idle' | 'uploading' | 'saving'>('idle'); const [pct, setPct] = useState(0); const [err, setErr] = useState<string | null>(null); const ctrl = useRef<AbortController | null>(null);
  useEffect(() => { api('/settings').then((r) => { setCats(r.categories ?? []); setLimits(r.limits ?? {}); setInteg(r.integrations ?? {}); }).catch(() => {}); }, []);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); if (thumbUrl) URL.revokeObjectURL(thumbUrl); }, [url, thumbUrl]);
  if (!viewer.id) return <LoginPrompt what="upload videos" />;
  const maxMB = limits.max_video_mb ?? 2048;
  const pick = async (x: File | null) => {
    if (!x) return; if (!/^video\/(mp4|webm|quicktime)$/.test(x.type)) return toast('err', 'Use an MP4, WebM or MOV video.'); if (x.size > maxMB * 1048576) return toast('err', `Video is too large (max ${maxMB} MB).`);
    const m = await probeMedia(x); setMeta(m); if (kind === 'short' && m.duration > (limits.max_short_seconds ?? 180)) toast('err', `Shorts can be at most ${limits.max_short_seconds ?? 180}s. Switch to Video for longer files.`);
    if (url) URL.revokeObjectURL(url); setUrl(URL.createObjectURL(x)); setFile(x); if (!f.title) setF((p) => ({ ...p, title: x.name.replace(/\.[^.]+$/, '') }));
  };
  const publish = async () => {
    setErr(null); if (!file) return setErr('Choose a video file.'); if (!f.title.trim()) return setErr('Add a title.'); if (!f.own) return setErr('Confirm that you own the rights to this video.');
    if (kind === 'short' && meta && meta.duration > (limits.max_short_seconds ?? 180)) return setErr('This video is too long for a Short.');
    ctrl.current = new AbortController(); setPhase('uploading'); setPct(0);
    try {
      const up = await uploadFile(file, 'videos', (p) => setPct(Math.round(p * 0.95)), { useStream: kind === 'video' && integ.videoProvider === 'cloudflare_stream', signal: ctrl.current.signal });
      let thumbnail_url: string | undefined; if (thumb) { const t = await uploadFile(thumb, 'video-thumbnails'); thumbnail_url = t.publicUrl ?? undefined; }
      setPhase('saving'); setPct(98);
      const r = await api('/content', { body: { kind, title: f.title, body: f.body, category: f.category, tags: f.tags.split(/[,\s]+/).filter(Boolean), visibility: f.visibility, audience: f.audience, comments_enabled: f.comments_enabled, thumbnail_url, duration_seconds: meta?.duration, ownership_declared: true, media: [{ type: 'video', provider: up.provider, bucket: up.bucket, path: up.path, assetId: up.assetId, mime: file.type, size: file.size }] } });
      setPct(100); toast('ok', r.status === 'processing' ? 'Uploaded. Your video is processing.' : 'Published!'); router.push(kind === 'short' ? `/shorts?v=${r.id}` : `/watch/${r.id}`);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Upload failed'); setPhase('idle'); }
  };
  const busy = phase !== 'idle';
  return (
    <div className="mx-auto w-full max-w-4xl space-y-5">
      <h1 className="text-2xl font-semibold tracking-tight">Upload</h1>
      <div className="flex gap-2" role="tablist" aria-label="Upload type"><button role="tab" aria-selected={kind === 'video'} className="chip" aria-pressed={kind === 'video'} onClick={() => setKind('video')}>Video (any length)</button><button role="tab" aria-selected={kind === 'short'} className="chip" aria-pressed={kind === 'short'} onClick={() => setKind('short')}>Short (vertical, ≤ {limits.max_short_seconds ?? 180}s)</button></div>
      {integ.videoProvider !== 'cloudflare_stream' && <Notice>Video processing provider (Cloudflare Stream) is not configured. Videos play as a single-quality file straight from storage; there is no transcoding or adaptive streaming until it is enabled.</Notice>}
      <div className="grid gap-5 md:grid-cols-[1fr_320px]">
        <div className="space-y-3">
          <label className={`grid min-h-[160px] cursor-pointer place-items-center rounded-2xl border-2 border-dashed border-ink-600 p-4 text-center hover:border-saffron/60 ${busy ? 'pointer-events-none opacity-60' : ''}`}><span className="text-sm text-mute">{file ? `${file.name} · ${(file.size / 1048576).toFixed(1)} MB · ${meta ? fmtDuration(meta.duration) : ''}` : 'Click to choose a video file (MP4, WebM, MOV)'}</span><input type="file" hidden accept="video/mp4,video/webm,video/quicktime" onChange={(e) => pick(e.target.files?.[0] ?? null)} /></label>
          <input className="input" placeholder="Title (required)" maxLength={150} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} aria-label="Title" />
          <textarea className="input" rows={5} placeholder="Description" maxLength={5000} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} aria-label="Description" />
          <div className="grid gap-3 sm:grid-cols-2"><select className="input" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} aria-label="Category"><option value="">Category</option>{cats.map((c) => <option key={c}>{c}</option>)}</select><input className="input" placeholder="Tags (comma separated)" value={f.tags} onChange={(e) => setF({ ...f, tags: e.target.value })} aria-label="Tags" /></div>
          <div className="grid gap-3 sm:grid-cols-2"><label className="text-xs text-mute">Visibility<select className="input mt-1" value={f.visibility} onChange={(e) => setF({ ...f, visibility: e.target.value })}><option value="public">Public</option><option value="unlisted">Unlisted (anyone with the link)</option><option value="private">Private (only you)</option><option value="followers">Followers only</option></select></label><label className="text-xs text-mute">Audience<select className="input mt-1" value={f.audience} onChange={(e) => setF({ ...f, audience: e.target.value })}><option value="general">General</option><option value="made_for_kids">Made for kids</option><option value="adults">Adults (18+)</option></select></label></div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.comments_enabled} onChange={(e) => setF({ ...f, comments_enabled: e.target.checked })} className="accent-[#F5A524]" /> Allow comments</label>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={f.own} onChange={(e) => setF({ ...f, own: e.target.checked })} className="mt-1 accent-[#F5A524]" /> I own this content or have permission to upload it, and it does not infringe anyone's copyright. It may be scanned, restricted or removed if it does.</label>
        </div>
        <aside className="space-y-3"><h2 className="text-sm font-semibold text-mute">Preview</h2>
          <div className={`overflow-hidden rounded-2xl bg-black ${kind === 'short' ? 'mx-auto aspect-[9/16] max-w-[220px]' : 'aspect-video'}`}>{url ? <video src={url} controls className="h-full w-full object-contain" poster={thumbUrl ?? undefined} /> : <div className="grid h-full place-items-center text-xs text-mute">No video selected</div>}</div>
          <label className="btn btn-ghost w-full cursor-pointer">{thumb ? `Thumbnail: ${thumb.name.slice(0, 18)}` : 'Upload thumbnail'}<input type="file" hidden accept="image/png,image/jpeg,image/webp" onChange={(e) => { const x = e.target.files?.[0]; if (!x) return; if (x.size > 5 * 1048576) return toast('err', 'Thumbnail must be under 5 MB'); if (thumbUrl) URL.revokeObjectURL(thumbUrl); setThumb(x); setThumbUrl(URL.createObjectURL(x)); }} /></label>
          {thumbUrl && /* eslint-disable-next-line @next/next/no-img-element */ <img src={thumbUrl} alt="Thumbnail preview" className="w-full rounded-xl" />}
          {busy && <ProgressBar pct={pct} label={phase === 'uploading' ? 'Uploading' : 'Publishing'} />}
          {err && <p role="alert" className="rounded-xl bg-red-950/60 p-3 text-sm text-red-200">{err}</p>}
          <div className="flex gap-2">{phase === 'uploading' && <button className="btn btn-ghost" onClick={() => ctrl.current?.abort()}>Cancel</button>}<button className="btn btn-primary flex-1" disabled={busy} onClick={publish}>{err && phase === 'idle' && file ? 'Retry' : 'Publish'}</button></div></aside>
      </div>
    </div>
  );
}
export default function UploadPage() { return <Suspense fallback={null}><Inner /></Suspense>; }
