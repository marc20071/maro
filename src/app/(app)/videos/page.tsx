'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Upload } from 'lucide-react';
import { api } from '@/lib/m/client';
import { VideoCard, VideoGridSkeleton, LoadMore, type Item } from '@/components/m/content';
import Sponsored from '@/components/m/Sponsored';
import { Empty, ErrorBox, Tabs, usePaged, useViewer } from '@/components/m/ui';

type Tab = 'recommended' | 'trending' | 'new' | 'following';
export default function VideosPage() {
  const viewer = useViewer(); const [tab, setTab] = useState<Tab>('recommended'); const [cat, setCat] = useState(''); const [cats, setCats] = useState<string[]>([]);
  useEffect(() => { api('/settings').then((r) => setCats(r.categories ?? [])).catch(() => {}); }, []);
  const feed = usePaged<Item>((c) => api(`/feed?tab=${tab}&kind=video${cat ? `&category=${encodeURIComponent(cat)}` : ''}${c ? `&cursor=${c}` : ''}`), [tab, cat]);
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3"><h1 className="text-2xl font-semibold tracking-tight">Videos</h1><Link href="/studio/upload" className="btn btn-primary"><Upload size={16} /> Upload</Link></div>
      <Tabs label="Video feed" value={tab} onChange={setTab} tabs={[{ id: 'recommended', label: 'Recommended' }, { id: 'trending', label: 'Trending' }, { id: 'new', label: 'New uploads' }, { id: 'following', label: 'Subscriptions' }]} />
      {cats.length > 0 && <div className="no-scrollbar flex gap-2 overflow-x-auto"><button className="chip" aria-pressed={!cat} onClick={() => setCat('')}>All</button>{cats.map((c) => <button key={c} className="chip" aria-pressed={cat === c} onClick={() => setCat(c)}>{c}</button>)}</div>}
      {feed.error && <ErrorBox message={feed.error} retry={feed.reload} />}
      {feed.loading && !feed.items.length && <VideoGridSkeleton />}
      {!feed.loading && !feed.error && !feed.items.length && (tab === 'following' && !viewer.id ? <Empty title="Log in to see your subscriptions" action={<Link href="/login" className="btn btn-primary">Log in</Link>} /> : <Empty title="No videos yet" text="Uploaded videos will appear here." action={<Link href="/studio/upload" className="btn btn-primary">Upload the first video</Link>} />)}
      <div className="grid gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{feed.items.flatMap((it, i) => [<VideoCard key={it.id} item={it} />, ...((i + 1) % 8 === 0 ? [<div key={'ad' + i} className="sm:col-span-2"><Sponsored placement="video_feed" /></div>] : [])])}</div>
      <LoadMore onVisible={feed.more} loading={feed.loading} done={feed.done} />
    </div>
  );
}
