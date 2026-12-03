import { admin, body, fail, isUuid, json, requireUser, str } from '@/lib/m/api';
export const runtime = 'nodejs';
type P = { params: Promise<{ id: string }> };
export async function GET(_: Request, { params }: P) { // analytics for one campaign
  const { id } = await params; if (!isUuid(id)) return fail('Not found.', 404); const r = await requireUser(); if ('res' in r) return r.res;
  const { data: c } = await r.ctx.sb.from('ad_campaigns').select('*, creatives:ad_creatives(*)').eq('id', id).maybeSingle(); if (!c) return fail('Campaign not found.', 404);
  const [{ data: daily }, { data: ev }] = await Promise.all([r.ctx.sb.from('ad_daily_spend').select('day, spent_cents').eq('campaign_id', id).order('day'), admin().from('ad_events').select('event_type, placement, is_valid, invalid_reason').eq('campaign_id', id).limit(20000)]);
  const byPlacement = new Map<string, { impressions: number; views: number; clicks: number }>(); const invalid = new Map<string, number>();
  for (const e of ev ?? []) { const p = byPlacement.get(e.placement) ?? { impressions: 0, views: 0, clicks: 0 }; if (e.event_type === 'impression') p.impressions++; else if (e.is_valid) { if (e.event_type === 'view') p.views++; else p.clicks++; } byPlacement.set(e.placement, p); if (!e.is_valid && e.invalid_reason) invalid.set(e.invalid_reason, (invalid.get(e.invalid_reason) ?? 0) + 1); }
  return json({ campaign: c, daily: daily ?? [], byPlacement: [...byPlacement.entries()].map(([placement, v]) => ({ placement, ...v })), invalidReasons: [...invalid.entries()].map(([reason, count]) => ({ reason, count })), billing: { model: c.objective === 'video_views' ? 'per qualifying view' : c.objective === 'website_clicks' ? 'per valid click' : 'per 1,000 impressions', spent_cents: c.spent_cents, remaining_cents: Math.max(c.total_budget_cents - c.spent_cents, 0) } });
}
// PATCH {action:'pause'|'resume'|'end'} or edit {name,description,daily_budget,end_at}. Edits to a live campaign re-enter review only when creative/destination change (not supported here).
export async function PATCH(req: Request, { params }: P) {
  const { id } = await params; const r = await requireUser(); if ('res' in r) return r.res; const b = await body<any>(req);
  const { data: c } = await r.ctx.sb.from('ad_campaigns').select('*').eq('id', id).eq('advertiser_id', r.ctx.user.id).maybeSingle(); if (!c) return fail('Campaign not found.', 404);
  const a = admin(); const patch: any = { updated_at: new Date().toISOString() };
  if (b.action === 'pause') { if (!['active', 'approved'].includes(c.status)) return fail('Only active campaigns can be paused.'); patch.status = 'paused'; }
  else if (b.action === 'resume') { if (c.status !== 'paused') return fail('Campaign is not paused.'); if (new Date(c.end_at) < new Date()) return fail('This campaign has ended.'); patch.status = new Date(c.start_at) <= new Date() ? 'active' : 'approved'; }
  else if (b.action === 'end') { if (['completed', 'rejected', 'suspended'].includes(c.status)) return fail('Campaign already finished.'); patch.status = 'completed'; }
  else { if (c.status === 'suspended') return fail('Suspended campaigns cannot be edited.', 403); if (b.name) patch.name = str(b.name, 120); if ('description' in b) patch.description = str(b.description, 500) || null; if (b.daily_budget != null) { const d = Math.round(Number(b.daily_budget) * 100); if (!(d >= 100) || d > c.total_budget_cents) return fail('Invalid daily budget.'); patch.daily_budget_cents = d; } if (b.end_at) { const e = new Date(b.end_at); if (isNaN(+e) || e <= new Date(c.start_at)) return fail('Invalid end date.'); patch.end_at = e.toISOString(); } if (b.total_budget != null) { const t = Math.round(Number(b.total_budget) * 100); if (t < c.spent_cents || t < (patch.daily_budget_cents ?? c.daily_budget_cents)) return fail('Total budget cannot be below spend or daily budget.'); patch.total_budget_cents = t; } }
  const { error } = await a.from('ad_campaigns').update(patch).eq('id', id); return error ? fail('Could not update campaign.', 400) : json({ ok: true, status: patch.status ?? c.status });
}
