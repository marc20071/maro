'use client';
import Link from 'next/link';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ListMusic, Pause, Play, Repeat, Repeat1, Shuffle, SkipBack, SkipForward, Volume2, VolumeX, X } from 'lucide-react';
import { api, fmtDuration, sessionKey } from '@/lib/m/client';
import { Modal } from './ui';

export type Track = { id: string; title: string; storage_path: string | null; cover_url: string | null; duration_seconds: number | null; explicit?: boolean; artist?: { id: string; name: string; image_url?: string | null } | null; album?: { id: string; title: string; cover_url?: string | null } | null; liked?: boolean; downloadable?: boolean; plays_count?: number; likes_count?: number };
export const trackUrl = (t: Track) => `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/music/${t.storage_path}`;

type Repeat = 'off' | 'all' | 'one';
type Ctx = {
  queue: Track[]; index: number; current: Track | null; playing: boolean; progress: number; duration: number; volume: number; shuffle: boolean; repeat: Repeat;
  play: (queue: Track[], index?: number) => void; toggle: () => void; next: () => void; prev: () => void; seek: (t: number) => void; setVolume: (v: number) => void;
  toggleShuffle: () => void; cycleRepeat: () => void; enqueue: (t: Track) => void; removeAt: (i: number) => void; jump: (i: number) => void; clear: () => void;
};
const PlayerCtx = createContext<Ctx | null>(null);
export const usePlayer = () => { const c = useContext(PlayerCtx); if (!c) throw new Error('usePlayer outside PlayerProvider'); return c; };
const KEY = 'maro-player-v1';

export function PlayerProvider({ children }: { children: ReactNode }) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [queue, setQueue] = useState<Track[]>([]); const [index, setIndex] = useState(0); const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0); const [duration, setDuration] = useState(0); const [volume, setVol] = useState(1);
  const [shuffle, setShuffle] = useState(false); const [repeat, setRepeat] = useState<Repeat>('off');
  const listened = useRef(0); const reported = useRef<string | null>(null); const lastT = useRef(0); const restoreAt = useRef(0);
  const current = queue[index] ?? null;

  // Persist queue/position/preferences (not auto-resuming playback, which browsers block anyway).
  useEffect(() => { try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s?.queue?.length) { setQueue(s.queue); setIndex(Math.min(s.index || 0, s.queue.length - 1)); restoreAt.current = s.progress || 0; } if (s) { setVol(s.volume ?? 1); setShuffle(!!s.shuffle); setRepeat(s.repeat || 'off'); } } catch { /* ignore */ } }, []);
  useEffect(() => { const t = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify({ queue: queue.slice(0, 200), index, progress: Math.floor(progress), volume, shuffle, repeat })); } catch { /* storage unavailable */ } }, 500); return () => clearTimeout(t); }, [queue, index, progress, volume, shuffle, repeat]);

  const load = useCallback((t: Track | null, autoplay: boolean) => {
    const a = audio.current; if (!a || !t?.storage_path) return;
    a.src = trackUrl(t); listened.current = 0; reported.current = null; lastT.current = 0;
    if (restoreAt.current) { const at = restoreAt.current; restoreAt.current = 0; a.addEventListener('loadedmetadata', () => { a.currentTime = at; }, { once: true }); }
    if (autoplay) a.play().catch(() => setPlaying(false));
  }, []);
  const lastId = useRef<string | null>(null);
  useEffect(() => { if (current && current.id !== lastId.current) { const first = lastId.current === null; lastId.current = current.id; load(current, !first || playing); } }, [current, load, playing]);

  const advance = useCallback((dir: 1 | -1, auto = false) => {
    setIndex((i) => {
      const n = queue.length; if (!n) return i;
      if (auto && repeat === 'one') { audio.current && (audio.current.currentTime = 0, audio.current.play().catch(() => {})); return i; }
      if (shuffle && n > 1 && dir === 1) { let r = i; while (r === i) r = Math.floor(Math.random() * n); return r; }
      const ni = i + dir; if (ni >= n) { if (repeat === 'all' || !auto) return 0; setPlaying(false); return i; } if (ni < 0) return n - 1; return ni;
    });
  }, [queue.length, repeat, shuffle]);

  useEffect(() => {
    const a = new Audio(); a.preload = 'metadata'; audio.current = a;
    const onTime = () => { setProgress(a.currentTime); const d = a.currentTime - lastT.current; if (d > 0 && d < 1.5 && !a.paused) listened.current += d; lastT.current = a.currentTime; };
    a.addEventListener('timeupdate', onTime); a.addEventListener('durationchange', () => setDuration(a.duration || 0));
    a.addEventListener('play', () => setPlaying(true)); a.addEventListener('pause', () => setPlaying(false));
    return () => { a.pause(); a.src = ''; };
  }, []);
  useEffect(() => { const a = audio.current; if (!a) return; const onEnd = () => advance(1, true); a.addEventListener('ended', onEnd); return () => a.removeEventListener('ended', onEnd); }, [advance]);
  useEffect(() => { if (audio.current) audio.current.volume = volume; }, [volume]);

  // Report a play after 20s of actual listening; the server validates and de-duplicates.
  useEffect(() => { if (!current || reported.current === current.id) return; if (progress > 0 && listened.current >= 20) { reported.current = current.id; api(`/music/${current.id}/play`, { body: { session: sessionKey(), seconds: Math.round(listened.current) } }).catch(() => {}); } }, [progress, current]);

  // Background playback + lock-screen controls where supported.
  useEffect(() => {
    if (!('mediaSession' in navigator) || !current) return; const ms = navigator.mediaSession;
    ms.metadata = new MediaMetadata({ title: current.title, artist: current.artist?.name ?? '', album: current.album?.title ?? '', artwork: current.cover_url ? [{ src: current.cover_url }] : [] });
    ms.setActionHandler('play', () => audio.current?.play()); ms.setActionHandler('pause', () => audio.current?.pause());
    ms.setActionHandler('previoustrack', () => advance(-1)); ms.setActionHandler('nexttrack', () => advance(1));
    ms.setActionHandler('seekto', (d) => { if (audio.current && d.seekTime != null) audio.current.currentTime = d.seekTime; });
  }, [current, advance]);

  const value = useMemo<Ctx>(() => ({
    queue, index, current, playing, progress, duration, volume, shuffle, repeat,
    play: (q, i = 0) => { setQueue(q.filter((t) => t.storage_path)); setIndex(i); lastId.current = null; setPlaying(true); },
    toggle: () => { const a = audio.current; if (!a || !current) return; if (a.paused) { if (!a.src) load(current, true); else a.play().catch(() => {}); } else a.pause(); },
    next: () => advance(1), prev: () => { if (audio.current && audio.current.currentTime > 4) audio.current.currentTime = 0; else advance(-1); },
    seek: (t) => { if (audio.current) audio.current.currentTime = t; }, setVolume: setVol, toggleShuffle: () => setShuffle((s) => !s), cycleRepeat: () => setRepeat((r) => (r === 'off' ? 'all' : r === 'all' ? 'one' : 'off')),
    enqueue: (t) => setQueue((q) => (q.some((x) => x.id === t.id) ? q : [...q, t])), removeAt: (i) => setQueue((q) => q.filter((_, k) => k !== i)), jump: (i) => { setIndex(i); lastId.current = null; setPlaying(true); },
    clear: () => { audio.current?.pause(); setQueue([]); setIndex(0); lastId.current = null; },
  }), [queue, index, current, playing, progress, duration, volume, shuffle, repeat, advance, load]);

  return <PlayerCtx.Provider value={value}>{children}</PlayerCtx.Provider>;
}

export function MiniPlayer() {
  const p = usePlayer(); const [open, setOpen] = useState(false);
  if (!p.current) return null; const t = p.current;
  return (
    <>
      <div className="fixed inset-x-2 bottom-[calc(3.5rem+env(safe-area-inset-bottom)+0.5rem)] z-40 rounded-2xl border border-ink-600 bg-ink-800/95 p-2 shadow-xl backdrop-blur md:inset-x-auto md:bottom-4 md:right-4 md:w-[380px]" role="region" aria-label="Music player">
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {t.cover_url ? <img src={t.cover_url} alt="" className="h-11 w-11 rounded-lg object-cover" /> : <div className="grid h-11 w-11 place-items-center rounded-lg bg-ink-600"><ListMusic size={18} /></div>}
          <button onClick={() => setOpen(true)} className="min-w-0 flex-1 text-left" aria-label="Open player"><p className="truncate text-sm font-medium">{t.title}</p><p className="truncate text-xs text-mute">{t.artist?.name}</p></button>
          <button aria-label="Previous" onClick={p.prev} className="rounded-lg p-2 text-mute hover:text-paper"><SkipBack size={18} /></button>
          <button aria-label={p.playing ? 'Pause' : 'Play'} onClick={p.toggle} className="grid h-10 w-10 place-items-center rounded-full bg-saffron text-ink-950">{p.playing ? <Pause size={18} /> : <Play size={18} />}</button>
          <button aria-label="Next" onClick={p.next} className="rounded-lg p-2 text-mute hover:text-paper"><SkipForward size={18} /></button>
          <button aria-label="Close player" onClick={p.clear} className="rounded-lg p-2 text-mute hover:text-paper"><X size={16} /></button>
        </div>
        <input aria-label="Seek" type="range" min={0} max={Math.max(p.duration, 1)} step={1} value={Math.min(p.progress, p.duration || 0)} onChange={(e) => p.seek(+e.target.value)} className="mt-1 h-1 w-full accent-[#F5A524]" />
      </div>
      {open && <FullPlayer onClose={() => setOpen(false)} />}
    </>
  );
}

function FullPlayer({ onClose }: { onClose: () => void }) {
  const p = usePlayer(); const t = p.current!;
  return (
    <Modal title="Now playing" onClose={onClose} wide>
      <div className="flex flex-col gap-4 sm:flex-row">
        <div className="sm:w-56 sm:shrink-0">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {t.cover_url ? <img src={t.cover_url} alt={`${t.title} artwork`} className="aspect-square w-full rounded-2xl object-cover" /> : <div className="grid aspect-square w-full place-items-center rounded-2xl bg-ink-700"><ListMusic size={40} /></div>}
          <p className="mt-3 truncate text-lg font-semibold">{t.title}{t.explicit && <span className="ml-2 rounded bg-ink-600 px-1.5 py-0.5 text-[10px]">E</span>}</p>
          {t.artist && <Link onClick={onClose} href={`/music/artist/${t.artist.id}`} className="text-sm text-mute hover:text-saffron">{t.artist.name}</Link>}
          <div className="mt-3"><input aria-label="Seek" type="range" min={0} max={Math.max(p.duration, 1)} step={1} value={Math.min(p.progress, p.duration || 0)} onChange={(e) => p.seek(+e.target.value)} className="w-full accent-[#F5A524]" /><div className="flex justify-between text-xs text-mute"><span>{fmtDuration(p.progress)}</span><span>{fmtDuration(p.duration)}</span></div></div>
          <div className="mt-2 flex items-center justify-between">
            <button aria-pressed={p.shuffle} aria-label="Shuffle" onClick={p.toggleShuffle} className={`rounded-lg p-2 ${p.shuffle ? 'text-saffron' : 'text-mute'}`}><Shuffle size={18} /></button>
            <button aria-label="Previous" onClick={p.prev} className="p-2"><SkipBack size={22} /></button>
            <button aria-label={p.playing ? 'Pause' : 'Play'} onClick={p.toggle} className="grid h-12 w-12 place-items-center rounded-full bg-saffron text-ink-950">{p.playing ? <Pause size={22} /> : <Play size={22} />}</button>
            <button aria-label="Next" onClick={p.next} className="p-2"><SkipForward size={22} /></button>
            <button aria-label={`Repeat ${p.repeat}`} onClick={p.cycleRepeat} className={`rounded-lg p-2 ${p.repeat !== 'off' ? 'text-saffron' : 'text-mute'}`}>{p.repeat === 'one' ? <Repeat1 size={18} /> : <Repeat size={18} />}</button>
          </div>
          <div className="mt-2 flex items-center gap-2 text-mute">{p.volume === 0 ? <VolumeX size={16} /> : <Volume2 size={16} />}<input aria-label="Volume" type="range" min={0} max={1} step={0.05} value={p.volume} onChange={(e) => p.setVolume(+e.target.value)} className="w-full accent-[#F5A524]" /></div>
        </div>
        <div className="min-w-0 flex-1"><h3 className="mb-2 text-sm font-semibold text-mute">Queue ({p.queue.length})</h3>
          <ul className="max-h-80 space-y-1 overflow-y-auto">{p.queue.map((q, i) => <li key={q.id + i} className={`flex items-center gap-2 rounded-lg px-2 py-1.5 ${i === p.index ? 'bg-saffron-soft' : 'hover:bg-ink-700'}`}>
            <button onClick={() => p.jump(i)} className="min-w-0 flex-1 text-left"><p className={`truncate text-sm ${i === p.index ? 'text-saffron' : ''}`}>{q.title}</p><p className="truncate text-xs text-mute">{q.artist?.name}</p></button>
            <button aria-label={`Remove ${q.title} from queue`} onClick={() => p.removeAt(i)} className="p-1 text-mute hover:text-paper"><X size={14} /></button></li>)}</ul>
          {t.downloadable && t.storage_path && <a className="btn btn-ghost mt-3" href={trackUrl(t)} download>Download (allowed by artist)</a>}
        </div>
      </div>
    </Modal>
  );
}
