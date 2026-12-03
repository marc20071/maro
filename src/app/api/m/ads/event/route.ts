import { admin, body, clientIpHash, fail, getCtx, isUuid, json, rateLimit, str } from '@/lib/m/api';
export const runtime = 'nodejs';

// The client only REPORTS that something happened. Cost, validity, budget and frequency are decided in SQL (ad_record_event).
export async function POST(req: Request) {
  const b = await body<any>(req); const ip = clientIpHash(req);
  if (!rateLimit(`adev:${ip}`, 90, 60_000)) return json({ ok: false, reason: 'rate_limited' });
  if (!isUuid(b.campaignId) || !['impression', 'view', 'click'].includes(b.type)) return fail('Bad event.');
  const session = str(b.session, 64); if (!session) return fail('Missing session.');
  const ctx = await getCtx(); const country = (req.headers.get('x-vercel-ip-country') || req.headers.get('cf-ipcountry') || '').toUpperCase().slice(0, 2) || null;
  const { data, error } = await admin().rpc('ad_record_event', { p_campaign: b.campaignId, p_creative: isUuid(b.creativeId) ? b.creativeId : null, p_type: b.type, p_placement: str(b.placement, 20), p_viewer: ctx.user?.id ?? null, p_session: session, p_ip_hash: ip, p_country: country, p_watch: Math.round(Math.min(Number(b.watchSeconds) || 0, 3600)) });
  if (error) { console.error('[ads/event]', error.message); return json({ ok: false }); }
  return json(data);
}
