'use client';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Globe, Lock, MessageCircle, MoreHorizontal, Settings, Share2 } from 'lucide-react';
import { api, fmtCount } from '@/lib/m/client';
import { LoadMore, PostCard, VideoCard, ReportModal, type Item } from '@/components/m/content';
import { TrackRow } from '@/components/m/music';
import { Avatar, Empty, ErrorBox, Skeleton, Tabs, useRequireLogin, useToast, usePaged, Confirm } from '@/components/m/ui';

type Tab = 'posts' | 'videos' | 'shorts' | 'music' | 'playlists' | 'reposts' | 'likes' | 'saved';
function Grid({ fetcher, deps, kind, empty }: { fetcher: (c: string | null) => Promise<any>; deps: unknown[]; kind: 'post' | 'video' | 'short'; empty: string }) {
  const f = usePaged<Item>(fetcher, deps); const patch = (id: string, p: Partial<Item>) => f.setItems((l) => l.map((x) => (x.id === id ? { ...x, ...p } : x)));
  if (f.error) return <ErrorBox message={f.error} retry={f.reload} />; if (f.loading && !f.items.length) return <Skeleton className="h-40" />; if (!f.items.length) return <Empty title={empty} />;
  return <><div className={kind === 'post' ? 'mx-auto max-w-2xl space-y-4' : kind === 'short' ? 'grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-5' : 'grid gap-4 sm:grid-cols-2 lg:grid-cols-3'}>
    {f.items.map((it) => kind === 'post' || it.kind === 'post' ? <PostCard key={it.id} item={it} onChange={(p) => patch(it.id, p)} onDelete={(id) => f.setItems((l) => l.filter((x) => x.id !== id))} /> : kind === 'short' || it.kind === 'short' ? <Link key={it.id} href={`/shorts?v=${it.id}`} className="relative block aspect-[9/16] overflow-hidden rounded-xl bg-ink-700">{it.thumbnail_url && /* eslint-disable-next-line @next/next/no-img-element */ <img src={it.thumbnail_url} alt={it.title ?? 'Short'} loading="lazy" className="h-full w-full object-cover" />}<span className="absolute bottom-1 left-1 rounded bg-black/70 px-1.5 text-xs">▶ {fmtCount(it.views_count)}</span></Link> : <VideoCard key={it.id} item={it} />)}</div><LoadMore onVisible={f.more} loading={f.loading} done={f.done} /></>;
}
export default function ProfilePage() {
  const { username } = useParams<{ username: string }>(); const router = useRouter(); const toast = useToast(); const login = useRequireLogin(); const [d, setD] = useState<any>(null); const [err, setErr] = useState<string | null>(null); const [tab, setTab] = useState<Tab>('posts'); const [menu, setMenu] = useState(false); const [report, setReport] = useState(false); const [confirm, setConfirm] = useState<'block' | null>(null); const [tracks, setTracks] = useState<any[] | null>(null); const [pls, setPls] = useState<any[] | null>(null);
  const load = useCallback(() => api(`/profile/${username}`).then(setD).catch((e) => setErr(e.message)), [username]);
  useEffect(() => { setD(null); setErr(null); load(); }, [load]);
  useEffect(() => { if (!d || d.locked) return; if (tab === 'music' && d.artist) api(`/artists/${d.artist.id}`).then((a) => setTracks(a.tracks)); if (tab === 'playlists') api(`/playlists?scope=public&limit=50`).then((r) => setPls(r.items.filter((p: any) => p.owner_id === d.profile.id))); }, [tab, d]);
  if (err) return <ErrorBox message={err} />; if (!d) return <div className="space-y-4"><Skeleton className="h-40" /><Skeleton className="h-24" /></div>;
  const p = d.profile; const me = d.viewer.me; const rel = (k: string) => d.viewer.relations.includes(k);
  const follow = async () => { if (!login()) return; const on = !d.viewer.following; setD({ ...d, viewer: { ...d.viewer, following: on }, profile: { ...p, followers_count: p.followers_count + (on ? 1 : -1) } }); try { await api('/follow', { body: { userId: p.id, on } }); } catch (e) { load(); toast('err', e instanceof Error ? e.message : 'Failed'); } };
  const relate = async (kind: string, on: boolean) => { if (!login()) return; try { await api('/relations', { body: { userId: p.id, kind, on } }); toast('ok', on ? (kind === 'block' ? 'User blocked.' : 'Done.') : 'Undone.'); load(); } catch (e) { toast('err', e instanceof Error ? e.message : 'Failed'); } setMenu(false); };
  const message = async () => { if (!login()) return; try { const r = await api('/dm', { body: { userId: p.id } }); router.push(`/messages?c=${r.id}`); } catch (e) { toast('err', e instanceof Error ? e.message : 'Cannot message this user'); } };
  const tabs: { id: Tab; label: string }[] = [{ id: 'posts', label: `Posts` }, { id: 'videos', label: `Videos` }, { id: 'shorts', label: `Shorts` }, { id: 'music', label: 'Music' }, { id: 'playlists', label: 'Playlists' }, { id: 'reposts', label: 'Reposts' }, ...(p.show_likes || me ? [{ id: 'likes' as Tab, label: 'Likes' }] : []), ...(me ? [{ id: 'saved' as Tab, label: 'Saved' }] : [])];
  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-2xl border border-ink-700">
        <div className="h-32 bg-gradient-to-br from-ink-700 to-ink-800 sm:h-48">{p.cover_url && /* eslint-disable-next-line @next/next/no-img-element */ <img src={p.cover_url} alt="" className="h-full w-full object-cover" />}</div>
        <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-end"><div className="-mt-14 sm:-mt-16"><span className="block rounded-full border-4 border-ink-900"><Avatar src={p.avatar_url} name={p.display_name} size={96} /></span></div>
          <div className="min-w-0 flex-1"><h1 className="flex items-center gap-2 text-2xl font-semibold">{p.display_name}{p.is_creator && <span className="rounded bg-saffron-soft px-1.5 py-0.5 text-[10px] font-semibold uppercase text-saffron">Creator</span>}{p.is_private && <Lock size={14} className="text-mute" aria-label="Private account" />}</h1><p className="text-sm text-mute">@{p.username}{p.country && ` · ${p.country}`}</p></div>
          <div className="flex flex-wrap gap-2">{me ? <><Link href="/profile/edit" className="btn btn-ghost"><Settings size={16} /> Edit profile</Link><Link href="/studio" className="btn btn-ghost">Creator Studio</Link></> : <><button className={`btn ${d.viewer.following ? 'btn-ghost' : 'btn-primary'}`} onClick={follow}>{d.viewer.following ? 'Following' : 'Follow'}</button><button className="btn btn-ghost" onClick={message}><MessageCircle size={16} /> Message</button></>}
            <button className="btn btn-ghost" aria-label="Share profile" onClick={async () => { try { await navigator.clipboard.writeText(location.href); toast('ok', 'Profile link copied'); } catch { toast('err', 'Copy failed'); } }}><Share2 size={16} /></button>
            {!me && <div className="relative"><button className="btn btn-ghost" aria-label="More" aria-expanded={menu} onClick={() => setMenu(!menu)}><MoreHorizontal size={16} /></button>{menu && <div className="absolute right-0 z-20 mt-1 w-48 rounded-xl border border-ink-600 bg-ink-800 p-1 text-sm shadow-xl" onMouseLeave={() => setMenu(false)}>
              <button className="w-full rounded-lg px-3 py-2 text-left hover:bg-ink-700" onClick={() => relate('restrict', !rel('restrict'))}>{rel('restrict') ? 'Unrestrict' : 'Restrict'}</button>
              <button className="w-full rounded-lg px-3 py-2 text-left hover:bg-ink-700" onClick={() => relate('close_friend', !rel('close_friend'))}>{rel('close_friend') ? 'Remove from close friends' : 'Add to close friends'}</button>
              <button className="w-full rounded-lg px-3 py-2 text-left hover:bg-ink-700" onClick={() => relate('story_hidden', !rel('story_hidden'))}>{rel('story_hidden') ? 'Show my stories to them' : 'Hide my stories from them'}</button>
              <button className="w-full rounded-lg px-3 py-2 text-left text-red-300 hover:bg-ink-700" onClick={() => (rel('block') ? relate('block', false) : setConfirm('block'))}>{rel('block') ? 'Unblock' : 'Block'}</button>
              <button className="w-full rounded-lg px-3 py-2 text-left hover:bg-ink-700" onClick={() => { setMenu(false); login() && setReport(true); }}>Report</button></div>}</div>}</div></div>
        <div className="space-y-2 px-4 pb-4 text-sm">{p.bio && <p className="whitespace-pre-wrap">{p.bio}</p>}
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-mute"><span><b className="text-paper">{fmtCount(p.followers_count)}</b> followers</span><span><b className="text-paper">{fmtCount(p.following_count)}</b> following</span><span><b className="text-paper">{d.counts.posts + d.counts.videos + d.counts.shorts}</b> uploads</span></div>
          <div className="flex flex-wrap gap-3">{p.website && <a href={p.website} target="_blank" rel="noopener noreferrer nofollow ugc" className="flex items-center gap-1 text-saffron"><Globe size={14} />{p.website.replace(/^https?:\/\//, '')}</a>}{(p.links ?? []).map((l: any) => <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer nofollow ugc" className="text-saffron">{l.label || l.url}</a>)}</div></div></div>
      {d.locked ? <Empty title="This account is private" text="Follow this account to see their posts." /> : <>
        <Tabs label="Profile sections" value={tab} onChange={setTab} tabs={tabs} />
        {tab === 'posts' && <Grid kind="post" fetcher={(c) => api(`/feed?author=${p.id}&kind=post${c ? `&cursor=${c}` : ''}`)} deps={[p.id, 'p']} empty="No posts yet" />}
        {tab === 'videos' && <Grid kind="video" fetcher={(c) => api(`/feed?author=${p.id}&kind=video${c ? `&cursor=${c}` : ''}`)} deps={[p.id, 'v']} empty="No videos yet" />}
        {tab === 'shorts' && <Grid kind="short" fetcher={(c) => api(`/feed?author=${p.id}&kind=short${c ? `&cursor=${c}` : ''}`)} deps={[p.id, 's']} empty="No Shorts yet" />}
        {tab === 'reposts' && <Grid kind="post" fetcher={(c) => api(`/feed?list=reposts&user=${p.id}${c ? `&cursor=${c}` : ''}`)} deps={[p.id, 'r']} empty="No reposts yet" />}
        {tab === 'likes' && <Grid kind="post" fetcher={(c) => api(`/feed?list=liked&user=${p.id}${c ? `&cursor=${c}` : ''}`)} deps={[p.id, 'l']} empty="No liked content" />}
        {tab === 'saved' && <Grid kind="post" fetcher={(c) => api(`/feed?list=saved${c ? `&cursor=${c}` : ''}`)} deps={[p.id, 'sv']} empty="Nothing saved yet" />}
        {tab === 'music' && (!d.artist ? <Empty title="No music yet" /> : !tracks ? <Skeleton className="h-24" /> : <ul>{tracks.map((t, i) => <TrackRow key={t.id} t={t} queue={tracks} index={i} />)}</ul>)}
        {tab === 'playlists' && (!pls ? <Skeleton className="h-24" /> : !pls.length ? <Empty title="No public playlists" /> : <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{pls.map((x) => <Link key={x.id} href={`/music/playlist/${x.id}`} className="card p-3"><div className="mb-2 aspect-square rounded-lg bg-ink-700" /><p className="truncate text-sm">{x.name}</p></Link>)}</div>)}</>}
      {report && <ReportModal target={{ type: 'user', id: p.id }} onClose={() => setReport(false)} />}
      {confirm === 'block' && <Confirm danger title={`Block @${p.username}?`} text="They won't be able to message or follow you, and you won't see each other's content." confirmLabel="Block" onClose={() => setConfirm(null)} onConfirm={() => relate('block', true)} />}
    </div>
  );
}
