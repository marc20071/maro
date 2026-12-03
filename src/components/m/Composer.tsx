'use client';
import { useRef, useState } from 'react';
import { ImagePlus, Link2, Send, Video, X } from 'lucide-react';
import { api, uploadFile } from '@/lib/m/client';
import { Avatar, ProgressBar, useRequireLogin, useToast, useViewer } from './ui';
import type { Item } from './content';

const MAX_IMAGES = 6;
export default function Composer({ onPosted }: { onPosted: (id: string) => void }) {
  const viewer = useViewer(); const login = useRequireLogin(); const toast = useToast(); const fileRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(''); const [link, setLink] = useState(''); const [showLink, setShowLink] = useState(false); const [files, setFiles] = useState<File[]>([]); const [vis, setVis] = useState('public'); const [busy, setBusy] = useState(false); const [pct, setPct] = useState(0);
  const previews = files.map((f) => ({ f, url: URL.createObjectURL(f) }));
  const pick = (list: FileList | null) => {
    if (!list) return; const arr = [...list]; const hasVid = arr.some((f) => f.type.startsWith('video/')) || files.some((f) => f.type.startsWith('video/'));
    if (hasVid && (arr.length + files.length > 1)) return toast('err', 'Attach either one video or up to 6 images.');
    if (files.length + arr.length > MAX_IMAGES) return toast('err', `Up to ${MAX_IMAGES} images per post.`);
    for (const f of arr) { if (!/^(image\/(png|jpe?g|webp|gif)|video\/(mp4|webm|quicktime))$/.test(f.type)) return toast('err', `${f.name}: unsupported file type.`); if (f.size > (f.type.startsWith('video') ? 500 : 10) * 1048576) return toast('err', `${f.name} is too large.`); }
    setFiles((p) => [...p, ...arr]); if (fileRef.current) fileRef.current.value = '';
  };
  const submit = async () => {
    if (!login()) return; if (!text.trim() && !files.length && !link.trim()) return; setBusy(true); setPct(0);
    try {
      const media = []; for (let i = 0; i < files.length; i++) { const f = files[i]; const up = await uploadFile(f, 'post-media', (p) => setPct(Math.round(((i + p / 100) / files.length) * 100))); media.push({ bucket: up.bucket, path: up.path, type: f.type.startsWith('video') ? 'video' : 'image', mime: f.type, size: f.size }); }
      const r = await api('/content', { body: { kind: 'post', body: text, link_url: link || undefined, visibility: vis, media } });
      setText(''); setLink(''); setFiles([]); setShowLink(false); onPosted(r.id); toast('ok', 'Posted.');
    } catch (e) { toast('err', e instanceof Error ? e.message : 'Could not post'); } setBusy(false);
  };
  if (!viewer.id) return null;
  return (
    <section className="card p-4" aria-label="Create a post">
      <div className="flex gap-3"><Avatar name={viewer.name} size={40} />
        <div className="min-w-0 flex-1"><textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={5000} rows={text.length > 80 ? 4 : 2} placeholder="What's happening? Use #tags and @mentions" aria-label="Post text" className="w-full resize-none bg-transparent text-[15px] outline-none placeholder:text-mute" />
          {showLink && <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://…" aria-label="Link" className="input mb-2" />}
          {previews.length > 0 && <div className="mb-2 grid grid-cols-3 gap-2">{previews.map((p, i) => <div key={p.url} className="relative">{p.f.type.startsWith('video') ? <video src={p.url} className="aspect-square w-full rounded-lg object-cover" muted /> : /* eslint-disable-next-line @next/next/no-img-element */ <img src={p.url} alt="" className="aspect-square w-full rounded-lg object-cover" />}<button aria-label="Remove attachment" onClick={() => setFiles((f) => f.filter((_, k) => k !== i))} className="absolute right-1 top-1 rounded-full bg-black/70 p-1"><X size={14} /></button></div>)}</div>}
          {busy && <ProgressBar pct={pct} label="Uploading" />}
          <div className="flex flex-wrap items-center gap-1 border-t border-ink-700 pt-2">
            <input ref={fileRef} type="file" hidden multiple accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm,video/quicktime" onChange={(e) => pick(e.target.files)} />
            <button aria-label="Add photos" onClick={() => fileRef.current?.click()} className="rounded-lg p-2 text-saffron hover:bg-ink-700"><ImagePlus size={20} /></button>
            <button aria-label="Add video" onClick={() => { if (fileRef.current) { fileRef.current.accept = 'video/mp4,video/webm,video/quicktime'; fileRef.current.click(); fileRef.current.accept = 'image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm,video/quicktime'; } }} className="rounded-lg p-2 text-saffron hover:bg-ink-700"><Video size={20} /></button>
            <button aria-label="Add link" aria-pressed={showLink} onClick={() => setShowLink(!showLink)} className="rounded-lg p-2 text-saffron hover:bg-ink-700"><Link2 size={20} /></button>
            <select aria-label="Who can see this" value={vis} onChange={(e) => setVis(e.target.value)} className="ml-1 rounded-lg border border-ink-600 bg-ink-900 px-2 py-1.5 text-xs"><option value="public">Public</option><option value="followers">Followers</option><option value="private">Only me</option></select>
            <button onClick={submit} disabled={busy || (!text.trim() && !files.length && !link.trim())} className="btn btn-primary ml-auto !min-h-[38px]"><Send size={14} /> Post</button></div>
        </div></div>
    </section>
  );
}
export type { Item };
