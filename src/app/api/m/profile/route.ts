import { admin, body, fail, json, requireUser, str } from '@/lib/m/api';
import { normalizePhone } from '@/lib/m/phone';
export const runtime = 'nodejs';

export async function GET() { // own full profile incl. private fields
  const r = await requireUser(); if ('res' in r) return r.res; const { sb, user } = r.ctx;
  const [{ data: p }, { data: ph }] = await Promise.all([sb.from('profiles').select('id, email, display_name, username, avatar_url, cover_url, bio, country, website, links, is_private, show_likes, phone_discoverable, last_seen_visible, is_creator, followers_count, following_count, is_admin').eq('id', user.id).maybeSingle(), sb.from('user_phones').select('e164, country_code').eq('user_id', user.id).maybeSingle()]);
  return json({ profile: p, phone: ph ?? null });
}

export async function PATCH(req: Request) {
  const r = await requireUser(); if ('res' in r) return r.res; const { sb, user } = r.ctx;
  const b = await body<any>(req); const patch: Record<string, unknown> = {};
  if ('display_name' in b) { const v = str(b.display_name, 60); if (!v) return fail('Display name cannot be empty.'); patch.display_name = v; }
  if ('username' in b) { const v = str(b.username, 30); if (!/^[a-zA-Z0-9_.]{3,30}$/.test(v)) return fail('Username: 3–30 letters, numbers, dots or underscores.'); patch.username = v; }
  for (const k of ['avatar_url', 'cover_url']) if (k in b) patch[k] = str(b[k], 600) || null;
  if ('bio' in b) patch.bio = str(b.bio, 300) || null;
  if ('country' in b) patch.country = str(b.country, 2).toUpperCase() || null;
  if ('website' in b) { const w = str(b.website, 200); if (w) { try { const u = new URL(w); if (!/^https?:$/.test(u.protocol)) throw 0; } catch { return fail('Website must be a valid http(s) link.'); } } patch.website = w || null; }
  if (Array.isArray(b.links)) patch.links = b.links.slice(0, 6).map((l: any) => ({ label: str(l?.label, 30), url: str(l?.url, 200) })).filter((l: any) => /^https?:\/\//.test(l.url));
  for (const k of ['is_private', 'show_likes', 'phone_discoverable', 'last_seen_visible']) if (k in b) patch[k] = !!b[k];
  if (Object.keys(patch).length) {
    const { error } = await sb.from('profiles').update(patch).eq('id', user.id);
    if (error) return fail(error.code === '23505' ? 'That username is taken.' : 'Could not save profile.', error.code === '23505' ? 409 : 400);
  }
  if ('phone' in b) {
    if (!b.phone) await sb.from('user_phones').delete().eq('user_id', user.id);
    else {
      const n = normalizePhone(String(b.phone), String(b.dial ?? ''));
      if (!n) return fail('Enter a valid international phone number.');
      const { error } = await admin().from('user_phones').upsert({ user_id: user.id, e164: n.e164, country_code: n.iso }, { onConflict: 'user_id' });
      if (error) return fail(error.code === '23505' ? 'That phone number is already used by another account.' : 'Could not save phone.', error.code === '23505' ? 409 : 400);
    }
  }
  return json({ ok: true });
}
