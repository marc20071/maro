import { admin, body, fail, getSetting, isUuid, json, notify, page, requireAdmin, str } from '@/lib/m/api';
export const runtime = 'nodejs';
type P = { params: Promise<{ resource: string }> };

// Role map: which admin roles may touch which resource. 'super' can do everything.
const ROLES: Record<string, string[]> = {
  overview: ['moderator', 'finance', 'copyright'], users: ['moderator'], content: ['moderator', 'copyright'], tracks: ['moderator', 'copyright'], stories: ['moderator'], playlists: ['moderator'],
  reports: ['moderator'], claims: ['copyright'], disputes: ['copyright'], monetization: ['finance'], advertisers: ['finance'], campaigns: ['moderator', 'finance'],
  payouts: ['finance'], earnings: ['finance'], transactions: ['finance'], settings: [], moderation: ['moderator'],
};
const TABLE: Record<string, { table: string; select?: string; order?: string }> = {
  users: { table: 'profiles', select: 'id, email, display_name, username, is_admin, admin_role, is_suspended, is_creator, followers_count, created_at' },
  content: { table: 'content', select: 'id, kind, title, body, author_id, status, visibility, copyright_status, views_count, likes_count, created_at' },
  tracks: { table: 'music_tracks', select: 'id, title, owner_id, artist_id, status, copyright_status, plays_count, created_at' },
  stories: { table: 'stories', select: 'id, author_id, story_type, audience, views_count, expires_at, created_at' },
  playlists: { table: 'playlists', select: 'id, name, owner_id, is_public, followers_count, created_at' },
  reports: { table: 'reports', select: '*' }, claims: { table: 'copyright_claims', select: '*' }, disputes: { table: 'copyright_disputes', select: '*' },
  monetization: { table: 'creator_monetization', select: '*', order: 'updated_at' }, advertisers: { table: 'advertisers', select: '*' }, campaigns: { table: 'ad_campaigns', select: '*, creatives:ad_creatives(*)' },
  payouts: { table: 'creator_payouts', select: '*' }, earnings: { table: 'creator_earnings', select: '*' }, transactions: { table: 'ad_transactions', select: '*' }, moderation: { table: 'moderation_actions', select: '*' },
};

export async function GET(req: Request, { params }: P) {
  const { resource } = await params; const g = await requireAdmin(ROLES[resource] ?? []); if ('res' in g) return g.res; const a = admin(); const u = new URL(req.url); const { limit, offset, next } = page(u, 30, 100);
  if (resource === 'settings') { const { data } = await a.from('app_settings').select('key, value').in('key', ['monetization', 'ads', 'limits', 'categories', 'revenue_share']); const { data: th } = await a.from('chat_themes').select('*').order('sort_order'); return json({ settings: Object.fromEntries((data ?? []).map((x: any) => [x.key, x.value])), chatThemes: th ?? [] }); }
  if (resource === 'overview') {
    const c = async (t: string, f?: (q: any) => any) => { let q = a.from(t).select('*', { count: 'exact', head: true }); if (f) q = f(q); const { count } = await q; return count ?? 0; };
    const [users, posts, videos, shorts, tracks, stories, openReports, pendingClaims, pendingMon, pendingCamps, activeCamps, openDisputes, pendingPayouts, sums] = await Promise.all([c('profiles'), c('content', (q) => q.eq('kind', 'post')), c('content', (q) => q.eq('kind', 'video')), c('content', (q) => q.eq('kind', 'short')), c('music_tracks'), c('stories', (q) => q.gt('expires_at', new Date().toISOString())), c('reports', (q) => q.eq('status', 'open')), c('copyright_claims', (q) => q.in('status', ['submitted', 'reviewing'])), c('creator_monetization', (q) => q.eq('status', 'pending')), c('ad_campaigns', (q) => q.eq('status', 'pending_review')), c('ad_campaigns', (q) => q.eq('status', 'active')), c('copyright_disputes', (q) => q.eq('status', 'open')), c('creator_payouts', (q) => q.in('status', ['requested', 'processing', 'unconfigured'])), a.from('ad_campaigns').select('spent_cents, impressions, clicks, eligible_views')]);
    const rev = (sums.data ?? []).reduce((s: any, x: any) => ({ spent: s.spent + Number(x.spent_cents), impressions: s.impressions + Number(x.impressions), clicks: s.clicks + Number(x.clicks), views: s.views + Number(x.eligible_views) }), { spent: 0, impressions: 0, clicks: 0, views: 0 });
    return json({ users, posts, videos, shorts, tracks, activeStories: stories, openReports, pendingClaims, openDisputes, pendingMonetization: pendingMon, pendingCampaigns: pendingCamps, activeCampaigns: activeCamps, pendingPayouts, adRevenueCents: rev.spent, adImpressions: rev.impressions, adClicks: rev.clicks, adEligibleViews: rev.views });
  }
  const t = TABLE[resource]; if (!t) return fail('Unknown resource.', 404);
  let q = a.from(t.table).select(t.select ?? '*'); const status = u.searchParams.get('status'); const qs = str(u.searchParams.get('q'), 60);
  if (status) q = q.eq('status', status);
  if (qs && resource === 'users') q = q.or(`email.ilike.%${qs.replace(/[%,()]/g, '')}%,username.ilike.%${qs.replace(/[%,()]/g, '')}%,display_name.ilike.%${qs.replace(/[%,()]/g, '')}%`);
  const { data, error } = await q.order(t.order ?? 'created_at', { ascending: false }).range(offset, offset + limit - 1); if (error) return fail(error.message, 500);
  return json({ items: data ?? [], nextCursor: next(data?.length ?? 0) });
}

// POST {action, id, ...}
export async function POST(req: Request, { params }: P) {
  const { resource } = await params; const g = await requireAdmin(ROLES[resource] ?? []); if ('res' in g) return g.res; const a = admin(); const b = await body<any>(req); const adminId = g.ctx.user.id;
  const log = (type: string, id: string, action: string, reason?: string) => a.from('moderation_actions').insert({ admin_id: adminId, target_type: type, target_id: id, action, reason: reason ?? null });
  const reason = str(b.reason, 500);

  if (resource === 'settings') {
    if (g.role !== 'super') return fail('Only super admins can change platform settings.', 403);
    const key = b.key; if (!['monetization', 'ads', 'limits', 'categories', 'revenue_share'].includes(key)) return fail('Unknown setting.');
    const v = b.value; if (key === 'categories' ? !Array.isArray(v) : typeof v !== 'object' || !v) return fail('Invalid value.');
    if (key === 'monetization') for (const k of ['min_followers', 'min_likes', 'min_shorts_views', 'window_days']) if (!(Number(v[k]) >= 0)) return fail(`${k} must be a non-negative number.`);
    if (key === 'ads') for (const k of ['cost_per_view_cents', 'cost_per_click_cents', 'cost_per_1000_impressions_cents']) if (!(Number(v[k]) >= 0)) return fail(`${k} must be a non-negative number.`);
    await a.from('app_settings').upsert({ key, value: v, updated_at: new Date().toISOString() }); await log('setting', key, 'update'); return json({ ok: true });
  }
  if (!isUuid(b.id) && !(resource === 'users' && isUuid(b.userId))) return fail('Missing id.');
  const id = b.id ?? b.userId;

  if (resource === 'users') {
    if (id === adminId && ['suspend', 'set_role'].includes(b.action)) return fail('You cannot do that to yourself.');
    if (b.action === 'suspend' || b.action === 'unsuspend') { await a.from('profiles').update({ is_suspended: b.action === 'suspend' }).eq('id', id); await log('user', id, b.action, reason); return json({ ok: true }); }
    if (b.action === 'set_role') { if (g.role !== 'super') return fail('Super admin only.', 403); const role = b.role === 'none' ? null : b.role; if (role && !['super', 'moderator', 'finance', 'copyright'].includes(role)) return fail('Invalid role.'); await a.from('profiles').update({ is_admin: !!role, admin_role: role }).eq('id', id); await log('user', id, 'set_role:' + (role ?? 'none')); return json({ ok: true }); }
  }
  if (resource === 'content' || resource === 'tracks') {
    const table = resource === 'content' ? 'content' : 'music_tracks'; const owner = resource === 'content' ? 'author_id' : 'owner_id';
    if (['remove', 'restore', 'restrict'].includes(b.action)) { await a.from(table).update(b.action === 'remove' ? { status: 'removed' } : b.action === 'restore' ? { status: 'published' } : { copyright_status: 'restricted' }).eq('id', id); await log(table, id, b.action, reason); const { data: t } = await a.from(table).select(owner).eq('id', id).maybeSingle(); if (t) notify({ user: (t as any)[owner], type: 'system', entityType: table, entityId: id, message: `Moderation: your content was ${b.action}d. ${reason}`.trim() }); return json({ ok: true }); }
  }
  if (resource === 'stories' && b.action === 'remove') { await a.from('stories').delete().eq('id', id); await log('story', id, 'remove', reason); return json({ ok: true }); }
  if (resource === 'playlists' && b.action === 'remove') { await a.from('playlists').delete().eq('id', id); await log('playlist', id, 'remove', reason); return json({ ok: true }); }
  if (resource === 'reports') {
    if (!['reviewing', 'actioned', 'dismissed'].includes(b.action)) return fail('Invalid action.'); await a.from('reports').update({ status: b.action, resolved_by: adminId, resolved_at: b.action === 'reviewing' ? null : new Date().toISOString() }).eq('id', id); await log('report', id, b.action, reason); return json({ ok: true });
  }
  if (resource === 'claims') {
    if (!['reviewing', 'uphold', 'reject'].includes(b.action)) return fail('Invalid action.'); const { data: c } = await a.from('copyright_claims').select('*').eq('id', id).maybeSingle(); if (!c) return fail('Not found.', 404);
    const table = c.target_type === 'content' ? 'content' : 'music_tracks'; const owner = c.target_type === 'content' ? 'author_id' : 'owner_id';
    if (b.action === 'reviewing') { await a.from('copyright_claims').update({ status: 'reviewing' }).eq('id', id); return json({ ok: true }); }
    const upheld = b.action === 'uphold'; await a.from('copyright_claims').update({ status: upheld ? 'upheld' : 'rejected', decision_note: reason || null, decided_by: adminId, decided_at: new Date().toISOString() }).eq('id', id);
    const { data: t } = await a.from(table).select(owner).eq('id', c.target_id).maybeSingle(); const ownerId = (t as any)?.[owner];
    await a.from(table).update({ copyright_status: upheld ? 'restricted' : 'reviewed' }).eq('id', c.target_id);
    if (upheld && ownerId) { await a.from('copyright_strikes').insert({ user_id: ownerId, claim_id: id }); const { count } = await a.from('copyright_strikes').select('*', { count: 'exact', head: true }).eq('user_id', ownerId).eq('active', true).gt('expires_at', new Date().toISOString()); if ((count ?? 0) >= 3) { await a.from('profiles').update({ is_suspended: true }).eq('id', ownerId); await a.from('creator_monetization').update({ status: 'suspended', suspension_reason: 'Repeat copyright infringement' }).eq('user_id', ownerId); await log('user', ownerId, 'repeat_infringer_suspended'); } }
    if (ownerId) notify({ user: ownerId, type: 'copyright', entityType: 'claim', entityId: id, message: upheld ? 'A copyright claim against your content was upheld. You can dispute or appeal.' : 'A copyright claim against your content was rejected.' }); await log('claim', id, b.action, reason); return json({ ok: true });
  }
  if (resource === 'disputes') {
    if (!['accept', 'reject'].includes(b.action)) return fail('Invalid action.'); const { data: d } = await a.from('copyright_disputes').select('*, claim:copyright_claims(*)').eq('id', id).maybeSingle(); if (!d) return fail('Not found.', 404);
    const ok = b.action === 'accept'; await a.from('copyright_disputes').update({ status: ok ? 'accepted' : 'rejected', decision_note: reason || null, decided_by: adminId, decided_at: new Date().toISOString() }).eq('id', id);
    const cl = (d as any).claim; const table = cl.target_type === 'content' ? 'content' : 'music_tracks';
    if (ok) { await a.from('copyright_claims').update({ status: 'withdrawn' }).eq('id', cl.id); await a.from('copyright_strikes').update({ active: false }).eq('claim_id', cl.id); await a.from(table).update({ copyright_status: 'reviewed' }).eq('id', cl.target_id); } else { await a.from(table).update({ copyright_status: 'restricted' }).eq('id', cl.target_id); }
    notify({ user: d.user_id, type: 'copyright', entityType: 'claim', entityId: cl.id, message: ok ? 'Your dispute was accepted.' : 'Your dispute was rejected.' }); await log('dispute', id, b.action, reason); return json({ ok: true });
  }
  if (resource === 'monetization') {
    if (!['approve', 'reject', 'suspend', 'reinstate'].includes(b.action)) return fail('Invalid action.'); if (['reject', 'suspend'].includes(b.action) && !reason) return fail('A reason is required.');
    const m: any = { reviewed_at: new Date().toISOString(), reviewed_by: adminId, updated_at: new Date().toISOString() };
    if (b.action === 'approve' || b.action === 'reinstate') { if (b.action === 'approve') { const cfg = await getSetting<any>('monetization', {}); const { data: e } = await a.rpc('creator_eligibility', { p_user: id, p_window_days: cfg.window_days ?? 0 }); if (!(e.followers >= cfg.min_followers && (e.eligible_likes >= cfg.min_likes || e.eligible_shorts_views >= cfg.min_shorts_views))) return fail('Creator no longer meets the current requirements.', 409); } m.status = 'approved'; m.rejection_reason = null; m.suspension_reason = null; }
    else if (b.action === 'reject') { m.status = 'rejected'; m.rejection_reason = reason; } else { m.status = 'suspended'; m.suspension_reason = reason; }
    await a.from('creator_monetization').update(m).eq('user_id', id); await log('monetization', id, b.action, reason); notify({ user: id, type: 'monetization', message: `Monetization ${m.status}${reason ? ': ' + reason : ''}` }); return json({ ok: true });
  }
  if (resource === 'campaigns') {
    const { data: c } = await a.from('ad_campaigns').select('advertiser_id, status, start_at').eq('id', id).maybeSingle(); if (!c) return fail('Not found.', 404);
    if (b.action === 'approve') { if (c.status !== 'pending_review') return fail('Campaign is not pending review.'); await a.from('ad_campaigns').update({ status: new Date(c.start_at) <= new Date() ? 'active' : 'approved', reviewed_by: adminId, reviewed_at: new Date().toISOString(), review_note: null }).eq('id', id); }
    else if (b.action === 'reject') { if (!reason) return fail('A reason is required.'); await a.from('ad_campaigns').update({ status: 'rejected', reviewed_by: adminId, reviewed_at: new Date().toISOString(), review_note: reason }).eq('id', id); }
    else if (b.action === 'suspend') { if (!reason) return fail('A reason is required.'); await a.from('ad_campaigns').update({ status: 'suspended', review_note: reason }).eq('id', id); }
    else return fail('Invalid action.'); await log('campaign', id, b.action, reason); notify({ user: c.advertiser_id, type: 'campaign_update', entityType: 'campaign', entityId: id, message: `Your campaign was ${b.action}${b.action === 'approve' ? 'd' : 'ed'}${reason ? ': ' + reason : ''}` }); return json({ ok: true });
  }
  if (resource === 'advertisers') { if (!['approve', 'suspend'].includes(b.action)) return fail('Invalid action.'); await a.from('advertisers').update({ status: b.action === 'approve' ? 'approved' : 'suspended' }).eq('user_id', id); if (b.action === 'suspend') await a.from('ad_campaigns').update({ status: 'suspended' }).eq('advertiser_id', id).in('status', ['active', 'approved', 'paused']); await log('advertiser', id, b.action, reason); return json({ ok: true }); }
  if (resource === 'earnings') { // finance records earnings from real revenue; nothing is auto-generated
    if (b.action === 'create') { const cents = Math.round(Number(b.amount) * 100); if (!(cents > 0) || !isUuid(b.userId) || !b.period_start || !b.period_end) return fail('user, amount and period are required.'); const { data: m } = await a.from('creator_monetization').select('status').eq('user_id', b.userId).maybeSingle(); if (m?.status !== 'approved') return fail('Creator is not approved for monetization.', 409); await a.from('creator_earnings').insert({ user_id: b.userId, amount_cents: cents, period_start: b.period_start, period_end: b.period_end, source: str(b.source, 40) || 'ads', note: reason || null, status: 'approved' }); await log('earnings', b.userId, 'create'); return json({ ok: true }); }
    if (['void'].includes(b.action)) { await a.from('creator_earnings').update({ status: 'void' }).eq('id', id); return json({ ok: true }); }
  }
  if (resource === 'payouts') {
    const map: Record<string, string> = { process: 'processing', paid: 'paid', fail: 'failed', cancel: 'cancelled' }; if (!map[b.action]) return fail('Invalid action.');
    if (b.action === 'paid' && !str(b.providerRef, 120)) return fail('Enter the provider transaction reference to mark a payout as paid.');
    await a.from('creator_payouts').update({ status: map[b.action], provider_ref: str(b.providerRef, 120) || null, failure_reason: b.action === 'fail' ? reason : null, processed_at: ['paid', 'failed'].includes(map[b.action]) ? new Date().toISOString() : null }).eq('id', id); await log('payout', id, b.action, reason); return json({ ok: true });
  }
  return fail('Unsupported action.', 400);
}
