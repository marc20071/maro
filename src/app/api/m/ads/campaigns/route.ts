import { admin, body, fail, getSetting, json, requireUser, str } from '@/lib/m/api';
export const runtime = 'nodejs';
const PLACEMENTS = ['video_feed', 'shorts_feed', 'stories', 'home_feed', 'music', 'search'];

export async function GET() {
  const r = await requireUser(); if ('res' in r) return r.res;
  const { data } = await r.ctx.sb.from('ad_campaigns').select('*, creatives:ad_creatives(*)').eq('advertiser_id', r.ctx.user.id).order('created_at', { ascending: false });
  return json({ items: (data ?? []).map((c: any) => ({ ...c, ctr: c.impressions ? +(c.clicks / c.impressions).toFixed(4) : 0, remaining_cents: Math.max(c.total_budget_cents - c.spent_cents, 0) })) });
}
export async function POST(req: Request) {
  const r = await requireUser(); if ('res' in r) return r.res; const { sb, user } = r.ctx; const b = await body<any>(req);
  const { data: adv } = await sb.from('advertisers').select('status').eq('user_id', user.id).maybeSingle(); if (!adv) return fail('Create an advertiser account first.', 403); if (adv.status !== 'approved') return fail('Your advertiser account is not active.', 403);
  const rates = await getSetting<any>('ads', { min_daily_budget_cents: 500 });
  const name = str(b.name, 120); if (name.length < 2) return fail('Campaign name is required.');
  if (!['video_views', 'website_clicks', 'awareness'].includes(b.objective)) return fail('Choose an objective.');
  const placements = (Array.isArray(b.placements) ? b.placements : []).filter((p: string) => PLACEMENTS.includes(p) && (rates.enabled_placements ?? PLACEMENTS).includes(p)); if (!placements.length) return fail('Choose at least one placement.');
  const total = Math.round(Number(b.total_budget) * 100), daily = Math.round(Number(b.daily_budget) * 100);
  if (!(total >= 100) || !(daily >= (rates.min_daily_budget_cents ?? 100)) || daily > total) return fail(`Daily budget must be at least ${((rates.min_daily_budget_cents ?? 100) / 100).toFixed(2)} and not above the total budget.`);
  const start = new Date(b.start_at), end = new Date(b.end_at); if (isNaN(+start) || isNaN(+end) || end <= start) return fail('Set a valid start and end date.'); if (end.getTime() < Date.now()) return fail('End date is in the past.');
  const cr = b.creative ?? {}; let dest: string; try { const u = new URL(String(cr.destination_url)); if (!/^https?:$/.test(u.protocol)) throw 0; dest = u.toString(); } catch { return fail('Enter a valid destination URL (https://…).'); }
  if (typeof cr.path !== 'string' || !cr.path.startsWith(user.id + '/')) return fail('Upload your ad image or video.');
  if (b.objective === 'video_views' && cr.media_type !== 'video') return fail('Video view campaigns need a video creative.');
  const a = admin(); const mediaUrl = a.storage.from('ad-creatives').getPublicUrl(cr.path).data.publicUrl;
  const { data: c, error } = await a.from('ad_campaigns').insert({ advertiser_id: user.id, name, description: str(b.description, 500) || null, objective: b.objective, placements, target_countries: (Array.isArray(b.target_countries) ? b.target_countries : []).map((x: string) => str(x, 2).toUpperCase()).filter(Boolean).slice(0, 50), target_interests: (Array.isArray(b.target_interests) ? b.target_interests : []).map((x: string) => str(x, 30)).filter(Boolean).slice(0, 20), audience: str(b.audience, 30) || 'all', total_budget_cents: total, daily_budget_cents: daily, start_at: start.toISOString(), end_at: end.toISOString(), status: 'pending_review' }).select('*').single();
  if (error || !c) return fail('Could not create campaign: ' + (error?.message ?? ''), 400);
  await a.from('ad_creatives').insert({ campaign_id: c.id, media_type: cr.media_type === 'video' ? 'video' : 'image', media_url: mediaUrl, thumbnail_url: cr.thumbnail_path && String(cr.thumbnail_path).startsWith(user.id + '/') ? a.storage.from('ad-creatives').getPublicUrl(cr.thumbnail_path).data.publicUrl : null, headline: str(cr.headline, 90) || null, body: str(cr.body, 300) || null, destination_url: dest, cta: str(cr.cta, 30) || 'Learn more', duration_seconds: Math.round(Number(cr.duration_seconds)) || null });
  return json({ id: c.id, status: c.status }, 201);
}
