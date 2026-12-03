'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Bookmark, Flag, Heart, Music2, MessageCircle, Plus, Repeat2, Share2, Volume2, VolumeX, Play } from 'lucide-react';
import { api, fmtCount, sessionKey } from '@/lib/m/client';
import { CommentsPanel, ReportModal, ShareModal, useEngagement, type Item } from '@/components/m/content';
import Sponsored from '@/components/m/Sponsored';
import { Avatar, Empty, ErrorBox, Modal, Spinner, useRequireLogin } from '@/components/m/ui';
import { usePlayer } from '@/components/m/player';

type Entry = { type: 'short'; item: Item } | { type: 'ad'; key: string };

function ShortSlide({ item, active, near, muted, onMute, patch }: { item: Item; active: boolean; near: boolean; muted: boolean; onMute: () => void; patch: (p: Partial<Item>) => void }) {
  const v = useRef<HTMLVideoElement>(null); const eng = useEngagement(item, patch); const login = useRequireLogin(); const [comments, setComments] = useState(false); const [share, setShare] = useState(false); const [report, setReport] = useState(false);
  const [paused, setPaused] = useState(false); const [prog, setProg] = useState(0); const watched = useRef(0); const last = useRef(0); const sent = useRef(false); const [music, setMusic] = useState<any>(null); const player = usePlayer();
  const media = item.media.find((m) => m.media_type === 'video'); const src = media?.public_url ?? null; const a = item.author;
  useEffect(() => { const el = v.current; if (!el) return; if (active && !paused) el.play().catch(() => {}); else el.pause(); if (!active) { el.currentTime = 0; } }, [active, paused]);
  // Report a view once it was actually watched; server validates & dedupes. Flush on leaving the slide.
  const flush = useCallback((completed = false) => { if (sent.current || watched.current < 2) return; sent.current = true; api(`/content/${item.id}/view`, { body: { session: sessionKey(), watchSeconds: Math.round(watched.current), completed } }).catch(() => {}); }, [item.id]);
  useEffect(() => { if (!active) { flush(); watched.current = 0; sent.current = false; } }, [active, flush]);
  useEffect(() => { if (!item.music_track_id || !active) return; supabaseTrack(item.music_track_id).then(setMusic).catch(() => {}); }, [item.music_track_id, active]);
  const tap = () => setPaused((p) => !p);
  return (
    <section className="shorts-item relative flex h-full w-full items-center justify-center bg-black" aria-label={`Short by ${a?.display_name}: ${item.title}`}>
      {near && src ? <video ref={v} src={src} className="h-full w-full object-contain" loop muted={muted} playsInline preload={active ? 'auto' : 'metadata'} poster={item.thumbnail_url ?? undefined} onClick={tap} onDoubleClick={() => !item.viewer.liked && eng.toggle('like')}
        onTimeUpdate={(e) => { const t = e.currentTarget.currentTime; const d = t - last.current; if (d > 0 && d < 1.5) watched.current += d; last.current = t; setProg(e.currentTarget.duration ? (t / e.currentTarget.duration) * 100 : 0); if (!sent.current && watched.current >= 3) flush(); }} />
        : <div className="grid h-full w-full place-items-center text-sm text-mute">{item.status === 'processing' ? 'Processing…' : <Spinner />}</div>}
      {paused && active && <button aria-label="Play" onClick={tap} className="absolute rounded-full bg-black/50 p-5"><Play size={36} /></button>}
      <div className="absolute inset-x-0 bottom-0 h-1 bg-white/20"><div className="h-full bg-white" style={{ width: `${prog}%` }} /></div>
      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent p-4 pb-6 pr-20">
        <Link href={`/u/${a?.username}`} className="pointer-events-auto flex items-center gap-2"><Avatar src={a?.avatar_url} name={a?.display_name} size={36} /><span className="text-sm font-semibold">@{a?.username}</span></Link>
        {!item.viewer.mine && <button onClick={eng.follow} className={`pointer-events-auto btn mt-2 !min-h-[30px] !px-3 !text-xs ${item.viewer.following ? 'btn-ghost' : 'btn-primary'}`}>{item.viewer.following ? 'Following' : 'Follow'}</button>}
        <p className="mt-2 line-clamp-3 text-sm">{item.title}{item.body ? ` — ${item.body}` : ''}</p>
        <div className="pointer-events-auto mt-2 flex items-center gap-2 text-xs text-white/80"><Music2 size={14} />{music ? <button className="truncate underline" onClick={() => player.play([music], 0)} aria-label={`Play music used: ${music.title}`}>{music.title} · {music.artist?.name}</button> : <span className="truncate">Original audio · {a?.display_name}</span>}{music && <Link href={`/music/artist/${music.artist?.id}`} className="shrink-0 text-saffron">View</Link>}</div>
      </div>
      <div className="absolute bottom-24 right-2 flex flex-col items-center gap-4">
        {[{ i: Heart, l: 'Like', c: item.likes_count, on: item.viewer.liked, f: () => eng.toggle('like') }, { i: MessageCircle, l: 'Comments', c: item.comments_count, on: false, f: () => setComments(true) }, ...(item.viewer.mine ? [] : [{ i: Repeat2, l: 'Repost', c: item.reposts_count, on: item.viewer.reposted, f: () => eng.toggle('repost') }]), { i: Bookmark, l: 'Save', c: undefined as number | undefined, on: item.viewer.saved, f: () => eng.toggle('save') }, { i: Share2, l: 'Share', c: item.shares_count, on: false, f: () => setShare(true) }].map(({ i: Icon, l, c, on, f }) => (
          <button key={l} aria-label={l} aria-pressed={on} onClick={f} className={`flex flex-col items-center gap-0.5 text-xs ${on ? 'text-saffron' : ''}`}><span className="rounded-full bg-black/40 p-3"><Icon size={24} fill={on && (l === 'Like' || l === 'Save') ? 'currentColor' : 'none'} /></span>{c !== undefined && fmtCount(c)}</button>))}
        {!item.viewer.mine && <button aria-label="Report" onClick={() => login() && setReport(true)} className="rounded-full bg-black/40 p-3"><Flag size={20} /></button>}
        <button aria-label={muted ? 'Unmute' : 'Mute'} onClick={onMute} className="rounded-full bg-black/40 p-3">{muted ? <VolumeX size={20} /> : <Volume2 size={20} />}</button>
      </div>
      {comments && <Modal title={`${fmtCount(item.comments_count)} comments`} onClose={() => setComments(false)}><CommentsPanel contentId={item.id} enabled={item.comments_enabled} onCount={(d) => patch({ comments_count: Math.max(0, item.comments_count + d) })} /></Modal>}
      {share && <ShareModal item={item} onClose={() => setShare(false)} />}{report && <ReportModal target={{ type: 'content', id: item.id }} onClose={() => setReport(false)} />}
    </section>
  );
}
async function supabaseTrack(id: string) { const r = await api(`/music/${id}/info`); return r; }

function ShortsInner() {
  const params = useSearchParams(); const first = params.get('v'); const [entries, setEntries] = useState<Entry[]>([]); const [cursor, setCursor] = useState<string | null>(null); const [done, setDone] = useState(false); const [loading, setLoading] = useState(true); const [err, setErr] = useState<string | null>(null);
  const [idx, setIdx] = useState(0); const [muted, setMuted] = useState(true); const box = useRef<HTMLDivElement>(null); const seen = useRef(new Set<string>()); const busy = useRef(false); const count = useRef(0);
  const load = useCallback(async () => {
    if (busy.current || done) return; busy.current = true; setLoading(true); setErr(null);
    try {
      let lead: Item[] = []; if (first && !seen.current.has(first)) { try { lead = [await api(`/content/${first}`)]; } catch { /* unavailable */ } }
      const r = await api(`/feed?tab=recommended&kind=short&limit=8${cursor ? `&cursor=${cursor}` : ''}${seen.current.size ? `&exclude=${[...seen.current].slice(-80).join(',')}` : ''}`);
      const fresh = [...lead, ...(r.items as Item[])].filter((x) => x.kind === 'short' && !seen.current.has(x.id)); fresh.forEach((x) => seen.current.add(x.id));
      const out: Entry[] = []; for (const it of fresh) { out.push({ type: 'short', item: it }); count.current++; if (count.current % 6 === 0) out.push({ type: 'ad', key: 'ad' + count.current }); }
      setEntries((p) => [...p, ...out]); setCursor(r.nextCursor); if (!r.nextCursor || !fresh.length) setDone(true);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Could not load Shorts'); }
    setLoading(false); busy.current = false;
  }, [cursor, done, first]);
  useEffect(() => { load(); /* eslint-disable-next-line */ }, []);
  // Active slide detection by scroll position (no per-video observers => cheap).
  useEffect(() => { const el = box.current; if (!el) return; const on = () => { const i = Math.round(el.scrollTop / el.clientHeight); setIdx(i); }; el.addEventListener('scroll', on, { passive: true }); return () => el.removeEventListener('scroll', on); }, []);
  useEffect(() => { if (entries.length - idx <= 3) load(); }, [idx, entries.length, load]);
  useEffect(() => { const k = (e: KeyboardEvent) => { const el = box.current; if (!el) return; if (e.key === 'ArrowDown') el.scrollBy({ top: el.clientHeight, behavior: 'smooth' }); if (e.key === 'ArrowUp') el.scrollBy({ top: -el.clientHeight, behavior: 'smooth' }); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, []);
  const patch = (id: string, p: Partial<Item>) => setEntries((l) => l.map((e) => (e.type === 'short' && e.item.id === id ? { ...e, item: { ...e.item, ...p } } : e)));
  if (err && !entries.length) return <div className="p-6"><ErrorBox message={err} retry={() => { setErr(null); load(); }} /></div>;
  if (!loading && !entries.length) return <div className="p-6"><Empty title="No Shorts yet" text="Be the first to upload a vertical video." action={<Link href="/studio/upload?kind=short" className="btn btn-primary">Upload a Short</Link>} /></div>;
  return (
    <div className="relative h-[calc(100dvh-3.5rem)] bg-black md:h-[calc(100dvh-3.5rem)]">
      <Link href="/studio/upload?kind=short" aria-label="Upload a Short" className="absolute right-3 top-3 z-20 rounded-full bg-black/50 p-2"><Plus size={20} /></Link>
      <div ref={box} className="shorts-snap mx-auto h-full w-full max-w-[480px] overflow-y-scroll no-scrollbar" tabIndex={0} aria-label="Shorts feed">
        {entries.map((e, i) => <div key={e.type === 'short' ? e.item.id : e.key} className="shorts-item h-full w-full">{e.type === 'short' ? <ShortSlide item={e.item} active={i === idx} near={Math.abs(i - idx) <= 1} muted={muted} onMute={() => setMuted((m) => !m)} patch={(p) => patch(e.item.id, p)} /> : <div className="flex h-full items-center justify-center p-4"><div className="w-full">{Math.abs(i - idx) <= 1 && <Sponsored placement="shorts_feed" />}<p className="mt-4 text-center text-xs text-mute">Swipe up to continue</p></div></div>}</div>)}
        {loading && <div className="grid h-full place-items-center"><Spinner label="Loading more" /></div>}
        {done && !loading && <div className="grid h-full place-items-center p-6 text-center text-sm text-mute"><div><p>You're all caught up.</p><button className="btn btn-ghost mt-3" onClick={() => box.current?.scrollTo({ top: 0, behavior: 'smooth' })}>Back to top</button></div></div>}
      </div>
    </div>
  );
}
export default function ShortsPage() { return <Suspense fallback={<Spinner />}><ShortsInner /></Suspense>; }
