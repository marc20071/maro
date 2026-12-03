import { NextResponse } from 'next/server';
import { createHash } from 'crypto';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { createServerSupabase, createAdminSupabase } from '@/lib/supabase-server';

export type Ctx = { sb: SupabaseClient; user: User | null };

export const json = (data: unknown, status = 200) => NextResponse.json(data, { status });
export const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function getCtx(): Promise<Ctx> {
  const sb = await createServerSupabase();
  const { data: { user } } = await sb.auth.getUser();
  return { sb, user };
}

/** Returns a Ctx with a guaranteed user, or a 401 response. */
export async function requireUser(): Promise<{ ctx: Ctx & { user: User } } | { res: NextResponse }> {
  const ctx = await getCtx();
  if (!ctx.user) return { res: fail('Sign in to do that.', 401) };
  return { ctx: ctx as Ctx & { user: User } };
}

export function admin() {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) throw new Error('SUPABASE_SERVICE_ROLE_KEY is not set.');
  return createAdminSupabase();
}

export async function requireAdmin(roles?: string[]): Promise<{ ctx: Ctx & { user: User }; role: string } | { res: NextResponse }> {
  const r = await requireUser();
  if ('res' in r) return r;
  const { data: me } = await r.ctx.sb.from('profiles').select('is_admin, admin_role').eq('id', r.ctx.user.id).maybeSingle();
  if (!me?.is_admin) return { res: fail('Forbidden.', 403) };
  const role = me.admin_role || 'super';
  if (roles && role !== 'super' && !roles.includes(role)) return { res: fail('Your admin role cannot do that.', 403) };
  return { ctx: r.ctx, role };
}

export async function body<T = Record<string, unknown>>(req: Request): Promise<T> {
  try { return (await req.json()) as T; } catch { return {} as T; }
}

export function page(url: URL, def = 20, max = 50) {
  const limit = Math.min(Math.max(parseInt(url.searchParams.get('limit') || '') || def, 1), max);
  const offset = Math.max(parseInt(url.searchParams.get('cursor') || '') || 0, 0);
  return { limit, offset, next: (n: number) => (n >= limit ? String(offset + limit) : null) };
}

export const clientIpHash = (req: Request) => {
  const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || req.headers.get('x-real-ip') || 'unknown';
  return createHash('sha256').update(ip + (process.env.IP_HASH_SALT || 'maro')).digest('hex').slice(0, 32);
};

export const isUuid = (s: unknown): s is string => typeof s === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
export const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

// Best-effort per-instance rate limiter. For multi-instance production use a shared store (see docs/SETUP.md).
const buckets = new Map<string, number[]>();
export function rateLimit(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const arr = (buckets.get(key) || []).filter((t) => now - t < windowMs);
  if (arr.length >= max) { buckets.set(key, arr); return false; }
  arr.push(now); buckets.set(key, arr);
  if (buckets.size > 5000) for (const k of buckets.keys()) { buckets.delete(k); if (buckets.size < 2500) break; }
  return true;
}

export async function notify(opts: { user: string; actor?: string | null; type: string; entityType?: string; entityId?: string; message?: string }) {
  if (opts.actor && opts.actor === opts.user) return;
  try {
    const a = admin();
    const { data: s } = await a.from('notification_settings').select('muted_types').eq('user_id', opts.user).maybeSingle();
    if (s?.muted_types?.includes(opts.type)) return;
    if (opts.actor) {
      const { data: blocked } = await a.from('user_relations').select('user_id').eq('kind', 'block').or(`and(user_id.eq.${opts.user},target_id.eq.${opts.actor}),and(user_id.eq.${opts.actor},target_id.eq.${opts.user})`).limit(1);
      if (blocked?.length) return;
    }
    await a.from('notifications').insert({ user_id: opts.user, actor_id: opts.actor ?? null, type: opts.type, entity_type: opts.entityType ?? null, entity_id: opts.entityId ?? null, message: opts.message ?? null });
  } catch (e) { console.error('[notify]', e); }
}

export async function getSetting<T = Record<string, unknown>>(key: string, fallback: T): Promise<T> {
  try {
    const { data } = await admin().from('app_settings').select('value').eq('key', key).maybeSingle();
    return (data?.value as T) ?? fallback;
  } catch { return fallback; }
}

/** Attach author info + viewer state to content rows. */
export async function hydrateContent(ctx: Ctx, rows: any[]) {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const authorIds = [...new Set(rows.map((r) => r.author_id))];
  const [authors, media, liked, saved, reposted, following] = await Promise.all([
    ctx.sb.from('public_profiles').select('id, username, display_name, avatar_url, is_creator').in('id', authorIds),
    ctx.sb.from('content_media').select('*').in('content_id', ids).order('position'),
    ctx.user ? ctx.sb.from('content_likes').select('content_id').eq('user_id', ctx.user.id).in('content_id', ids) : Promise.resolve({ data: [] as any[] }),
    ctx.user ? ctx.sb.from('content_saves').select('content_id').eq('user_id', ctx.user.id).in('content_id', ids) : Promise.resolve({ data: [] as any[] }),
    ctx.user ? ctx.sb.from('content_reposts').select('content_id').eq('user_id', ctx.user.id).in('content_id', ids) : Promise.resolve({ data: [] as any[] }),
    ctx.user ? ctx.sb.from('follows').select('followee_id').eq('follower_id', ctx.user.id).in('followee_id', authorIds) : Promise.resolve({ data: [] as any[] }),
  ]);
  const A = new Map((authors.data ?? []).map((a: any) => [a.id, a]));
  const L = new Set((liked.data ?? []).map((x: any) => x.content_id));
  const S = new Set((saved.data ?? []).map((x: any) => x.content_id));
  const R = new Set((reposted.data ?? []).map((x: any) => x.content_id));
  const F = new Set((following.data ?? []).map((x: any) => x.followee_id));
  const M = new Map<string, any[]>();
  for (const m of media.data ?? []) { const l = M.get(m.content_id) ?? []; l.push(m); M.set(m.content_id, l); }
  return rows.map((r) => ({ ...r, author: A.get(r.author_id) ?? null, media: M.get(r.id) ?? [], viewer: { liked: L.has(r.id), saved: S.has(r.id), reposted: R.has(r.id), following: F.has(r.author_id), mine: ctx.user?.id === r.author_id } }));
}

/** Ranking: engagement + recency decay + follow boost + preference (categories the viewer liked). Computed in-process on a candidate window. */
export function scoreContent(r: any, opts: { following: Set<string>; prefs: Map<string, number>; now?: number }) {
  const now = opts.now ?? Date.now();
  const ageH = Math.max((now - new Date(r.created_at).getTime()) / 36e5, 0);
  const engagement = Math.log1p(r.likes_count * 3 + r.comments_count * 4 + r.shares_count * 5 + r.reposts_count * 4 + r.saves_count * 3 + r.views_count * 0.2);
  const completion = r.views_count > 0 ? Math.min(r.completions_count / r.views_count, 1) : 0;
  const decay = 1 / Math.pow(1 + ageH / 24, 1.2);
  const follow = opts.following.has(r.author_id) ? 1.5 : 0;
  const pref = r.category ? Math.min((opts.prefs.get(r.category) ?? 0) * 0.3, 1.2) : 0;
  return (engagement + completion * 1.5) * decay + follow + pref * decay;
}
