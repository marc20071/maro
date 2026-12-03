'use client';
import Link from 'next/link';
import Script from 'next/script';
import { useParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Bookmark, Flag, Heart, Repeat2, Share2 } from 'lucide-react';
import { api, fmtCount, sessionKey, timeAgo } from '@/lib/m/client';
import { CommentsPanel, ReportModal, ShareModal, VideoCard, useEngagement, type Item } from '@/components/m/content';
import Sponsored from '@/components/m/Sponsored';
import { Avatar, ErrorBox, Notice, Skeleton, useRequireLogin } from '@/components/m/ui';

declare global { interface Window { Hls?: any } }
const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];

export default function WatchPage() {
  const { id } = useParams<{ id: string }>(); const [item, setItem] = useState<Item | null>(null); const [err, setErr] = useState<string | null>(null); const [related, setRelated] = useState<Item[]>([]);
  const [share, setShare] = useState(false); const [report, setReport] = useState(false); const [speed, setSpeed] = useState(1); const [levels, setLevels] = useState<{ h: number; i: number }[]>([]); const [level, setLevel] = useState(-1); const [hlsReady, setHlsReady] = useState(false);
  const v = useRef<HTMLVideoElement>(null); const hls = useRef<any>(null); const watched = useRef(0); const lastT = useRef(0); const counted = useRef(false); const login = useRequireLogin(); const [desc, setDesc] = useState(false);
  useEffect(() => { setItem(null); setErr(null); counted.current = false; watched.current = 0; api(`/content/${id}`).then((r: Item) => { setItem(r); api(`/feed?tab=recommended&kind=video&limit=12&exclude=${r.id}`).then((f) => setRelated(f.items)).catch(() => {}); }).catch((e) => setErr(e.message)); }, [id]);
  const media = item?.media.find((m) => m.media_type === 'video');
  const eng = useEngagement(item as Item, (p) => setItem((x) => (x ? { ...x, ...p } : x)));
  // Adaptive streaming (HLS) when the provider supplies a manifest; progressive MP4 otherwise.
  useEffect(() => {
    const el = v.current; if (!el || !media) return; const src = media.playback_url;
    if (src && /\.m3u8/.test(src)) { if (el.canPlayType('application/vnd.apple.mpegurl')) el.src = src; else if (window.Hls?.isSupported()) { const h = new window.Hls(); hls.current = h; h.loadSource(src); h.attachMedia(el); h.on(window.Hls.Events.MANIFEST_PARSED, () => setLevels(h.levels.map((l: any, i: number) => ({ h: l.height, i })).sort((a: any, b: any) => b.h - a.h))); } return () => { hls.current?.destroy(); hls.current = null; }; }
    if (media.public_url) el.src = media.public_url;
  }, [media, hlsReady]);
  useEffect(() => { if (v.current) v.current.playbackRate = speed; }, [speed, media]);
  const send = (completed: boolean) => { if (counted.current && !completed) return; if (watched.current < 3 && !completed) return; counted.current = true; api(`/content/${id}/view`, { body: { session: sessionKey(), watchSeconds: Math.round(watched.current), completed } }).catch(() => {}); };
  useEffect(() => () => { if (watched.current >= 3 && !counted.current) navigator.sendBeacon?.(`/api/m/content/${id}/view`, new Blob([JSON.stringify({ session: sessionKey(), watchSeconds: Math.round(watched.current) })], { type: 'application/json' })); }, [id]);

  if (err) return <ErrorBox message={err} />;
  if (!item) return <div className="grid gap-6 lg:grid-cols-[1fr_380px]"><Skeleton className="aspect-video" /><Skeleton className="h-64" /></div>;
  const a = item.author;
  return (
    <>
      <Script src="https://cdn.jsdelivr.net/npm/hls.js@1.5.15/dist/hls.min.js" strategy="lazyOnload" onLoad={() => setHlsReady(true)} />
      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="min-w-0 space-y-4">
          {item.status === 'processing' || !media || (!media.public_url && !media.playback_url) ? <div className="grid aspect-video place-items-center rounded-2xl bg-ink-800 text-sm text-mute">{item.status === 'failed' ? 'Processing failed. The creator can re-upload.' : 'This video is still processing. Check back shortly.'}</div>
            : <video ref={v} controls playsInline preload="metadata" poster={item.thumbnail_url ?? undefined} className="aspect-video w-full rounded-2xl bg-black" aria-label={item.title ?? 'Video'}
                onTimeUpdate={(e) => { const t = e.currentTarget.currentTime; const d = t - lastT.current; if (d > 0 && d < 1.5 && !e.currentTarget.paused) watched.current += d; lastT.current = t; if (!counted.current && watched.current >= 5) send(false); }}
                onEnded={() => send(true)} onPause={() => watched.current >= 3 && send(false)} onSeeked={(e) => { lastT.current = e.currentTarget.currentTime; }}>
                <track kind="captions" />
              </video>}
          <div className="flex flex-wrap items-center gap-3 text-xs text-mute"><label className="flex items-center gap-1">Speed<select aria-label="Playback speed" value={speed} onChange={(e) => setSpeed(+e.target.value)} className="rounded-lg border border-ink-600 bg-ink-900 px-2 py-1">{SPEEDS.map((s) => <option key={s} value={s}>{s}×</option>)}</select></label>
            {levels.length > 0 && <label className="flex items-center gap-1">Quality<select aria-label="Quality" value={level} onChange={(e) => { const l = +e.target.value; setLevel(l); if (hls.current) hls.current.currentLevel = l; }} className="rounded-lg border border-ink-600 bg-ink-900 px-2 py-1"><option value={-1}>Auto</option>{levels.map((l) => <option key={l.i} value={l.i}>{l.h}p</option>)}</select></label>}
            {!levels.length && <span>Quality: single source (adaptive streaming needs the Cloudflare Stream provider)</span>}</div>
          <h1 className="text-xl font-semibold leading-snug">{item.title}</h1>
          <div className="flex flex-wrap items-center gap-3">
            <Link href={`/u/${a?.username}`} className="flex min-w-0 items-center gap-3"><Avatar src={a?.avatar_url} name={a?.display_name} size={44} /><span className="min-w-0"><span className="block truncate font-medium">{a?.display_name}</span><span className="text-xs text-mute">@{a?.username}</span></span></Link>
            {!item.viewer.mine && <button onClick={eng.follow} className={`btn ${item.viewer.following ? 'btn-ghost' : 'btn-primary'}`}>{item.viewer.following ? 'Subscribed' : 'Subscribe'}</button>}
            <div className="ml-auto flex flex-wrap gap-2">
              <button className="chip" aria-pressed={item.viewer.liked} onClick={() => eng.toggle('like')}><Heart size={16} fill={item.viewer.liked ? 'currentColor' : 'none'} />{fmtCount(item.likes_count)}</button>
              {!item.viewer.mine && <button className="chip" aria-pressed={item.viewer.reposted} onClick={() => eng.toggle('repost')}><Repeat2 size={16} />{fmtCount(item.reposts_count)}</button>}
              <button className="chip" onClick={() => setShare(true)}><Share2 size={16} />Share</button>
              <button className="chip" aria-pressed={item.viewer.saved} onClick={() => eng.toggle('save')}><Bookmark size={16} fill={item.viewer.saved ? 'currentColor' : 'none'} />Save</button>
              {!item.viewer.mine && <button className="chip" onClick={() => login() && setReport(true)}><Flag size={16} />Report</button>}</div></div>
          <div className="card cursor-pointer p-4 text-sm" onClick={() => setDesc(!desc)}><p className="font-medium">{fmtCount(item.views_count)} views · {timeAgo(item.created_at)}{item.category && ` · ${item.category}`}</p><p className={`mt-2 whitespace-pre-wrap break-words ${desc ? '' : 'line-clamp-2'}`}>{item.body || 'No description.'}</p>{item.tags.length > 0 && <p className="mt-2 text-saffron">{item.tags.map((t) => <Link key={t} href={`/search?q=${encodeURIComponent('#' + t)}`} className="mr-2" onClick={(e) => e.stopPropagation()}>#{t}</Link>)}</p>}</div>
          {item.copyright_status === 'not_configured' && item.viewer.mine && <Notice>Automatic copyright scanning is not configured on this platform, so this video was not scanned.</Notice>}
          <Sponsored placement="video_feed" />
          <h2 className="text-lg font-semibold">{fmtCount(item.comments_count)} comments</h2>
          <CommentsPanel contentId={item.id} enabled={item.comments_enabled} onCount={(d) => setItem((x) => (x ? { ...x, comments_count: Math.max(0, x.comments_count + d) } : x))} />
        </div>
        <aside aria-label="Related videos" className="space-y-4"><h2 className="font-semibold">Related</h2>{related.length ? related.map((r) => <VideoCard key={r.id} item={r} compact />) : <p className="text-sm text-mute">No related videos yet.</p>}</aside>
      </div>
      {share && <ShareModal item={item} onClose={() => setShare(false)} />}{report && <ReportModal target={{ type: 'content', id: item.id }} onClose={() => setReport(false)} />}
    </>
  );
}
