import { admin, clientIpHash, getCtx, json, rateLimit } from '@/lib/m/api';
export const runtime = 'nodejs';

// Selects an eligible ad for a placement. Frequency capping and billing happen when events are recorded (ad_record_event).
export async function GET(req: Request) {
  const u = new URL(req.url); const placement = u.searchParams.get('placement') || ''; const session = (u.searchParams.get('session') || '').slice(0, 64);
  if (!['video_feed', 'shorts_feed', 'stories', 'home_feed', 'music', 'search'].includes(placement) || !session) return json({ ad: null });
  if (!rateLimit(`adserve:${clientIpHash(req)}`, 60, 60_000)) return json({ ad: null });
  try {
    const a = admin(); const ctx = await getCtx(); const nowIso = new Date().toISOString();
    const country = (req.headers.get('x-vercel-ip-country') || req.headers.get('cf-ipcountry') || '').toUpperCase();
    let q = a.from('ad_campaigns').select('id, advertiser_id, objective, target_countries, spent_cents, total_budget_cents, daily_budget_cents, creatives:ad_creatives(*)').eq('status', 'active').contains('placements', [placement]).lte('start_at', nowIso).gte('end_at', nowIso).limit(30);
    const { data } = await q;
    let cands = (data ?? []).filter((c: any) => c.spent_cents < c.total_budget_cents && c.creatives?.length && (!c.target_countries?.length || (country && c.target_countries.includes(country))) && c.advertiser_id !== ctx.user?.id);
    if (!cands.length) return json({ ad: null });
    const { data: seen } = await a.from('ad_events').select('campaign_id').eq('session_key', session).eq('event_type', 'impression').gte('created_at', new Date(Date.now() - 864e5).toISOString());
    const counts = new Map<string, number>(); (seen ?? []).forEach((s: any) => counts.set(s.campaign_id, (counts.get(s.campaign_id) ?? 0) + 1));
    cands = cands.filter((c: any) => (counts.get(c.id) ?? 0) < 3);
    if (!cands.length) return json({ ad: null });
    cands.sort((x: any, y: any) => (counts.get(x.id) ?? 0) - (counts.get(y.id) ?? 0) || x.spent_cents / x.total_budget_cents - y.spent_cents / y.total_budget_cents);
    const c = cands[0]; const cr = c.creatives[Math.floor(Math.random() * c.creatives.length)];
    return json({ ad: { campaignId: c.id, creativeId: cr.id, objective: c.objective, mediaType: cr.media_type, mediaUrl: cr.media_url, thumbnailUrl: cr.thumbnail_url, headline: cr.headline, body: cr.body, cta: cr.cta, destinationUrl: cr.destination_url, durationSeconds: cr.duration_seconds, label: 'Sponsored' } });
  } catch (e) { console.error('[ads/serve]', e); return json({ ad: null }); }
}
