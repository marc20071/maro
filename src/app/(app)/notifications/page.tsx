'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, timeAgo } from '@/lib/m/client';
import { LoadMore } from '@/components/m/content';
import { Avatar, Empty, ErrorBox, LoginPrompt, Modal, Skeleton, usePaged, useToast, useViewer } from '@/components/m/ui';

const TYPES = ['follow', 'like', 'comment', 'reply', 'repost', 'mention', 'message', 'group_invite', 'story_reaction', 'creator_update', 'campaign_update', 'monetization', 'copyright'];
const TEXT: Record<string, string> = { follow: 'started following you', like: 'liked your content', comment: 'commented on your content', reply: 'replied to your comment', repost: 'reposted your content', mention: 'mentioned you', message: 'sent you a message', group_invite: 'added you to a group', story_reaction: 'reacted to your story', creator_update: 'Creator update', campaign_update: 'Campaign update', monetization: 'Monetization update', copyright: 'Copyright notice', system: 'Notice' };
const href = (n: any) => n.entity_type === 'content' ? `/post/${n.entity_id}` : n.entity_type === 'dm' ? `/messages?c=${n.entity_id}` : n.entity_type === 'user' ? `/u/${n.actor?.username ?? ''}` : n.entity_type === 'story' ? '/stories' : n.entity_type === 'campaign' ? '/advertise' : n.entity_type === 'claim' ? '/studio?tab=copyright' : n.type === 'monetization' ? '/studio?tab=monetization' : '/home';
export default function NotificationsPage() {
  const viewer = useViewer(); const router = useRouter(); const toast = useToast(); const [muted, setMuted] = useState<string[]>([]); const [settings, setSettings] = useState(false);
  const feed = usePaged<any>(async (c) => { const r = await api(`/notifications${c ? `?cursor=${c}` : ''}`); setMuted(r.settings?.muted_types ?? []); return r; }, [viewer.id]);
  if (!viewer.id) return <LoginPrompt what="see notifications" />;
  const markAll = async () => { try { await api('/notifications', { method: 'PATCH', body: { all: true } }); feed.setItems((l) => l.map((n) => ({ ...n, read_at: n.read_at ?? new Date().toISOString() }))); } catch { toast('err', 'Failed'); } };
  const open = async (n: any) => { if (!n.read_at) { api('/notifications', { method: 'PATCH', body: { ids: [n.id] } }).catch(() => {}); feed.setItems((l) => l.map((x) => (x.id === n.id ? { ...x, read_at: new Date().toISOString() } : x))); } router.push(href(n)); };
  const toggle = async (t: string) => { const next = muted.includes(t) ? muted.filter((x) => x !== t) : [...muted, t]; setMuted(next); try { await api('/notifications', { method: 'PATCH', body: { muted_types: next } }); } catch { toast('err', 'Failed'); } };
  return (
    <div className="mx-auto w-full max-w-2xl space-y-4">
      <div className="flex items-center justify-between"><h1 className="text-2xl font-semibold tracking-tight">Notifications</h1><div className="flex gap-2"><button className="btn btn-ghost" onClick={markAll}>Mark all read</button><button className="btn btn-ghost" onClick={() => setSettings(true)}>Settings</button></div></div>
      {feed.error && <ErrorBox message={feed.error} retry={feed.reload} />}
      {feed.loading && !feed.items.length && <div className="space-y-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-16" />)}</div>}
      {!feed.loading && !feed.error && !feed.items.length && <Empty title="You're all caught up" text="Likes, comments, follows and messages will show up here." />}
      <ul className="space-y-1">{feed.items.map((n) => <li key={n.id}><button onClick={() => open(n)} className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left hover:bg-ink-700 ${n.read_at ? '' : 'bg-saffron-soft'}`}><Avatar src={n.actor?.avatar_url} name={n.actor?.display_name ?? 'M'} size={40} /><span className="min-w-0 flex-1"><span className="block text-sm"><b>{n.actor?.display_name ?? ''}</b> {TEXT[n.type] ?? 'Notification'}</span>{n.message && <span className="block truncate text-xs text-mute">{n.message}</span>}<span className="text-xs text-mute">{timeAgo(n.created_at)}</span></span>{!n.read_at && <span className="h-2.5 w-2.5 rounded-full bg-saffron" aria-label="Unread" />}</button></li>)}</ul>
      <LoadMore onVisible={feed.more} loading={feed.loading} done={feed.done} />
      {settings && <Modal title="Notification settings" onClose={() => setSettings(false)}><p className="mb-2 text-xs text-mute">Turn off the kinds of notifications you do not want.</p><ul className="space-y-1">{TYPES.map((t) => <li key={t}><label className="flex min-h-[40px] items-center justify-between text-sm capitalize">{t.replace('_', ' ')}<input type="checkbox" checked={!muted.includes(t)} onChange={() => toggle(t)} className="accent-[#F5A524]" /></label></li>)}</ul></Modal>}
    </div>
  );
}
void Link;
