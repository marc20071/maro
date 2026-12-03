'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Play, Plus, Upload } from 'lucide-react';
import { api, fmtCount } from '@/lib/m/client';
import { TrackRow, UploadTrack } from '@/components/m/music';
import { usePlayer, type Track } from '@/components/m/player';
import Sponsored from '@/components/m/Sponsored';
import { Avatar, Empty, ErrorBox, Skeleton, Tabs, useRequireLogin, useToast, useViewer, Modal } from '@/components/m/ui';

type Tab = 'discover' | 'library';
function Section({ title, section, genre }: { title: string; section: string; genre?: string }) {
  const [items, setItems] = useState<Track[] | null>(null); const [err, setErr] = useState<string | null>(null); const p = usePlayer();
  useEffect(() => { setItems(null); api(`/music?section=${section}&limit=8${genre ? `&genre=${encodeURIComponent(genre)}` : ''}`).then((r) => setItems(r.items)).catch((e) => setErr(e.message)); }, [section, genre]);
  if (err) return <ErrorBox message={err} />;
  return <section><div className="mb-2 flex items-center justify-between"><h2 className="text-lg font-semibold">{title}</h2>{items?.length ? <button className="chip" onClick={() => p.play(items, 0)}><Play size={14} /> Play all</button> : null}</div>
    {!items ? <div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-14" />)}</div> : !items.length ? <p className="text-sm text-mute">Nothing here yet.</p> : <ul className="grid gap-x-6 md:grid-cols-2">{items.map((t, i) => <TrackRow key={t.id} t={t} queue={items} index={i} />)}</ul>}</section>;
}
function Artists() {
  const [a, setA] = useState<any[] | null>(null); useEffect(() => { api('/artists?limit=12').then((r) => setA(r.items)).catch(() => setA([])); }, []);
  if (!a?.length) return null;
  return <section><h2 className="mb-2 text-lg font-semibold">Featured artists</h2><div className="no-scrollbar flex gap-4 overflow-x-auto">{a.map((x) => <Link key={x.id} href={`/music/artist/${x.id}`} className="w-24 shrink-0 text-center"><Avatar src={x.image_url} name={x.name} size={96} /><p className="mt-1 truncate text-sm">{x.name}</p><p className="text-xs text-mute">{fmtCount(x.followers_count)} followers</p></Link>)}</div></section>;
}
function PublicPlaylists({ scope }: { scope: 'public' | 'mine' | 'followed' }) {
  const [l, setL] = useState<any[] | null>(null); const viewer = useViewer(); useEffect(() => { if (scope !== 'public' && !viewer.id) { setL([]); return; } api(`/playlists?scope=${scope}&limit=12`).then((r) => setL(r.items)).catch(() => setL([])); }, [scope, viewer.id]);
  if (!l) return <Skeleton className="h-24" />; if (!l.length) return scope === 'public' ? null : <p className="text-sm text-mute">No playlists here yet.</p>;
  return <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">{l.map((p) => <Link key={p.id} href={`/music/playlist/${p.id}`} className="card p-3 hover:border-saffron/50"><div className="mb-2 aspect-square overflow-hidden rounded-lg bg-ink-700">{p.cover_url && /* eslint-disable-next-line @next/next/no-img-element */ <img src={p.cover_url} alt="" className="h-full w-full object-cover" loading="lazy" />}</div><p className="truncate text-sm font-medium">{p.name}</p><p className="truncate text-xs text-mute">{p.owner?.display_name ?? ''}{!p.is_public && ' · Private'}</p></Link>)}</div>;
}
export default function MusicPage() {
  const [tab, setTab] = useState<Tab>('discover'); const [upload, setUpload] = useState(false); const [genres, setGenres] = useState<{ name: string; count: number }[]>([]); const [genre, setGenre] = useState(''); const login = useRequireLogin(); const toast = useToast(); const [newPl, setNewPl] = useState(false); const [plName, setPlName] = useState(''); const [key, setKey] = useState(0);
  useEffect(() => { api('/music?section=genres').then((r) => setGenres(r.genres)).catch(() => {}); }, [key]);
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3"><h1 className="text-2xl font-semibold tracking-tight">Music</h1><div className="flex gap-2"><button className="btn btn-ghost" onClick={() => login() && setNewPl(true)}><Plus size={16} /> Playlist</button><button className="btn btn-primary" onClick={() => login() && setUpload(true)}><Upload size={16} /> Upload</button></div></div>
      <Tabs label="Music" value={tab} onChange={setTab} tabs={[{ id: 'discover', label: 'Discover' }, { id: 'library', label: 'Your library' }]} />
      {tab === 'discover' ? <>
        {genres.length > 0 && <div className="no-scrollbar flex gap-2 overflow-x-auto"><button className="chip" aria-pressed={!genre} onClick={() => setGenre('')}>All genres</button>{genres.map((g) => <button key={g.name} className="chip" aria-pressed={genre === g.name} onClick={() => setGenre(g.name)}>{g.name}</button>)}</div>}
        {genre ? <Section title={`${genre}: popular`} section="popular" genre={genre} /> : <><Section title="Trending now" section="trending" /><Sponsored placement="music" /><Section title="New releases" section="new" /><Section title="Popular tracks / charts" section="popular" /><Artists /><section><h2 className="mb-2 text-lg font-semibold">Playlists</h2><PublicPlaylists scope="public" /></section></>}
        {!genres.length && <Empty title="The catalogue is just getting started" text="Upload the first track to start the charts." />}
      </> : <>
        <Section title="Recently played" section="recent" /><Section title="Liked songs" section="liked" /><section><h2 className="mb-2 text-lg font-semibold">Your playlists</h2><PublicPlaylists scope="mine" /></section><section><h2 className="mb-2 text-lg font-semibold">Followed playlists</h2><PublicPlaylists scope="followed" /></section><Section title="Your uploads" section="mine" /></>}
      {upload && <UploadTrack onClose={() => setUpload(false)} onDone={() => setKey((k) => k + 1)} />}
      {newPl && <Modal title="New playlist" onClose={() => setNewPl(false)}><input className="input" value={plName} onChange={(e) => setPlName(e.target.value)} placeholder="Playlist name" aria-label="Playlist name" maxLength={100} /><div className="mt-4 flex justify-end gap-2"><button className="btn btn-ghost" onClick={() => setNewPl(false)}>Cancel</button><button className="btn btn-primary" onClick={async () => { try { const p = await api('/playlists', { body: { name: plName } }); location.href = `/music/playlist/${p.id}`; } catch (e) { toast('err', e instanceof Error ? e.message : 'Failed'); } }}>Create</button></div></Modal>}
    </div>
  );
}
