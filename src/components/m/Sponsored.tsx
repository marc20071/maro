'use client';
import { useEffect, useRef, useState } from 'react';
import { api, sessionKey } from '@/lib/m/client';

type Ad = { campaignId: string; creativeId: string; objective: string; mediaType: 'image' | 'video'; mediaUrl: string; thumbnailUrl: string | null; headline: string | null; body: string | null; cta: string; destinationUrl: string; durationSeconds: number | null };

/** In-flow sponsored unit. Always labelled, never a popup. Impressions/views/clicks are only *reported*; the server decides validity and cost. */
export default function Sponsored({ placement, className = '' }: { placement: 'video_feed' | 'shorts_feed' | 'stories' | 'home_feed' | 'music' | 'search'; className?: string }) {
  const [ad, setAd] = useState<Ad | null>(null); const ref = useRef<HTMLDivElement>(null); const sentImp = useRef(false); const sentView = useRef(false); const watch = useRef(0);
  useEffect(() => { let off = false; api(`/ads/serve?placement=${placement}&session=${sessionKey()}`).then((r) => !off && setAd(r.ad)).catch(() => {}); return () => { off = true; }; }, [placement]);
  useEffect(() => {
    if (!ad || !ref.current) return; let t: ReturnType<typeof setTimeout> | undefined;
    const o = new IntersectionObserver(([e]) => { clearTimeout(t); if (e.isIntersecting && e.intersectionRatio >= 0.5 && !sentImp.current) t = setTimeout(() => { sentImp.current = true; api('/ads/event', { body: { campaignId: ad.campaignId, creativeId: ad.creativeId, type: 'impression', placement, session: sessionKey() } }).catch(() => {}); }, 1000); }, { threshold: [0.5] });
    o.observe(ref.current); return () => { o.disconnect(); clearTimeout(t); };
  }, [ad, placement]);
  if (!ad) return null;
  const click = () => { api('/ads/event', { body: { campaignId: ad.campaignId, creativeId: ad.creativeId, type: 'click', placement, session: sessionKey() } }).catch(() => {}); window.open(ad.destinationUrl, '_blank', 'noopener,noreferrer'); };
  return (
    <aside ref={ref} aria-label="Sponsored" className={`card overflow-hidden ${className}`}>
      <div className="flex items-center justify-between px-4 pt-3 text-xs"><span className="rounded bg-ink-600 px-1.5 py-0.5 font-semibold uppercase tracking-wide text-mute">Sponsored</span></div>
      {ad.mediaType === 'video'
        ? <video src={ad.mediaUrl} poster={ad.thumbnailUrl ?? undefined} controls playsInline preload="metadata" className="mt-2 max-h-[420px] w-full bg-black"
            onTimeUpdate={(e) => { const v = e.currentTarget; if (!v.paused) watch.current = Math.max(watch.current, v.currentTime); if (!sentView.current && watch.current >= 5 && ad.objective === 'video_views') { sentView.current = true; api('/ads/event', { body: { campaignId: ad.campaignId, creativeId: ad.creativeId, type: 'view', placement, session: sessionKey(), watchSeconds: Math.floor(watch.current) } }).catch(() => {}); } }} />
        : /* eslint-disable-next-line @next/next/no-img-element */ <img src={ad.mediaUrl} alt={ad.headline ?? 'Advertisement'} loading="lazy" className="mt-2 max-h-[420px] w-full object-cover" />}
      <div className="flex items-center gap-3 p-4"><div className="min-w-0 flex-1">{ad.headline && <p className="truncate text-sm font-semibold">{ad.headline}</p>}{ad.body && <p className="line-clamp-2 text-xs text-mute">{ad.body}</p>}</div>
        <button onClick={click} className="btn btn-primary shrink-0 !min-h-[40px]">{ad.cta}</button></div>
    </aside>
  );
}
