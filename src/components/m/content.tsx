'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Bookmark, Heart, Link2, MessageCircle, MoreHorizontal, Repeat2, Send, Share2, Flag, Trash2, Eye } from 'lucide-react';
import { api, fmtCount, fmtDuration, timeAgo } from '@/lib/m/client';
import { Avatar, Confirm, Empty, Modal, Skeleton, Spinner, useRequireLogin, useToast, useViewer, useInView } from './ui';

export type Item = {
  id: string; kind: 'post' | 'video' | 'short'; title: string | null; body: string | null; link_url: string | null; category: string | null; tags: string[]; visibility: string; thumbnail_url: string | null; duration_seconds: number | null;
  views_count: number; likes_count: number; comments_count: number; shares_count: number; reposts_count: number; saves_count: number; created_at: string; comments_enabled: boolean; status: string; copyright_status: string; music_track_id: string | null;
  author: { id: string; username: string; display_name: string; avatar_url: string | null } | null;
  media: { id: string; media_type: 'image' | 'video'; public_url: string | null; playback_url: string | null; provider: string; processing_status: string; provider_asset_id: string | null }[];
  viewer: { liked: boolean; saved: boolean; reposted: boolean; following: boolean; mine: boolean };
};

export const REPORT_REASONS = ['Spam or scam', 'Nudity or sexual content', 'Violence or harmful acts', 'Hate or harassment', 'Misinformation', 'Copyright infringement', 'Child safety', 'Other'];

/** Optimistic like/save/repost/follow with rollback on failure. */
export function useEngagement(item: Item, onChange: (patch: Partial<Item>) => void) {
  const login = useRequireLogin(); const toast = useToast();
  const toggle = useCallback(async (action: 'like' | 'save' | 'repost') => {
    if (!login()) return; const key = action === 'like' ? 'liked' : action === 'save' ? 'saved' : 'reposted'; const cnt = action === 'like' ? 'likes_count' : action === 'save' ? 'saves_count' : 'reposts_count';
    const on = !item.viewer[key]; const before = { viewer: item.viewer, [cnt]: (item as any)[cnt] };
    onChange({ viewer: { ...item.viewer, [key]: on }, [cnt]: Math.max(0, (item as any)[cnt] + (on ? 1 : -1)) } as any);
    try { await api(`/content/${item.id}/${action}`, { method: on ? 'POST' : 'DELETE', body: on ? {} : undefined }); if (action === 'repost' && on) toast('ok', 'Reposted to your profile.'); if (action === 'save' && on) toast('ok', 'Saved.'); }
    catch (e) { onChange(before as any); toast('err', e instanceof Error ? e.message : 'Action failed'); }
  }, [item, login, onChange, toast]);
  const follow = useCallback(async () => {
    if (!login() || !item.author) return; const on = !item.viewer.following; onChange({ viewer: { ...item.viewer, following: on } });
    try { await api('/follow', { body: { userId: item.author.id, on } }); } catch (e) { onChange({ viewer: { ...item.viewer, following: !on } }); toast('err', e instanceof Error ? e.message : 'Failed'); }
  }, [item, login, onChange, toast]);
  return { toggle, follow };
}

export function ShareModal({ item, onClose }: { item: Pick<Item, 'id' | 'kind' | 'title'>; onClose: () => void }) {
  const toast = useToast(); const login = useRequireLogin(); const [dm, setDm] = useState(false);
  const url = typeof window !== 'undefined' ? `${location.origin}${item.kind === 'video' ? '/watch/' : item.kind === 'short' ? '/shorts?v=' : '/post/'}${item.id}` : '';
  const record = (channel: string) => { api(`/content/${item.id}/share`, { body: { channel } }).catch(() => {}); };
  return (
    <Modal title="Share" onClose={onClose}>
      <div className="grid gap-2">
        <button className="btn btn-ghost justify-start" onClick={async () => { try { await navigator.clipboard.writeText(url); toast('ok', 'Link copied.'); record('link'); onClose(); } catch { toast('err', 'Could not copy. Copy it from the address bar.'); } }}><Link2 size={16} /> Copy link</button>
        {typeof navigator !== 'undefined' && 'share' in navigator && <button className="btn btn-ghost justify-start" onClick={async () => { try { await navigator.share({ title: item.title ?? 'MARO', url }); record('native'); onClose(); } catch { /* cancelled */ } }}><Share2 size={16} /> Share via…</button>}
        <button className="btn btn-ghost justify-start" onClick={() => login() && setDm(true)}><Send size={16} /> Send in Messages</button>
      </div>
      {dm && <SendInMessages shareRef={{ type: 'content', id: item.id }} kind={item.kind === 'video' ? 'video_share' : item.kind === 'short' ? 'short' : 'post'} onDone={() => { record('message'); onClose(); }} />}
    </Modal>
  );
}

export function SendInMessages({ shareRef, kind, onDone }: { shareRef: { type: string; id: string }; kind: string; onDone: () => void }) {
  const toast = useToast(); const [list, setList] = useState<any[] | null>(null); const [sending, setSending] = useState<string | null>(null);
  useEffect(() => { api('/dm').then((r) => setList(r.items)).catch(() => setList([])); }, []);
  if (!list) return <Spinner />;
  if (!list.length) return <p className="mt-3 text-sm text-mute">You have no conversations yet. Start one in Messages.</p>;
  return <ul className="mt-3 max-h-56 space-y-1 overflow-y-auto">{list.map((c) => <li key={c.id}><button disabled={!!sending} onClick={async () => { setSending(c.id); try { await api(`/dm/${c.id}/messages`, { body: { kind, shareRef } }); toast('ok', `Sent to ${c.name}`); onDone(); } catch (e) { toast('err', e instanceof Error ? e.message : 'Failed'); setSending(null); } }} className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-ink-700"><Avatar src={c.avatar_url} name={c.name} size={32} /><span className="truncate text-sm">{c.name}</span>{sending === c.id && <span className="ml-auto text-xs text-mute">Sending…</span>}</button></li>)}</ul>;
}

export function ReportModal({ target, onClose }: { target: { type: 'content' | 'track' | 'user' | 'comment' | 'story' | 'dm_message' | 'dm_group'; id: string }; onClose: () => void }) {
  const toast = useToast(); const [reason, setReason] = useState(REPORT_REASONS[0]); const [details, setDetails] = useState(''); const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      if (target.type === 'content') await api(`/content/${target.id}/report`, { body: { reason, details } });
      else if (target.type === 'track') await api(`/music/${target.id}/report`, { body: { reason, details } });
      else if (target.type === 'story') await api(`/stories/${target.id}`, { body: { action: 'report', reason } });
      else await api('/report', { body: { targetType: target.type, targetId: target.id, reason, details } });
      toast('ok', 'Thanks. Our team will review this report.'); onClose();
    } catch (e) { toast('err', e instanceof Error ? e.message : 'Could not report'); setBusy(false); }
  };
  return <Modal title="Report" onClose={onClose}><div className="space-y-2" role="radiogroup" aria-label="Reason">{REPORT_REASONS.map((r) => <label key={r} className="flex min-h-[40px] cursor-pointer items-center gap-2 text-sm"><input type="radio" name="reason" checked={reason === r} onChange={() => setReason(r)} className="accent-[#F5A524]" />{r}</label>)}</div><textarea value={details} onChange={(e) => setDetails(e.target.value)} maxLength={2000} rows={3} placeholder="Add details (optional)" className="input mt-3" /><div className="mt-4 flex justify-end gap-2"><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy} onClick={submit}>Submit report</button></div></Modal>;
}

export function CommentsPanel({ contentId, enabled = true, onCount }: { contentId: string; enabled?: boolean; onCount?: (d: number) => void }) {
  const viewer = useViewer(); const login = useRequireLogin(); const toast = useToast();
  const [items, setItems] = useState<any[]>([]); const [cursor, setCursor] = useState<string | null>(null); const [loading, setLoading] = useState(true); const [text, setText] = useState(''); const [reply, setReply] = useState<{ id: string; name: string } | null>(null); const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<Record<string, any[]>>({});
  const load = useCallback(async (reset: boolean) => { setLoading(true); try { const r = await api(`/comments?contentId=${contentId}${!reset && cursor ? `&cursor=${cursor}` : ''}`); setItems((p) => (reset ? r.items : [...p, ...r.items])); setCursor(r.nextCursor); } catch { toast('err', 'Could not load comments'); } setLoading(false); }, [contentId, cursor, toast]);
  useEffect(() => { load(true); /* eslint-disable-next-line */ }, [contentId]);
  const post = async () => {
    if (!login() || !text.trim()) return; setBusy(true);
    try { const c = await api('/comments', { body: { contentId, body: text, parentId: reply?.id } }); const mine = { ...c, author: { id: viewer.id, username: '', display_name: viewer.name, avatar_url: null }, replies_count: 0, liked: false, mine: true };
      if (reply) setOpen((o) => ({ ...o, [reply.id]: [...(o[reply.id] ?? []), mine] })); else setItems((p) => [mine, ...p]); onCount?.(1); setText(''); setReply(null); }
    catch (e) { toast('err', e instanceof Error ? e.message : 'Could not comment'); } setBusy(false);
  };
  const del = async (c: any, parent?: string) => { try { await api(`/comments/${c.id}`, { method: 'DELETE' }); if (parent) setOpen((o) => ({ ...o, [parent]: (o[parent] ?? []).filter((x) => x.id !== c.id) })); else setItems((p) => p.filter((x) => x.id !== c.id)); onCount?.(-1); } catch { toast('err', 'Could not delete'); } };
  const like = async (c: any, set: (fn: (c: any) => any) => void) => { if (!login()) return; const on = !c.liked; set((x) => ({ ...x, liked: on, likes_count: x.likes_count + (on ? 1 : -1) })); try { await api(`/comments/${c.id}`, { body: { on } }); } catch { set((x) => ({ ...x, liked: !on, likes_count: x.likes_count + (on ? -1 : 1) })); } };
  const showReplies = async (c: any) => { if (open[c.id]) { setOpen((o) => { const n = { ...o }; delete n[c.id]; return n; }); return; } try { const r = await api(`/comments?contentId=${contentId}&parent=${c.id}&limit=50`); setOpen((o) => ({ ...o, [c.id]: r.items })); } catch { toast('err', 'Could not load replies'); } };
  const Row = ({ c, parent }: { c: any; parent?: string }) => (
    <li className="flex gap-3"><Avatar src={c.author?.avatar_url} name={c.author?.display_name} size={32} />
      <div className="min-w-0 flex-1"><p className="text-xs text-mute"><Link href={c.author?.username ? `/u/${c.author.username}` : '#'} className="font-medium text-paper">{c.author?.display_name ?? 'Deleted user'}</Link> · {timeAgo(c.created_at)}</p><p className="whitespace-pre-wrap break-words text-sm">{c.body}</p>
        <div className="mt-1 flex items-center gap-3 text-xs text-mute"><button onClick={() => like(c, (fn) => parent ? setOpen((o) => ({ ...o, [parent]: o[parent].map((x) => (x.id === c.id ? fn(x) : x)) })) : setItems((p) => p.map((x) => (x.id === c.id ? fn(x) : x))))} className={c.liked ? 'text-saffron' : 'hover:text-paper'} aria-pressed={c.liked}>♥ {c.likes_count || ''}</button>{!parent && <button onClick={() => setReply({ id: c.id, name: c.author?.display_name ?? '' })} className="hover:text-paper">Reply</button>}{c.mine && <button onClick={() => del(c, parent)} className="hover:text-red-300">Delete</button>}</div>
        {!parent && c.replies_count > 0 && <button onClick={() => showReplies(c)} className="mt-1 text-xs text-saffron">{open[c.id] ? 'Hide replies' : `View ${c.replies_count} repl${c.replies_count === 1 ? 'y' : 'ies'}`}</button>}
        {!parent && open[c.id] && <ul className="mt-2 space-y-3">{open[c.id].map((r) => <Row key={r.id} c={r} parent={c.id} />)}</ul>}
      </div></li>
  );
  if (!enabled) return <p className="rounded-xl bg-ink-800 p-4 text-sm text-mute">Comments are turned off for this content.</p>;
  return (
    <section aria-label="Comments">
      <div className="mb-4">{reply && <p className="mb-1 text-xs text-mute">Replying to {reply.name} <button className="text-saffron" onClick={() => setReply(null)}>cancel</button></p>}
        <div className="flex gap-2"><input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && post()} maxLength={2000} placeholder={viewer.id ? 'Add a comment…' : 'Log in to comment'} aria-label="Write a comment" className="input" /><button onClick={post} disabled={busy || !text.trim()} className="btn btn-primary">Post</button></div></div>
      {loading && !items.length ? <div className="space-y-3"><Skeleton className="h-12" /><Skeleton className="h-12" /></div> : !items.length ? <p className="py-6 text-center text-sm text-mute">No comments yet. Start the conversation.</p> : <ul className="space-y-4">{items.map((c) => <Row key={c.id} c={c} />)}</ul>}
      {cursor && <button disabled={loading} onClick={() => load(false)} className="btn btn-ghost mt-3 w-full">Load more comments</button>}
    </section>
  );
}

function ActionBtn({ icon: Icon, label, count, active, onClick }: { icon: any; label: string; count?: number; active?: boolean; onClick: () => void }) {
  return <button onClick={onClick} aria-label={label} aria-pressed={active} className={`flex min-h-[40px] items-center gap-1.5 rounded-lg px-2 text-sm transition-colors hover:bg-ink-700 ${active ? 'text-saffron' : 'text-mute hover:text-paper'}`}><Icon size={18} fill={active && (label === 'Like' || label === 'Save') ? 'currentColor' : 'none'} />{count !== undefined && <span>{fmtCount(count)}</span>}</button>;
}

export function PostCard({ item, onChange, onDelete }: { item: Item; onChange: (p: Partial<Item>) => void; onDelete: (id: string) => void }) {
  const eng = useEngagement(item, onChange); const [comments, setComments] = useState(false); const [share, setShare] = useState(false); const [report, setReport] = useState(false); const [menu, setMenu] = useState(false); const [del, setDel] = useState(false);
  const toast = useToast(); const login = useRequireLogin(); const a = item.author;
  const imgs = item.media.filter((m) => m.media_type === 'image'); const vid = item.media.find((m) => m.media_type === 'video');
  const [seen, setSeen] = useState(false);
  return (
    <article className="card p-4">
      <header className="flex items-center gap-3">
        <Link href={a ? `/u/${a.username}` : '#'}><Avatar src={a?.avatar_url} name={a?.display_name} size={40} /></Link>
        <div className="min-w-0 flex-1"><Link href={a ? `/u/${a.username}` : '#'} className="block truncate text-sm font-semibold hover:underline">{a?.display_name ?? 'Deleted user'}</Link><p className="truncate text-xs text-mute">@{a?.username} · {timeAgo(item.created_at)}{item.visibility !== 'public' && ` · ${item.visibility}`}</p></div>
        {!item.viewer.mine && a && <button onClick={eng.follow} className={`btn !min-h-[36px] ${item.viewer.following ? 'btn-ghost' : 'btn-primary'}`}>{item.viewer.following ? 'Following' : 'Follow'}</button>}
        <div className="relative"><button aria-label="More options" aria-expanded={menu} onClick={() => setMenu(!menu)} className="rounded-lg p-2 text-mute hover:bg-ink-700"><MoreHorizontal size={18} /></button>
          {menu && <div className="absolute right-0 z-20 mt-1 w-44 rounded-xl border border-ink-600 bg-ink-800 p-1 shadow-xl" onMouseLeave={() => setMenu(false)}>
            {item.viewer.mine ? <button className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-red-300 hover:bg-ink-700" onClick={() => { setMenu(false); setDel(true); }}><Trash2 size={14} /> Delete post</button> : <button className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-ink-700" onClick={() => { setMenu(false); login() && setReport(true); }}><Flag size={14} /> Report</button>}
          </div>}</div>
      </header>
      {item.body && <p className="mt-3 whitespace-pre-wrap break-words text-[15px] leading-6">{item.body.split(/(#[a-zA-Z0-9_]+|https?:\/\/\S+)/g).map((p, i) => p.startsWith('#') ? <Link key={i} href={`/search?q=${encodeURIComponent(p)}`} className="text-saffron">{p}</Link> : /^https?:/.test(p) ? <a key={i} href={p} target="_blank" rel="noopener noreferrer nofollow ugc" className="text-saffron underline">{p}</a> : p)}</p>}
      {item.link_url && <a href={item.link_url} target="_blank" rel="noopener noreferrer nofollow ugc" className="mt-3 block truncate rounded-xl border border-ink-600 px-3 py-2 text-sm text-saffron">{item.link_url}</a>}
      {imgs.length > 0 && <div className={`mt-3 grid gap-1 overflow-hidden rounded-xl ${imgs.length === 1 ? '' : 'grid-cols-2'}`}>{imgs.map((m) => /* eslint-disable-next-line @next/next/no-img-element */ <img key={m.id} src={m.public_url ?? ''} alt="Post image" loading="lazy" className={`w-full object-cover ${imgs.length === 1 ? 'max-h-[560px]' : 'aspect-square'}`} />)}</div>}
      {vid && (vid.public_url ? <video className="mt-3 max-h-[560px] w-full rounded-xl bg-black" controls preload="metadata" playsInline poster={item.thumbnail_url ?? undefined} src={vid.public_url} onPlay={() => { if (!seen) { setSeen(true); api(`/content/${item.id}/view`, { body: { session: sessionStorage.getItem('maro-sk') ?? 'anon' } }).catch(() => {}); } }} /> : <p className="mt-3 rounded-xl bg-ink-700 p-4 text-sm text-mute">This video is still processing.</p>)}
      <footer className="mt-3 flex items-center justify-between border-t border-ink-700 pt-2">
        <div className="flex items-center"><ActionBtn icon={Heart} label="Like" count={item.likes_count} active={item.viewer.liked} onClick={() => eng.toggle('like')} />
          <ActionBtn icon={MessageCircle} label="Comments" count={item.comments_count} onClick={() => setComments(!comments)} />
          {!item.viewer.mine && <ActionBtn icon={Repeat2} label="Repost" count={item.reposts_count} active={item.viewer.reposted} onClick={() => eng.toggle('repost')} />}
          <ActionBtn icon={Share2} label="Share" count={item.shares_count} onClick={() => setShare(true)} /></div>
        <ActionBtn icon={Bookmark} label="Save" active={item.viewer.saved} onClick={() => eng.toggle('save')} />
      </footer>
      {comments && <div className="mt-3 border-t border-ink-700 pt-3"><CommentsPanel contentId={item.id} enabled={item.comments_enabled} onCount={(d) => onChange({ comments_count: Math.max(0, item.comments_count + d) })} /></div>}
      {share && <ShareModal item={item} onClose={() => setShare(false)} />}
      {report && <ReportModal target={{ type: 'content', id: item.id }} onClose={() => setReport(false)} />}
      {del && <Confirm danger title="Delete post?" text="This permanently removes the post, its media and its comments." confirmLabel="Delete" onClose={() => setDel(false)} onConfirm={async () => { try { await api(`/content/${item.id}`, { method: 'DELETE' }); onDelete(item.id); toast('ok', 'Post deleted.'); } catch (e) { toast('err', e instanceof Error ? e.message : 'Failed'); } }} />}
    </article>
  );
}

export function VideoCard({ item, compact }: { item: Item; compact?: boolean }) {
  const a = item.author;
  return (
    <article className={compact ? 'flex gap-3' : ''}>
      <Link href={`/watch/${item.id}`} className={`group relative block overflow-hidden rounded-xl bg-ink-700 ${compact ? 'w-40 shrink-0' : ''}`} aria-label={item.title ?? 'Video'}>
        <div className="aspect-video">{item.thumbnail_url ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={item.thumbnail_url} alt="" loading="lazy" className="h-full w-full object-cover transition-transform group-hover:scale-[1.03]" /> : <div className="grid h-full place-items-center text-xs text-mute">{item.status === 'processing' ? 'Processing…' : 'No thumbnail'}</div>}</div>
        {item.duration_seconds ? <span className="absolute bottom-1.5 right-1.5 rounded bg-black/80 px-1.5 py-0.5 text-xs">{fmtDuration(item.duration_seconds)}</span> : null}
      </Link>
      <div className={`flex gap-3 ${compact ? 'min-w-0 flex-1' : 'mt-2'}`}>
        {!compact && <Link href={a ? `/u/${a.username}` : '#'}><Avatar src={a?.avatar_url} name={a?.display_name} size={36} /></Link>}
        <div className="min-w-0"><Link href={`/watch/${item.id}`} className="line-clamp-2 text-sm font-medium leading-snug">{item.title}</Link>
          <Link href={a ? `/u/${a.username}` : '#'} className="mt-0.5 block truncate text-xs text-mute hover:text-paper">{a?.display_name}</Link>
          <p className="text-xs text-mute">{fmtCount(item.views_count)} views · {timeAgo(item.created_at)}{item.category ? ` · ${item.category}` : ''}</p></div>
      </div>
    </article>
  );
}
export function VideoGridSkeleton({ n = 8 }: { n?: number }) { return <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{Array.from({ length: n }).map((_, i) => <div key={i}><Skeleton className="aspect-video" /><Skeleton className="mt-2 h-4 w-3/4" /><Skeleton className="mt-1 h-3 w-1/2" /></div>)}</div>; }

/** Infinite-scroll sentinel. */
export function LoadMore({ onVisible, loading, done }: { onVisible: () => void; loading: boolean; done: boolean }) {
  const ref = useInView(onVisible, !done && !loading);
  return <div ref={ref} className="py-6 text-center text-xs text-mute">{loading ? <Spinner /> : done ? '' : ' '}</div>;
}
export { Empty, Eye };
