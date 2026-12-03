'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Eye, Flag, Pause, Play, Send, Trash2, X, Volume2, VolumeX } from 'lucide-react';
import { api, fmtDuration, timeAgo, uploadFile } from '@/lib/m/client';
import { Avatar, Modal, ProgressBar, Spinner, useRequireLogin, useToast, useViewer } from './ui';
import { ReportModal } from './content';
import { trackUrl, type Track } from './player';

export const BACKGROUNDS = ['#0B0E13', '#1d4ed8', '#be185d', '#047857', '#b45309', '#7c3aed', 'linear-gradient(160deg,#f5a524,#e5484d)', 'linear-gradient(160deg,#0ea5a4,#2563eb)', 'linear-gradient(160deg,#4c1d95,#be185d)', 'linear-gradient(160deg,#14532d,#65a30d)'];
export const FONTS = [{ id: 'sans', label: 'Clean', css: 'ui-sans-serif, system-ui, sans-serif' }, { id: 'serif', label: 'Serif', css: 'Georgia, serif' }, { id: 'mono', label: 'Mono', css: 'ui-monospace, monospace' }, { id: 'hand', label: 'Hand', css: '"Comic Sans MS", cursive' }];
type Style = { bg?: string; font?: string; align?: 'left' | 'center' | 'right'; size?: number; color?: string; tx?: number; ty?: number; zoom?: number; px?: number; py?: number };

/** Renders any story (editor preview + viewer). Text is positioned by percentages so it matches across screen sizes. */
export function StoryCanvas({ type, text, style, mediaUrl, videoRef, muted, onVideoEnd, onDrag }: { type: string; text?: string | null; style: Style; mediaUrl?: string | null; videoRef?: React.RefObject<HTMLVideoElement | null>; muted?: boolean; onVideoEnd?: () => void; onDrag?: (x: number, y: number) => void }) {
  const box = useRef<HTMLDivElement>(null); const font = FONTS.find((f) => f.id === style.font)?.css ?? FONTS[0].css;
  const media: React.CSSProperties = { transform: `scale(${style.zoom ?? 1})`, objectPosition: `${style.px ?? 50}% ${style.py ?? 50}%` };
  const drag = (e: React.PointerEvent) => { if (!onDrag || !box.current) return; (e.target as HTMLElement).setPointerCapture(e.pointerId); const move = (ev: PointerEvent) => { const r = box.current!.getBoundingClientRect(); onDrag(Math.min(95, Math.max(5, ((ev.clientX - r.left) / r.width) * 100)), Math.min(95, Math.max(5, ((ev.clientY - r.top) / r.height) * 100))); }; const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); }; window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); };
  return (
    <div ref={box} className="relative h-full w-full overflow-hidden" style={{ background: type === 'text' ? style.bg ?? BACKGROUNDS[0] : '#000' }}>
      {type === 'image' && mediaUrl && /* eslint-disable-next-line @next/next/no-img-element */ <img src={mediaUrl} alt="" className="h-full w-full object-cover" style={media} />}
      {type === 'video' && mediaUrl && <video ref={videoRef as any} src={mediaUrl} className="h-full w-full object-cover" style={media} playsInline muted={muted} onEnded={onVideoEnd} />}
      {text && <div onPointerDown={drag} className={`absolute max-w-[88%] -translate-x-1/2 -translate-y-1/2 whitespace-pre-wrap break-words px-2 ${onDrag ? 'cursor-move touch-none outline-dashed outline-1 outline-white/40' : ''}`} style={{ left: `${style.tx ?? 50}%`, top: `${style.ty ?? 50}%`, fontFamily: font, fontSize: `${style.size ?? 28}px`, textAlign: style.align ?? 'center', color: style.color ?? '#fff', textShadow: '0 1px 6px rgba(0,0,0,.6)', lineHeight: 1.2, fontWeight: 600 }}>{text}</div>}
    </div>
  );
}

function MusicPicker({ onPick }: { onPick: (t: Track) => void }) {
  const [q, setQ] = useState(''); const [res, setRes] = useState<Track[]>([]); const [busy, setBusy] = useState(false);
  useEffect(() => { const t = setTimeout(async () => { setBusy(true); try { const r = q.trim().length >= 2 ? (await api(`/search?q=${encodeURIComponent(q)}&tab=music&limit=10`)).tracks : (await api('/music?section=trending&limit=10')).items; setRes(r); } catch { setRes([]); } setBusy(false); }, 300); return () => clearTimeout(t); }, [q]);
  return <div><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search music" aria-label="Search music" className="input" />{busy ? <Spinner /> : <ul className="mt-2 max-h-52 space-y-1 overflow-y-auto">{res.map((t) => <li key={t.id}><button onClick={() => onPick(t)} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-ink-700"><span className="min-w-0 flex-1"><span className="block truncate text-sm">{t.title}</span><span className="block truncate text-xs text-mute">{t.artist?.name}</span></span></button></li>)}{!res.length && <li className="py-3 text-center text-sm text-mute">No music found.</li>}</ul>}</div>;
}

export function StoryEditor({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const toast = useToast(); const [type, setType] = useState<'text' | 'image' | 'video'>('text'); const [text, setText] = useState(''); const [style, setStyle] = useState<Style>({ bg: BACKGROUNDS[0], font: 'sans', align: 'center', size: 28, color: '#ffffff', tx: 50, ty: 50, zoom: 1, px: 50, py: 50 });
  const [file, setFile] = useState<File | null>(null); const [preview, setPreview] = useState<string | null>(null); const [track, setTrack] = useState<Track | null>(null); const [musicVol, setMusicVol] = useState(0.8); const [origVol, setOrigVol] = useState(1); const [mute, setMute] = useState(false);
  const [audience, setAudience] = useState('followers'); const [busy, setBusy] = useState(false); const [pct, setPct] = useState(0); const [pickMusic, setPickMusic] = useState(false); const vref = useRef<HTMLVideoElement>(null); const aud = useRef<HTMLAudioElement>(null);
  const set = (p: Partial<Style>) => setStyle((s) => ({ ...s, ...p }));
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  useEffect(() => { if (vref.current) vref.current.volume = mute ? 0 : origVol; }, [origVol, mute, preview]);
  useEffect(() => { if (aud.current) aud.current.volume = musicVol; }, [musicVol, track]);
  const choose = (f: File | null) => { if (!f) return; const isV = f.type.startsWith('video/'); if (!/^(image\/(png|jpe?g|webp)|video\/(mp4|webm|quicktime))$/.test(f.type)) return toast('err', 'Use a PNG, JPG, WebP, MP4, WebM or MOV file.'); if (f.size > (isV ? 100 : 10) * 1048576) return toast('err', `Too large (max ${isV ? 100 : 10} MB).`); if (isV) { const el = document.createElement('video'); el.preload = 'metadata'; el.onloadedmetadata = () => { if (el.duration > 60) toast('err', 'Story videos are best under 60 seconds.'); URL.revokeObjectURL(el.src); }; el.src = URL.createObjectURL(f); } setFile(f); setType(isV ? 'video' : 'image'); setPreview(URL.createObjectURL(f)); };
  const publish = async () => {
    if (type === 'text' && !text.trim()) return toast('err', 'Write something first.'); if (type !== 'text' && !file) return toast('err', 'Choose a file.'); setBusy(true);
    try { let path: string | undefined; if (file) { const up = await uploadFile(file, 'story-media', setPct); path = up.path; }
      await api('/stories', { body: { story_type: type, text_content: text, style, path, mime: file?.type, music_track_id: track?.id, music_volume: musicVol, original_volume: origVol, mute_original: mute, audience } }); toast('ok', 'Story shared. It disappears after 24 hours.'); onDone(); onClose(); }
    catch (e) { toast('err', e instanceof Error ? e.message : 'Could not publish'); setBusy(false); }
  };
  return (
    <Modal title="Create story" onClose={onClose} wide>
      <div className="grid gap-4 sm:grid-cols-[220px_1fr]">
        <div><div className="aspect-[9/16] w-full overflow-hidden rounded-2xl border border-ink-600"><StoryCanvas type={type} text={text} style={style} mediaUrl={preview} videoRef={vref} muted={mute} onDrag={(x, y) => set({ tx: x, ty: y })} /></div>
          {type === 'video' && preview && <button className="btn btn-ghost mt-2 w-full" onClick={() => { const v = vref.current; if (!v) return; if (v.paused) { v.play(); aud.current?.play().catch(() => {}); } else { v.pause(); aud.current?.pause(); } }}>Preview playback</button>}
          {track && <audio ref={aud} src={trackUrl(track)} loop />}</div>
        <div className="space-y-3">
          <div className="flex gap-2" role="tablist" aria-label="Story type">{(['text', 'image', 'video'] as const).map((t) => <button key={t} role="tab" aria-selected={type === t} className="chip" aria-pressed={type === t} onClick={() => { setType(t); if (t === 'text') { setFile(null); setPreview(null); } }}>{t[0].toUpperCase() + t.slice(1)}</button>)}</div>
          {type !== 'text' && <label className="btn btn-ghost cursor-pointer">{file ? file.name.slice(0, 28) : `Choose ${type}`}<input type="file" hidden accept={type === 'image' ? 'image/png,image/jpeg,image/webp' : 'video/mp4,video/webm,video/quicktime'} onChange={(e) => choose(e.target.files?.[0] ?? null)} /></label>}
          <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={700} rows={3} placeholder={type === 'text' ? 'Type your story…' : 'Add text (drag it in the preview)'} className="input" aria-label="Story text" />
          <div className="flex flex-wrap items-center gap-2 text-xs"><select aria-label="Font" value={style.font} onChange={(e) => set({ font: e.target.value })} className="rounded-lg border border-ink-600 bg-ink-900 px-2 py-1.5">{FONTS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}</select>
            {(['left', 'center', 'right'] as const).map((a) => <button key={a} className="chip !min-h-[32px]" aria-pressed={style.align === a} onClick={() => set({ align: a })}>{a}</button>)}
            <label className="flex items-center gap-1">Size<input type="range" min={16} max={64} value={style.size} onChange={(e) => set({ size: +e.target.value })} aria-label="Text size" /></label>
            <label className="flex items-center gap-1">Color<input type="color" value={style.color} onChange={(e) => set({ color: e.target.value })} aria-label="Text color" /></label></div>
          {type === 'text' && <div className="flex flex-wrap gap-2" aria-label="Background">{BACKGROUNDS.map((b) => <button key={b} aria-label={`Background ${b}`} aria-pressed={style.bg === b} onClick={() => set({ bg: b })} className={`h-8 w-8 rounded-full border-2 ${style.bg === b ? 'border-white' : 'border-transparent'}`} style={{ background: b }} />)}</div>}
          {type !== 'text' && <div className="flex flex-wrap gap-3 text-xs"><label className="flex items-center gap-1">Zoom<input type="range" min={1} max={3} step={0.05} value={style.zoom} onChange={(e) => set({ zoom: +e.target.value })} /></label><label className="flex items-center gap-1">Left/right<input type="range" min={0} max={100} value={style.px} onChange={(e) => set({ px: +e.target.value })} /></label><label className="flex items-center gap-1">Up/down<input type="range" min={0} max={100} value={style.py} onChange={(e) => set({ py: +e.target.value })} /></label></div>}
          <div className="rounded-xl border border-ink-700 p-3"><div className="flex items-center justify-between"><p className="text-sm font-medium">Music</p>{track ? <button className="text-xs text-saffron" onClick={() => setTrack(null)}>Remove</button> : <button className="text-xs text-saffron" onClick={() => setPickMusic(!pickMusic)}>{pickMusic ? 'Close' : 'Add music'}</button>}</div>
            {track && <p className="mt-1 text-xs text-mute">{track.title} · {track.artist?.name}</p>}{pickMusic && !track && <div className="mt-2"><MusicPicker onPick={(t) => { setTrack(t); setPickMusic(false); }} /></div>}
            {track && <label className="mt-2 flex items-center gap-2 text-xs">Music volume<input type="range" min={0} max={1} step={0.05} value={musicVol} onChange={(e) => setMusicVol(+e.target.value)} className="flex-1" /></label>}
            {type === 'video' && <div className="mt-2 flex items-center gap-2 text-xs"><button className="chip !min-h-[32px]" aria-pressed={mute} onClick={() => setMute(!mute)}>{mute ? <VolumeX size={14} /> : <Volume2 size={14} />} Mute original</button><label className="flex flex-1 items-center gap-2">Original volume<input disabled={mute} type="range" min={0} max={1} step={0.05} value={origVol} onChange={(e) => setOrigVol(+e.target.value)} className="flex-1" /></label></div>}</div>
          <label className="flex items-center gap-2 text-sm">Audience<select value={audience} onChange={(e) => setAudience(e.target.value)} className="rounded-lg border border-ink-600 bg-ink-900 px-2 py-1.5"><option value="followers">Followers</option><option value="close_friends">Close friends</option><option value="public">Everyone</option></select></label>
          {busy && <ProgressBar pct={pct} label="Uploading" />}
          <div className="flex justify-end gap-2"><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy} onClick={publish}>Share story</button></div></div>
      </div>
    </Modal>
  );
}

export type Group = { author: { id: string; username: string; display_name: string; avatar_url: string | null }; stories: any[]; unseen: boolean; mine: boolean };

export function StoryViewer({ groups, start, onClose, onChanged }: { groups: Group[]; start: number; onClose: () => void; onChanged: () => void }) {
  const toast = useToast(); const login = useRequireLogin(); const viewer = useViewer(); const [g, setG] = useState(start); const [i, setI] = useState(0); const [paused, setPaused] = useState(false); const [prog, setProg] = useState(0); const [reply, setReply] = useState(''); const [viewers, setViewers] = useState<any[] | null>(null); const [report, setReport] = useState(false);
  const group = groups[g]; const story = group?.stories[i]; const vref = useRef<HTMLVideoElement>(null); const aud = useRef<HTMLAudioElement>(null);
  const DUR = 6000;
  const next = useCallback(() => { if (i < group.stories.length - 1) { setI(i + 1); setProg(0); } else if (g < groups.length - 1) { setG(g + 1); setI(0); setProg(0); } else { onClose(); } }, [i, g, group, groups.length, onClose]);
  const prev = () => { if (i > 0) { setI(i - 1); setProg(0); } else if (g > 0) { setG(g - 1); setI(0); setProg(0); } };
  useEffect(() => { if (!story) return; setViewers(null); if (!group.mine) api(`/stories/${story.id}`, { body: { action: 'view' } }).catch(() => {}); }, [story?.id]); // eslint-disable-line
  // Attached music plays with the story and follows pause/resume.
  useEffect(() => { const a = aud.current; if (!a) return; a.volume = story?.music_volume ?? 0.8; if (paused || viewers || report) a.pause(); else a.play().catch(() => {}); }, [paused, viewers, report, story?.id]); // eslint-disable-line
  // progress timer; video stories follow video progress
  useEffect(() => { if (!story || paused || viewers || report) return; if (story.story_type === 'video') return; const t = setInterval(() => setProg((p) => { const n = p + 100 / (DUR / 100); if (n >= 100) { clearInterval(t); setTimeout(next, 0); return 100; } return n; }), 100); return () => clearInterval(t); }, [story, paused, next, viewers, report]);
  useEffect(() => { const v = vref.current; if (!v) return; if (paused || viewers || report) v.pause(); else v.play().catch(() => {}); if (story) v.volume = story.mute_original ? 0 : story.original_volume; }, [paused, story, viewers, report]);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); if (e.key === 'ArrowRight') next(); if (e.key === 'ArrowLeft') prev(); if (e.key === ' ') { e.preventDefault(); setPaused((p) => !p); } }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }); // eslint-disable-line
  if (!story) return null;
  const react = async (emoji: string) => { if (!login()) return; try { await api(`/stories/${story.id}`, { body: { action: 'react', emoji } }); toast('ok', `Sent ${emoji}`); } catch (e) { toast('err', e instanceof Error ? e.message : 'Failed'); } };
  const sendReply = async () => { if (!login() || !reply.trim()) return; try { await api(`/stories/${story.id}`, { body: { action: 'reply', text: reply } }); setReply(''); toast('ok', 'Reply sent in Messages.'); } catch (e) { toast('err', e instanceof Error ? e.message : 'Failed'); } };
  const showViewers = async () => { setPaused(true); try { setViewers((await api(`/stories/${story.id}`)).viewers); } catch { toast('err', 'Could not load viewers'); setPaused(false); } };
  const del = async () => { if (!confirm('Delete this story?')) return; try { await api(`/stories/${story.id}`, { method: 'DELETE' }); toast('ok', 'Story deleted.'); onChanged(); onClose(); } catch { toast('err', 'Could not delete'); } };
  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black" role="dialog" aria-modal="true" aria-label={`Story by ${group.author.display_name}`}>
      <div className="relative h-full w-full max-w-[460px] bg-ink-900 sm:h-[94dvh] sm:overflow-hidden sm:rounded-2xl">
        <div className="absolute inset-x-0 top-0 z-10 flex gap-1 p-2">{group.stories.map((s, k) => <div key={s.id} className="h-1 flex-1 overflow-hidden rounded bg-white/30"><div className="h-full bg-white" style={{ width: `${k < i ? 100 : k === i ? prog : 0}%` }} /></div>)}</div>
        <div className="absolute inset-x-0 top-4 z-10 flex items-center gap-2 p-3"><Avatar src={group.author.avatar_url} name={group.author.display_name} size={34} /><div className="min-w-0 flex-1 text-sm"><p className="truncate font-medium">{group.author.display_name}</p><p className="text-xs text-white/70">{timeAgo(story.created_at)}</p></div>
          <button aria-label={paused ? 'Resume' : 'Pause'} onClick={() => setPaused(!paused)} className="p-2">{paused ? <Play size={18} /> : <Pause size={18} />}</button>
          {group.mine ? <button aria-label="Delete story" onClick={del} className="p-2"><Trash2 size={18} /></button> : <button aria-label="Report story" onClick={() => { setPaused(true); setReport(true); }} className="p-2"><Flag size={18} /></button>}
          <button aria-label="Close" onClick={onClose} className="p-2"><X size={20} /></button></div>
        <div className="absolute inset-0"><StoryCanvas type={story.story_type} text={story.text_content} style={story.style ?? {}} mediaUrl={story.media_url} videoRef={vref} onVideoEnd={next} /></div>
        {story.story_type === 'video' && <VideoProgress vref={vref} setProg={setProg} />}
        <button aria-label="Previous story" onClick={prev} className="absolute inset-y-16 left-0 z-[5] w-1/3" /><button aria-label="Next story" onClick={next} className="absolute inset-y-16 right-0 z-[5] w-1/3" onPointerDown={() => {}} />
        <button aria-label="Previous" onClick={prev} className="absolute left-2 top-1/2 z-10 hidden rounded-full bg-black/50 p-2 sm:block"><ChevronLeft size={20} /></button><button aria-label="Next" onClick={next} className="absolute right-2 top-1/2 z-10 hidden rounded-full bg-black/50 p-2 sm:block"><ChevronRight size={20} /></button>
        <div className="absolute inset-x-0 bottom-0 z-10 space-y-2 bg-gradient-to-t from-black/80 to-transparent p-3 pt-10">
          {group.mine ? <button onClick={showViewers} className="mx-auto flex items-center gap-2 text-sm"><Eye size={16} /> {story.views_count} view{story.views_count === 1 ? '' : 's'}</button>
            : <><div className="flex justify-center gap-3 text-2xl">{['❤️', '😂', '😮', '😢', '🔥', '👏'].map((e) => <button key={e} aria-label={`React ${e}`} onClick={() => react(e)}>{e}</button>)}</div>
              <div className="flex gap-2"><input value={reply} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)} onChange={(e) => setReply(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && sendReply()} placeholder={viewer.id ? `Reply to ${group.author.display_name}…` : 'Log in to reply'} aria-label="Reply to story" className="input !bg-black/50" /><button aria-label="Send reply" onClick={sendReply} className="btn btn-primary"><Send size={16} /></button></div></>}
        </div>
        {story.track?.storage_path && <><audio ref={aud} key={story.id} src={trackUrl(story.track)} loop autoPlay /><p className="absolute bottom-24 left-3 z-10 max-w-[80%] truncate rounded-full bg-black/60 px-3 py-1 text-xs">♪ {story.track.title} · {story.track.artist?.name}</p></>}
      </div>
      {viewers && <Modal title={`Viewers (${viewers.length})`} onClose={() => { setViewers(null); setPaused(false); }}>{viewers.length ? <ul className="space-y-2">{viewers.map((v) => <li key={v.viewer_id} className="flex items-center gap-3"><Avatar src={v.profile?.avatar_url} name={v.profile?.display_name} size={32} /><span className="flex-1 truncate text-sm">{v.profile?.display_name ?? 'User'}</span>{v.emoji && <span>{v.emoji}</span>}<span className="text-xs text-mute">{timeAgo(v.viewed_at)}</span></li>)}</ul> : <p className="text-sm text-mute">No views yet.</p>}</Modal>}
      {report && <ReportModal target={{ type: 'story', id: story.id }} onClose={() => { setReport(false); setPaused(false); }} />}
    </div>
  );
}
function VideoProgress({ vref, setProg }: { vref: React.RefObject<HTMLVideoElement | null>; setProg: (n: number) => void }) {
  useEffect(() => { const v = vref.current; if (!v) return; const h = () => v.duration && setProg((v.currentTime / v.duration) * 100); v.addEventListener('timeupdate', h); return () => v.removeEventListener('timeupdate', h); }, [vref, setProg]);
  return null;
}
void fmtDuration;
