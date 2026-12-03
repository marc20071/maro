'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Heart, ListPlus, MoreHorizontal, Pause, Play, Plus, Flag } from 'lucide-react';
import { api, fmtCount, fmtDuration, probeMedia, uploadFile } from '@/lib/m/client';
import { Modal, ProgressBar, Spinner, useRequireLogin, useToast } from './ui';
import { usePlayer, type Track } from './player';
import { ReportModal } from './content';

export function TrackRow({ t, queue, index, onRemove }: { t: Track; queue: Track[]; index: number; onRemove?: () => void }) {
  const p = usePlayer(); const login = useRequireLogin(); const toast = useToast(); const [liked, setLiked] = useState(!!t.liked); const [likes, setLikes] = useState(t.likes_count ?? 0); const [menu, setMenu] = useState(false); const [add, setAdd] = useState(false); const [report, setReport] = useState(false);
  const isCur = p.current?.id === t.id;
  const like = async () => { if (!login()) return; const on = !liked; setLiked(on); setLikes((n) => n + (on ? 1 : -1)); try { await api(`/music/${t.id}/like`, { method: on ? 'POST' : 'DELETE', body: on ? {} : undefined }); } catch { setLiked(!on); setLikes((n) => n + (on ? -1 : 1)); toast('err', 'Could not update like'); } };
  return (
    <li className={`group flex items-center gap-3 rounded-xl px-2 py-2 ${isCur ? 'bg-saffron-soft' : 'hover:bg-ink-700'}`}>
      <button aria-label={isCur && p.playing ? `Pause ${t.title}` : `Play ${t.title}`} onClick={() => (isCur ? p.toggle() : p.play(queue, index))} className="relative h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-ink-600">
        {t.cover_url && /* eslint-disable-next-line @next/next/no-img-element */ <img src={t.cover_url} alt="" loading="lazy" className="h-full w-full object-cover" />}<span className="absolute inset-0 grid place-items-center bg-black/40 opacity-0 group-hover:opacity-100">{isCur && p.playing ? <Pause size={18} /> : <Play size={18} />}</span></button>
      <div className="min-w-0 flex-1"><p className={`truncate text-sm ${isCur ? 'text-saffron' : ''}`}>{t.title}{t.explicit && <span className="ml-1.5 rounded bg-ink-600 px-1 text-[10px]">E</span>}</p><p className="truncate text-xs text-mute">{t.artist ? <Link href={`/music/artist/${t.artist.id}`} className="hover:text-paper">{t.artist.name}</Link> : null}{t.plays_count ? ` · ${fmtCount(t.plays_count)} plays` : ''}</p></div>
      <span className="hidden text-xs text-mute sm:block">{t.duration_seconds ? fmtDuration(t.duration_seconds) : ''}</span>
      <button aria-label={liked ? 'Unlike' : 'Like'} aria-pressed={liked} onClick={like} className={`p-2 ${liked ? 'text-saffron' : 'text-mute hover:text-paper'}`}><Heart size={17} fill={liked ? 'currentColor' : 'none'} /><span className="sr-only">{likes}</span></button>
      <div className="relative"><button aria-label="More" onClick={() => setMenu(!menu)} className="p-2 text-mute hover:text-paper"><MoreHorizontal size={17} /></button>
        {menu && <div className="absolute right-0 z-20 w-48 rounded-xl border border-ink-600 bg-ink-800 p-1 shadow-xl" onMouseLeave={() => setMenu(false)}>
          <button className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-ink-700" onClick={() => { p.enqueue(t); setMenu(false); toast('ok', 'Added to queue'); }}><ListPlus size={14} /> Add to queue</button>
          <button className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-ink-700" onClick={() => { setMenu(false); login() && setAdd(true); }}><Plus size={14} /> Add to playlist</button>
          <button className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-ink-700" onClick={async () => { setMenu(false); const u = `${location.origin}/music?track=${t.id}`; try { await navigator.clipboard.writeText(u); toast('ok', 'Link copied'); } catch { toast('err', 'Copy failed'); } }}>Copy link</button>
          {onRemove && <button className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-red-300 hover:bg-ink-700" onClick={() => { setMenu(false); onRemove(); }}>Remove from playlist</button>}
          <button className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-ink-700" onClick={() => { setMenu(false); login() && setReport(true); }}><Flag size={14} /> Report</button></div>}</div>
      {add && <AddToPlaylist trackId={t.id} onClose={() => setAdd(false)} />}{report && <ReportModal target={{ type: 'track', id: t.id }} onClose={() => setReport(false)} />}
    </li>
  );
}

export function AddToPlaylist({ trackId, onClose }: { trackId: string; onClose: () => void }) {
  const toast = useToast(); const [lists, setLists] = useState<any[] | null>(null); const [name, setName] = useState('');
  useEffect(() => { api('/playlists?scope=mine').then((r) => setLists(r.items)).catch(() => setLists([])); }, []);
  const add = async (id: string) => { try { await api(`/playlists/${id}`, { method: 'PATCH', body: { add: trackId } }); toast('ok', 'Added to playlist'); onClose(); } catch (e) { toast('err', e instanceof Error ? e.message : 'Failed'); } };
  const create = async () => { if (!name.trim()) return; try { const p = await api('/playlists', { body: { name } }); await add(p.id); } catch (e) { toast('err', e instanceof Error ? e.message : 'Failed'); } };
  return <Modal title="Add to playlist" onClose={onClose}>{!lists ? <Spinner /> : <ul className="max-h-60 space-y-1 overflow-y-auto">{lists.map((l) => <li key={l.id}><button onClick={() => add(l.id)} className="w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-ink-700">{l.name}</button></li>)}{!lists.length && <li className="py-2 text-sm text-mute">No playlists yet.</li>}</ul>}<div className="mt-3 flex gap-2"><input value={name} onChange={(e) => setName(e.target.value)} placeholder="New playlist name" aria-label="New playlist name" className="input" /><button className="btn btn-primary" onClick={create}>Create</button></div></Modal>;
}

const GENRES = ['Afrobeat', 'Gospel', 'Hip-Hop', 'R&B', 'Pop', 'Rock', 'Electronic', 'Reggae', 'Traditional', 'Jazz', 'Classical', 'Other'];
export function UploadTrack({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const toast = useToast(); const [audio, setAudio] = useState<File | null>(null); const [cover, setCover] = useState<File | null>(null); const [dur, setDur] = useState(0); const [busy, setBusy] = useState(false); const [pct, setPct] = useState(0);
  const [f, setF] = useState({ title: '', artist_name: '', artist_bio: '', album: '', album_type: 'single', genre: 'Afrobeat', release_date: new Date().toISOString().slice(0, 10), description: '', lyrics: '', explicit: false, downloadable: false, own: false, copy: false });
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const pickAudio = async (file: File | null) => { if (!file) return; if (!/^audio\/(mpeg|wav|x-wav|flac|aac|mp4|ogg|webm)$/.test(file.type)) return toast('err', 'Use MP3, WAV, FLAC, AAC, M4A, OGG or WebM audio.'); if (file.size > 100 * 1048576) return toast('err', 'Audio files can be at most 100 MB.'); setAudio(file); setDur((await probeMedia(file)).duration); if (!f.title) set({ title: file.name.replace(/\.[^.]+$/, '') }); };
  const submit = async () => {
    if (!audio) return toast('err', 'Choose an audio file.'); if (!f.title.trim()) return toast('err', 'Enter a title.'); if (!f.own || !f.copy) return toast('err', 'Confirm both ownership and copyright declarations.'); setBusy(true);
    try { const up = await uploadFile(audio, 'music', (p) => setPct(Math.round(p * 0.9))); let coverUrl: string | undefined; if (cover) { const c = await uploadFile(cover, 'music-covers'); coverUrl = c.publicUrl ?? undefined; } setPct(95);
      await api('/music', { body: { title: f.title, artist_name: f.artist_name, artist_bio: f.artist_bio, album: f.album, album_type: f.album_type, genre: f.genre, release_date: f.release_date, description: f.description, lyrics: f.lyrics, explicit: f.explicit, downloadable: f.downloadable, ownership_declared: f.own, copyright_declared: f.copy, path: up.path, mime: audio.type, size: audio.size, duration_seconds: dur, cover_url: coverUrl } }); setPct(100); toast('ok', 'Track published.'); onDone(); onClose(); }
    catch (e) { toast('err', e instanceof Error ? e.message : 'Upload failed'); setBusy(false); }
  };
  return (
    <Modal title="Upload music" onClose={onClose} wide>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="btn btn-ghost cursor-pointer justify-start">{audio ? `${audio.name.slice(0, 26)} (${fmtDuration(dur)})` : 'Choose audio file'}<input type="file" hidden accept="audio/mpeg,audio/wav,audio/flac,audio/aac,audio/mp4,audio/ogg,audio/webm" onChange={(e) => pickAudio(e.target.files?.[0] ?? null)} /></label>
        <label className="btn btn-ghost cursor-pointer justify-start">{cover ? cover.name.slice(0, 26) : 'Cover artwork (optional)'}<input type="file" hidden accept="image/png,image/jpeg,image/webp" onChange={(e) => { const x = e.target.files?.[0]; if (x && x.size > 5 * 1048576) toast('err', 'Cover must be under 5 MB'); else setCover(x ?? null); }} /></label>
        <input className="input" placeholder="Track title *" value={f.title} onChange={(e) => set({ title: e.target.value })} maxLength={150} aria-label="Track title" />
        <input className="input" placeholder="Artist name (first upload creates your artist profile)" value={f.artist_name} onChange={(e) => set({ artist_name: e.target.value })} maxLength={80} aria-label="Artist name" />
        <input className="input" placeholder="Album / EP (optional)" value={f.album} onChange={(e) => set({ album: e.target.value })} maxLength={120} aria-label="Album" />
        <div className="flex gap-2"><select className="input" value={f.album_type} onChange={(e) => set({ album_type: e.target.value })} aria-label="Release type"><option value="single">Single</option><option value="ep">EP</option><option value="album">Album</option></select><select className="input" value={f.genre} onChange={(e) => set({ genre: e.target.value })} aria-label="Genre">{GENRES.map((g) => <option key={g}>{g}</option>)}</select></div>
        <label className="text-xs text-mute">Release date<input type="date" className="input mt-1" value={f.release_date} onChange={(e) => set({ release_date: e.target.value })} /></label>
        <textarea className="input" rows={2} placeholder="Artist bio (optional)" value={f.artist_bio} onChange={(e) => set({ artist_bio: e.target.value })} maxLength={600} aria-label="Artist bio" />
        <textarea className="input sm:col-span-2" rows={2} placeholder="Description" value={f.description} onChange={(e) => set({ description: e.target.value })} maxLength={2000} aria-label="Description" />
        <textarea className="input sm:col-span-2" rows={4} placeholder="Lyrics (optional)" value={f.lyrics} onChange={(e) => set({ lyrics: e.target.value })} maxLength={20000} aria-label="Lyrics" />
      </div>
      <div className="mt-3 space-y-2 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" checked={f.explicit} onChange={(e) => set({ explicit: e.target.checked })} className="accent-[#F5A524]" /> Explicit content</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={f.downloadable} onChange={(e) => set({ downloadable: e.target.checked })} className="accent-[#F5A524]" /> Allow listeners to download this track (only if you hold the rights)</label>
        <label className="flex items-start gap-2"><input type="checkbox" checked={f.own} onChange={(e) => set({ own: e.target.checked })} className="mt-1 accent-[#F5A524]" /> I declare that I own or control the rights to upload this recording.</label>
        <label className="flex items-start gap-2"><input type="checkbox" checked={f.copy} onChange={(e) => set({ copy: e.target.checked })} className="mt-1 accent-[#F5A524]" /> I declare this track does not infringe any copyright, and I accept that it may be scanned, restricted or removed if it does.</label></div>
      {busy && <div className="mt-3"><ProgressBar pct={pct} label="Uploading" /></div>}
      <div className="mt-4 flex justify-end gap-2"><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy} onClick={submit}>Publish track</button></div>
    </Modal>
  );
}
