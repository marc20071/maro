'use client';
import { useEffect, useRef, useState } from 'react';
import { Mic, Pause, Play, Send, Square, Trash2 } from 'lucide-react';
import { fmtDuration, privateUrl } from '@/lib/m/client';
import { useToast } from './ui';

const SPEEDS = [1, 1.5, 2];
export function Waveform({ bars, progress = 0, onSeek }: { bars: number[]; progress?: number; onSeek?: (f: number) => void }) {
  return <div className="flex h-8 flex-1 cursor-pointer items-center gap-[2px]" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); onSeek?.((e.clientX - r.left) / r.width); }} role="slider" aria-label="Audio progress" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100} tabIndex={0}>
    {(bars.length ? bars : Array(32).fill(30)).map((b, i) => <span key={i} className={`w-[3px] rounded-full ${i / (bars.length || 32) < progress ? 'bg-saffron' : 'bg-white/40'}`} style={{ height: `${Math.max(12, b)}%` }} />)}</div>;
}

/** Playback for a voice note: play/pause, waveform progress, speed. Private bucket => signed URL fetched on demand. */
export function VoicePlayer({ bucket, path, bars, duration, src }: { bucket?: string; path?: string; bars?: number[] | null; duration?: number | null; src?: string }) {
  const [url, setUrl] = useState<string | null>(src ?? null); const a = useRef<HTMLAudioElement>(null); const [playing, setPlaying] = useState(false); const [t, setT] = useState(0); const [d, setD] = useState(duration ?? 0); const [speed, setSpeed] = useState(1); const toast = useToast();
  const ensure = async () => { if (url) return url; if (!bucket || !path) return null; const u = await privateUrl(bucket, path); if (!u) toast('err', 'Could not load audio'); setUrl(u); return u; };
  const toggle = async () => { const u = await ensure(); if (!u) return; setTimeout(() => { const el = a.current; if (!el) return; if (el.paused) el.play().catch(() => toast('err', 'Playback blocked by the browser')); else el.pause(); }, 0); };
  useEffect(() => { if (a.current) a.current.playbackRate = speed; }, [speed, url]);
  return <div className="flex min-w-[210px] items-center gap-2">
    <button aria-label={playing ? 'Pause voice note' : 'Play voice note'} onClick={toggle} className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/20">{playing ? <Pause size={16} /> : <Play size={16} />}</button>
    <Waveform bars={bars ?? []} progress={d ? t / d : 0} onSeek={(f) => { if (a.current && d) a.current.currentTime = f * d; }} />
    <span className="w-10 text-right text-[11px] tabular-nums">{fmtDuration(playing || t ? t : d)}</span>
    <button aria-label={`Playback speed ${speed}x`} onClick={() => setSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length])} className="rounded bg-white/15 px-1.5 text-[11px]">{speed}×</button>
    {url && <audio ref={a} src={url} preload="metadata" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => { setPlaying(false); setT(0); }} onTimeUpdate={(e) => setT(e.currentTarget.currentTime)} onLoadedMetadata={(e) => Number.isFinite(e.currentTarget.duration) && setD(e.currentTarget.duration)} />}
  </div>;
}

/** Recording UI: record -> stop -> preview -> send/cancel. Handles permission and device errors. */
export function VoiceRecorder({ onSend, onCancel }: { onSend: (blob: Blob, seconds: number, bars: number[]) => Promise<void>; onCancel: () => void }) {
  const toast = useToast(); const [state, setState] = useState<'idle' | 'recording' | 'preview'>('idle'); const [secs, setSecs] = useState(0); const [blob, setBlob] = useState<Blob | null>(null); const [url, setUrl] = useState<string | null>(null); const [bars, setBars] = useState<number[]>([]); const [live, setLive] = useState<number[]>([]); const [sending, setSending] = useState(false);
  const rec = useRef<MediaRecorder | null>(null); const stream = useRef<MediaStream | null>(null); const chunks = useRef<Blob[]>([]); const raf = useRef(0); const timer = useRef<ReturnType<typeof setInterval> | null>(null); const samples = useRef<number[]>([]); const start = useRef(0); const ctx = useRef<AudioContext | null>(null);
  const cleanup = () => { cancelAnimationFrame(raf.current); if (timer.current !== null) clearInterval(timer.current); stream.current?.getTracks().forEach((t) => t.stop()); ctx.current?.close().catch(() => {}); };
  useEffect(() => () => { cleanup(); if (url) URL.revokeObjectURL(url); }, []); // eslint-disable-line
  const begin = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') return toast('err', 'Voice recording is not supported in this browser.');
    try { const s = await navigator.mediaDevices.getUserMedia({ audio: true }); stream.current = s;
      const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find((m) => MediaRecorder.isTypeSupported(m)); const r = new MediaRecorder(s, mime ? { mimeType: mime } : undefined); rec.current = r; chunks.current = []; samples.current = [];
      r.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      r.onstop = () => { const b = new Blob(chunks.current, { type: (r.mimeType || 'audio/webm').split(';')[0] }); const n = 48; const src = samples.current; const out = Array.from({ length: n }, (_, i) => { const sl = src.slice(Math.floor((i / n) * src.length), Math.max(Math.floor(((i + 1) / n) * src.length), Math.floor((i / n) * src.length) + 1)); return sl.length ? Math.max(...sl) : 10; }); setBars(out); setBlob(b); setUrl(URL.createObjectURL(b)); setState('preview'); cleanup(); };
      const AC = window.AudioContext || (window as any).webkitAudioContext; const ac = new AC(); ctx.current = ac; const an = ac.createAnalyser(); an.fftSize = 256; ac.createMediaStreamSource(s).connect(an); const data = new Uint8Array(an.frequencyBinCount);
      const tick = () => { an.getByteTimeDomainData(data); let m = 0; for (const v of data) m = Math.max(m, Math.abs(v - 128)); const lvl = Math.min(100, Math.round((m / 128) * 160)); samples.current.push(lvl); setLive((l) => [...l.slice(-39), lvl]); raf.current = requestAnimationFrame(tick); }; tick();
      r.start(250); start.current = Date.now(); setSecs(0); setState('recording'); timer.current = setInterval(() => { const sec = Math.floor((Date.now() - start.current) / 1000); setSecs(sec); if (sec >= 300) stop(); }, 250);
    } catch (e: any) { toast('err', e?.name === 'NotAllowedError' ? 'Microphone permission was denied. Allow it in your browser settings.' : e?.name === 'NotFoundError' ? 'No microphone found.' : 'Could not start recording.'); onCancel(); }
  };
  const stop = () => { if (rec.current?.state === 'recording') rec.current.stop(); };
  useEffect(() => { begin(); /* eslint-disable-next-line */ }, []);
  const cancel = () => { if (rec.current?.state === 'recording') { rec.current.onstop = null; rec.current.stop(); } cleanup(); onCancel(); };
  if (state === 'preview' && blob && url) return <div className="flex items-center gap-2 rounded-2xl bg-ink-700 p-2"><button aria-label="Discard recording" onClick={cancel} className="p-2 text-red-300"><Trash2 size={18} /></button><div className="flex-1 rounded-xl bg-ink-600 px-3 py-1"><VoicePlayer src={url} bars={bars} duration={secs} /></div><button aria-label="Send voice note" disabled={sending} onClick={async () => { setSending(true); try { await onSend(blob, secs, bars); } finally { setSending(false); } }} className="grid h-10 w-10 place-items-center rounded-full bg-saffron text-ink-950"><Send size={18} /></button></div>;
  return <div className="flex items-center gap-3 rounded-2xl bg-ink-700 p-2" role="status" aria-label="Recording"><button aria-label="Cancel recording" onClick={cancel} className="p-2 text-red-300"><Trash2 size={18} /></button><span className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-500" /><span className="w-12 text-sm tabular-nums">{fmtDuration(secs)}</span><div className="flex h-8 flex-1 items-center gap-[2px]">{live.map((b, i) => <span key={i} className="w-[3px] rounded-full bg-saffron" style={{ height: `${Math.max(10, b)}%` }} />)}</div><button aria-label="Stop recording" onClick={stop} className="grid h-10 w-10 place-items-center rounded-full bg-red-600"><Square size={16} /></button></div>;
}
export const MicButton = ({ onClick }: { onClick: () => void }) => <button aria-label="Record voice note" onClick={onClick} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-ink-700 text-saffron hover:bg-ink-600"><Mic size={18} /></button>;
