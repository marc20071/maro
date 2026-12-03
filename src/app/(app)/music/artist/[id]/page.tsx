'use client';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Play } from 'lucide-react';
import { api, fmtCount } from '@/lib/m/client';
import { TrackRow } from '@/components/m/music';
import { usePlayer } from '@/components/m/player';
import { Avatar, ErrorBox, Skeleton, useRequireLogin, useToast } from '@/components/m/ui';
import Link from 'next/link';
export default function ArtistPage() {
  const { id } = useParams<{ id: string }>(); const [a, setA] = useState<any>(null); const [err, setErr] = useState<string | null>(null); const p = usePlayer(); const login = useRequireLogin(); const toast = useToast();
  useEffect(() => { api(`/artists/${id}`).then(setA).catch((e) => setErr(e.message)); }, [id]);
  if (err) return <ErrorBox message={err} />; if (!a) return <Skeleton className="h-64" />;
  const follow = async () => { if (!login()) return; const on = !a.following; setA({ ...a, following: on, followers_count: a.followers_count + (on ? 1 : -1) }); try { await api(`/artists/${id}`, { body: { on } }); } catch { setA(a); toast('err', 'Failed'); } };
  return <div className="space-y-6"><header className="flex flex-col items-center gap-4 sm:flex-row"><Avatar src={a.image_url} name={a.name} size={112} /><div className="text-center sm:text-left"><h1 className="text-3xl font-semibold">{a.name}</h1><p className="text-sm text-mute">{fmtCount(a.followers_count)} followers · {fmtCount(a.plays_count)} plays</p>{a.bio && <p className="mt-2 max-w-xl text-sm">{a.bio}</p>}<div className="mt-3 flex justify-center gap-2 sm:justify-start"><button className="btn btn-primary" disabled={!a.tracks.length} onClick={() => p.play(a.tracks, 0)}><Play size={16} /> Play</button>{!a.mine && <button className={`btn ${a.following ? 'btn-ghost' : 'btn-primary'}`} onClick={follow}>{a.following ? 'Following' : 'Follow'}</button>}</div></div></header>
    <section><h2 className="mb-2 text-lg font-semibold">Top tracks</h2>{a.tracks.length ? <ul>{a.tracks.map((t: any, i: number) => <TrackRow key={t.id} t={t} queue={a.tracks} index={i} />)}</ul> : <p className="text-sm text-mute">No tracks yet.</p>}</section>
    {a.albums.length > 0 && <section><h2 className="mb-2 text-lg font-semibold">Albums, EPs & singles</h2><div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{a.albums.map((al: any) => <Link key={al.id} href={`/search?q=${encodeURIComponent(al.title)}&tab=albums`} className="card p-3"><div className="mb-2 aspect-square overflow-hidden rounded-lg bg-ink-700">{al.cover_url && /* eslint-disable-next-line @next/next/no-img-element */ <img src={al.cover_url} alt="" loading="lazy" className="h-full w-full object-cover" />}</div><p className="truncate text-sm font-medium">{al.title}</p><p className="text-xs capitalize text-mute">{al.album_type} · {al.release_date?.slice(0, 4)}</p></Link>)}</div></section>}</div>;
}
