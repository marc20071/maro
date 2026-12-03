'use client';
import Link from 'next/link';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Search as SearchIcon } from 'lucide-react';
import { api, fmtCount } from '@/lib/m/client';
import { VideoCard, type Item } from '@/components/m/content';
import { TrackRow } from '@/components/m/music';
import Sponsored from '@/components/m/Sponsored';
import { Avatar, Empty, Skeleton, Tabs } from '@/components/m/ui';

type Tab = 'all' | 'users' | 'posts' | 'videos' | 'shorts' | 'music' | 'artists' | 'albums' | 'playlists';
function Inner() {
  const sp = useSearchParams(); const router = useRouter(); const q = sp.get('q') ?? ''; const tab = (sp.get('tab') as Tab) || 'all'; const [input, setInput] = useState(q); const [r, setR] = useState<any>(null); const [loading, setLoading] = useState(false); const [err, setErr] = useState<string | null>(null); const [more, setMore] = useState<string | null>(null); const [trend, setTrend] = useState<{ trending: string[]; recent: string[] } | null>(null);
  useEffect(() => setInput(q), [q]);
  useEffect(() => { api('/search?trending=1').then(setTrend).catch(() => {}); }, []);
  useEffect(() => { setR(null); setErr(null); if (q.trim().length < 2) return; setLoading(true); api(`/search?q=${encodeURIComponent(q)}&tab=${tab}`).then((x) => { setR(x); setMore(x.nextCursor); }).catch((e) => setErr(e.message)).finally(() => setLoading(false)); }, [q, tab]);
  const go = (nq: string, nt: Tab = tab) => router.push(`/search?q=${encodeURIComponent(nq)}&tab=${nt}`);
  const loadMore = async () => { if (!more) return; const x = await api(`/search?q=${encodeURIComponent(q)}&tab=${tab}&cursor=${more}`); setR((p: any) => Object.fromEntries(Object.keys(p).map((k) => [k, Array.isArray(p[k]) ? [...p[k], ...(x[k] ?? [])] : p[k]]))); setMore(x.nextCursor); };
  const empty = r && !['users', 'posts', 'videos', 'shorts', 'tracks', 'artists', 'albums', 'playlists'].some((k) => r[k]?.length);
  const asItem = (c: any): Item => ({ ...c, tags: [], media: [], viewer: { liked: false, saved: false, reposted: false, following: false, mine: false } } as Item);
  return (
    <div className="mx-auto w-full max-w-4xl space-y-4">
      <form onSubmit={(e) => { e.preventDefault(); go(input.trim()); }} role="search" className="relative"><SearchIcon size={18} className="absolute left-3 top-3.5 text-mute" /><input autoFocus value={input} onChange={(e) => setInput(e.target.value)} placeholder="Search people, posts, videos, music…" aria-label="Search" className="input !pl-10" /></form>
      <Tabs label="Search results" value={tab} onChange={(t) => go(q, t)} tabs={(['all', 'users', 'posts', 'videos', 'shorts', 'music', 'artists', 'albums', 'playlists'] as Tab[]).map((t) => ({ id: t, label: t[0].toUpperCase() + t.slice(1) }))} />
      {q.trim().length < 2 && <div className="space-y-5">{trend?.recent.length ? <section><h2 className="mb-2 text-sm font-semibold text-mute">Recent searches</h2><div className="flex flex-wrap gap-2">{trend.recent.map((t) => <button key={t} className="chip" onClick={() => go(t)}>{t}</button>)}</div></section> : null}
        <section><h2 className="mb-2 text-sm font-semibold text-mute">Trending</h2>{trend?.trending.length ? <div className="flex flex-wrap gap-2">{trend.trending.map((t) => <button key={t} className="chip" onClick={() => go('#' + t)}>#{t}</button>)}</div> : <p className="text-sm text-mute">Trending hashtags appear as people post.</p>}</section></div>}
      {loading && <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-16" />)}</div>}
      {err && <p role="alert" className="text-sm text-red-300">{err}</p>}
      {empty && !loading && <Empty title={`No results for “${q}”`} text="Check the spelling or try fewer words." />}
      {r && <div className="space-y-6">
        {r.users?.length > 0 && <section><h2 className="mb-2 font-semibold">People</h2><ul className="grid gap-2 sm:grid-cols-2">{r.users.map((u: any) => <li key={u.id}><Link href={`/u/${u.username}`} className="card flex items-center gap-3 p-3 hover:border-saffron/50"><Avatar src={u.avatar_url} name={u.display_name} size={44} /><span className="min-w-0"><span className="block truncate font-medium">{u.display_name}</span><span className="text-xs text-mute">@{u.username} · {fmtCount(u.followers_count)} followers</span></span></Link></li>)}</ul></section>}
        {r.videos?.length > 0 && <section><h2 className="mb-2 font-semibold">Videos</h2><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{r.videos.map((v: any) => <VideoCard key={v.id} item={asItem(v)} />)}</div></section>}
        {r.shorts?.length > 0 && <section><h2 className="mb-2 font-semibold">Shorts</h2><div className="no-scrollbar flex gap-3 overflow-x-auto">{r.shorts.map((s: any) => <Link key={s.id} href={`/shorts?v=${s.id}`} className="w-32 shrink-0"><div className="aspect-[9/16] overflow-hidden rounded-xl bg-ink-700">{s.thumbnail_url && /* eslint-disable-next-line @next/next/no-img-element */ <img src={s.thumbnail_url} alt="" loading="lazy" className="h-full w-full object-cover" />}</div><p className="mt-1 line-clamp-2 text-xs">{s.title}</p></Link>)}</div></section>}
        {r.posts?.length > 0 && <section><h2 className="mb-2 font-semibold">Posts</h2><ul className="space-y-2">{r.posts.map((p: any) => <li key={p.id}><Link href={`/post/${p.id}`} className="card block p-3 hover:border-saffron/50"><p className="text-xs text-mute">{p.author?.display_name} · @{p.author?.username}</p><p className="line-clamp-3 text-sm">{p.body}</p></Link></li>)}</ul></section>}
        {r.tracks?.length > 0 && <section><h2 className="mb-2 font-semibold">Music</h2><ul>{r.tracks.map((t: any, i: number) => <TrackRow key={t.id} t={t} queue={r.tracks} index={i} />)}</ul></section>}
        {r.artists?.length > 0 && <section><h2 className="mb-2 font-semibold">Artists</h2><div className="flex flex-wrap gap-4">{r.artists.map((a: any) => <Link key={a.id} href={`/music/artist/${a.id}`} className="w-24 text-center"><Avatar src={a.image_url} name={a.name} size={80} /><p className="mt-1 truncate text-sm">{a.name}</p></Link>)}</div></section>}
        {r.albums?.length > 0 && <section><h2 className="mb-2 font-semibold">Albums</h2><div className="flex flex-wrap gap-3">{r.albums.map((a: any) => <Link key={a.id} href={`/music/artist/${a.artist_id}`} className="card w-36 p-3"><div className="mb-2 aspect-square overflow-hidden rounded-lg bg-ink-700">{a.cover_url && /* eslint-disable-next-line @next/next/no-img-element */ <img src={a.cover_url} alt="" className="h-full w-full object-cover" />}</div><p className="truncate text-sm">{a.title}</p></Link>)}</div></section>}
        {r.playlists?.length > 0 && <section><h2 className="mb-2 font-semibold">Playlists</h2><div className="flex flex-wrap gap-3">{r.playlists.map((p: any) => <Link key={p.id} href={`/music/playlist/${p.id}`} className="card w-36 p-3"><div className="mb-2 aspect-square overflow-hidden rounded-lg bg-ink-700">{p.cover_url && /* eslint-disable-next-line @next/next/no-img-element */ <img src={p.cover_url} alt="" className="h-full w-full object-cover" />}</div><p className="truncate text-sm">{p.name}</p></Link>)}</div></section>}
        {!empty && <Sponsored placement="search" />}
        {more && tab !== 'all' && <button className="btn btn-ghost w-full" onClick={loadMore}>Load more</button>}</div>}
    </div>
  );
}
export default function SearchPage() { return <Suspense fallback={null}><Inner /></Suspense>; }
