import { body, fail, isUuid, json, requireUser, str } from '@/lib/m/api';
export const runtime = 'nodejs';
type P = { params: Promise<{ id: string }> };
const COLOR = /^(#[0-9a-fA-F]{3,8}|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%deg]+\))$/;

// Per-user chat appearance AND per-user conversation state (mute, pin, delete-for-me).
export async function GET(_: Request, { params }: P) {
  const { id } = await params; const r = await requireUser(); if ('res' in r) return r.res; const { sb, user } = r.ctx;
  const [{ data: s }, { data: m }, { data: themes }] = await Promise.all([sb.from('chat_settings').select('*').eq('user_id', user.id).eq('conversation_id', id).maybeSingle(), sb.from('dm_members').select('muted, pinned').eq('conversation_id', id).eq('user_id', user.id).maybeSingle(), sb.from('chat_themes').select('*').order('sort_order')]);
  return json({ settings: s ?? null, member: m ?? null, themes: themes ?? [] });
}
export async function PUT(req: Request, { params }: P) {
  const { id } = await params; if (!isUuid(id)) return fail('Not found.', 404); const r = await requireUser(); if ('res' in r) return r.res; const { sb, user } = r.ctx; const b = await body<any>(req);
  if (b.reset) { await sb.from('chat_settings').delete().eq('user_id', user.id).eq('conversation_id', id); return json({ ok: true }); }
  const bt = ['default', 'solid', 'gradient', 'custom_color', 'image'].includes(b.background_type) ? b.background_type : 'default'; let bv: string | null = str(b.background_value, 400) || null;
  if (bt === 'solid' || bt === 'custom_color') { if (!bv || !COLOR.test(bv)) return fail('Invalid color.'); }
  if (bt === 'gradient') { // must be a curated preset id
    const { data: t } = await sb.from('chat_themes').select('id').eq('id', bv ?? '').maybeSingle(); if (!t) return fail('Unknown gradient preset.'); }
  if (bt === 'image') { if (!bv || !bv.startsWith(user.id + '/') || bv.includes('..')) return fail('Upload a background image first.'); }
  for (const k of ['bubble_own', 'bubble_other', 'accent']) if (b[k] && !COLOR.test(String(b[k]))) return fail('Invalid color.');
  const num = (v: unknown, lo: number, hi: number, d: number) => { const n = Number(v); return Number.isFinite(n) ? Math.min(Math.max(n, lo), hi) : d; };
  const row = { user_id: user.id, conversation_id: id, theme_mode: ['default', 'light', 'dark'].includes(b.theme_mode) ? b.theme_mode : 'default', background_type: bt, background_value: bt === 'default' ? null : bv,
    background_opacity: num(b.background_opacity, 0.2, 1, 1), background_blur: Math.round(num(b.background_blur, 0, 20, 0)), background_pos_x: num(b.background_pos_x, 0, 100, 50), background_pos_y: num(b.background_pos_y, 0, 100, 50), background_zoom: num(b.background_zoom, 1, 3, 1),
    bubble_own: b.bubble_own || null, bubble_other: b.bubble_other || null, accent: b.accent || null, updated_at: new Date().toISOString() };
  const { error } = await sb.from('chat_settings').upsert(row); return error ? fail('Could not save chat settings.', 400) : json({ ok: true });
}
// PATCH {muted?, pinned?, deleteConversation?:true}
export async function PATCH(req: Request, { params }: P) {
  const { id } = await params; const r = await requireUser(); if ('res' in r) return r.res; const b = await body<any>(req); const patch: any = {};
  if (typeof b.muted === 'boolean') patch.muted = b.muted; if (typeof b.pinned === 'boolean') patch.pinned = b.pinned; if (b.deleteConversation) patch.deleted_before = new Date().toISOString();
  if (!Object.keys(patch).length) return fail('Nothing to update.'); const { error } = await r.ctx.sb.from('dm_members').update(patch).eq('conversation_id', id).eq('user_id', r.ctx.user.id); return error ? fail('Failed.', 400) : json({ ok: true });
}
