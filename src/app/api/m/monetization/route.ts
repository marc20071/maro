import { admin, body, fail, getSetting, json, requireUser } from '@/lib/m/api';
import { anyPaymentConfigured } from '@/lib/m/providers/payments';
export const runtime = 'nodejs';

async function status(userId: string) {
  const a = admin(); const cfg = await getSetting<any>('monetization', { min_followers: 1000, min_likes: 10000000, min_shorts_views: 10000000, window_days: 0 });
  const { data: e } = await a.rpc('creator_eligibility', { p_user: userId, p_window_days: cfg.window_days ?? 0 });
  const [{ data: m }, { data: earn }, { data: pay }, { data: strikes }] = await Promise.all([a.from('creator_monetization').select('*').eq('user_id', userId).maybeSingle(), a.from('creator_earnings').select('*').eq('user_id', userId).order('period_start', { ascending: false }).limit(50), a.from('creator_payouts').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(50), a.from('copyright_strikes').select('id').eq('user_id', userId).eq('active', true).gt('expires_at', new Date().toISOString())]);
  const likesOk = e.eligible_likes >= cfg.min_likes; const viewsOk = e.eligible_shorts_views >= cfg.min_shorts_views; const followersOk = e.followers >= cfg.min_followers;
  return { requirements: { followers: cfg.min_followers, likes: cfg.min_likes, shortsViews: cfg.min_shorts_views, windowDays: cfg.window_days ?? 0 }, current: { followers: e.followers, eligibleLikes: e.eligible_likes, eligibleShortsViews: e.eligible_shorts_views },
    eligible: followersOk && (likesOk || viewsOk) && (strikes?.length ?? 0) < 3, checks: { followers: followersOk, likes: likesOk, shortsViews: viewsOk, copyrightStandingOk: (strikes?.length ?? 0) < 3 }, activeStrikes: strikes?.length ?? 0,
    application: m ?? { status: 'not_applied' }, earnings: earn ?? [], payouts: pay ?? [], balanceCents: (earn ?? []).filter((x: any) => x.status === 'approved').reduce((s: number, x: any) => s + Number(x.amount_cents), 0) - (pay ?? []).filter((x: any) => ['requested', 'processing', 'paid'].includes(x.status)).reduce((s: number, x: any) => s + Number(x.amount_cents), 0),
    payoutsConfigured: anyPaymentConfigured(),
    policies: ['Only original content you own or have rights to is eligible.', 'Eligible likes and Shorts views exclude self-activity, duplicate activity, bot or velocity-flagged traffic, and content that is restricted or removed.', 'Three active copyright strikes make an account ineligible.', 'Approval is reviewed manually and may be suspended for policy violations or invalid traffic.', 'Earnings are recorded from real ad revenue attributed by admins. Payouts are only marked paid after a payment provider confirms them.'] };
}
export async function GET() { const r = await requireUser(); if ('res' in r) return r.res; try { return json(await status(r.ctx.user.id)); } catch (e) { console.error(e); return fail('Monetization data unavailable (is SUPABASE_SERVICE_ROLE_KEY set?).', 500); } }
export async function POST(req: Request) { // apply
  const r = await requireUser(); if ('res' in r) return r.res; const b = await body<any>(req);
  if (b.acceptPolicies !== true) return fail('Accept the monetization policies to apply.');
  const s = await status(r.ctx.user.id);
  if (!s.eligible) return fail('You do not meet the eligibility requirements yet.', 403);
  if (['pending', 'approved'].includes(s.application.status)) return fail('You already have an active application.');
  if (s.application.status === 'suspended') return fail('Your monetization is suspended.', 403);
  const { error } = await admin().from('creator_monetization').upsert({ user_id: r.ctx.user.id, status: 'pending', applied_at: new Date().toISOString(), policy_accepted_at: new Date().toISOString(), snapshot: s.current, rejection_reason: null, updated_at: new Date().toISOString() });
  return error ? fail('Could not submit application.', 500) : json({ ok: true });
}
