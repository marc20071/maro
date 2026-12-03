'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/m/client';
import { PostCard, LoadMore, type Item } from '@/components/m/content';
import Composer from '@/components/m/Composer';
import Sponsored from '@/components/m/Sponsored';
import StoriesTray from '@/components/m/StoriesTray';
import { Empty, ErrorBox, Skeleton, Tabs, usePaged, useViewer } from '@/components/m/ui';

type Tab = 'recommended' | 'following' | 'trending' | 'new';
export default function HomePage() {
  const viewer = useViewer(); const [tab, setTab] = useState<Tab>('recommended');
  const feed = usePaged<Item>((c) => api(`/feed?tab=${tab}&kind=post${c ? `&cursor=${c}` : ''}`), [tab]);
  const patch = (id: string, p: Partial<Item>) => feed.setItems((l) => l.map((x) => (x.id === id ? { ...x, ...p } : x)));
  return (
    <div className="mx-auto w-full max-w-2xl space-y-4">
      <h1 className="sr-only">Home</h1>
      <StoriesTray />
      <Composer onPosted={() => feed.reload()} />
      <Tabs label="Feed" value={tab} onChange={setTab} tabs={[{ id: 'recommended', label: 'For you' }, { id: 'following', label: 'Following' }, { id: 'trending', label: 'Trending' }, { id: 'new', label: 'Newest' }]} />
      {feed.error && <ErrorBox message={feed.error} retry={feed.reload} />}
      {!feed.error && feed.loading && !feed.items.length && <div className="space-y-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-40" />)}</div>}
      {!feed.loading && !feed.error && !feed.items.length && (tab === 'following' && !viewer.id ? <Empty title="Log in to see people you follow" action={<Link href="/login" className="btn btn-primary">Log in</Link>} /> : tab === 'following' ? <Empty title="Nothing here yet" text="Follow creators to fill this feed." action={<button className="btn btn-primary" onClick={() => setTab('trending')}>Explore trending</button>} /> : <Empty title="No posts yet" text="Be the first to post something." />)}
      <div className="space-y-4">{feed.items.map((it, i) => <div key={it.id} className="space-y-4"><PostCard item={it} onChange={(p) => patch(it.id, p)} onDelete={(id) => feed.setItems((l) => l.filter((x) => x.id !== id))} />{(i + 1) % 6 === 0 && <Sponsored placement="home_feed" />}</div>)}</div>
      <LoadMore onVisible={feed.more} loading={feed.loading} done={feed.done} />
    </div>
  );
}
