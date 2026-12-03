import { admin, body, fail, isUuid, json, requireUser, str } from '@/lib/m/api';
export const runtime = 'nodejs';

// Conversation list with last message, unread count, counterpart profile.
export async function GET(req: Request) {
  const r = await requireUser(); if ('res' in r) return r.res; const { sb, user } = r.ctx;
  const q = str(new URL(req.url).searchParams.get('q'), 60).toLowerCase();
  const { data: mem } = await sb.from('dm_members').select('conversation_id, muted, pinned, last_read_at, deleted_before').eq('user_id', user.id);
  const M = new Map<string, any>((mem ?? []).map((m: any) => [m.conversation_id, m] as [string, any])); const ids = [...M.keys()]; if (!ids.length) return json({ items: [] });
  const [{ data: convs }, { data: allMem }] = await Promise.all([sb.from('dm_conversations').select('*').in('id', ids).order('last_message_at', { ascending: false }), sb.from('dm_members').select('conversation_id, user_id, role').in('conversation_id', ids)]);
  const uids = [...new Set((allMem ?? []).map((m: any) => m.user_id))];
  const { data: ps } = await sb.from('public_profiles').select('id, username, display_name, avatar_url, last_seen_at').in('id', uids);
  const P = new Map<string, any>((ps ?? []).map((p: any) => [p.id, p] as [string, any]));
  const items = await Promise.all((convs ?? []).map(async (c: any) => {
    const m = M.get(c.id)!; const cutoff = m.deleted_before ?? '1970-01-01';
    const [{ data: last }, { count }] = await Promise.all([
      sb.from('dm_messages').select('id, kind, body, sender_id, created_at, deleted_at').eq('conversation_id', c.id).gt('created_at', cutoff).order('created_at', { ascending: false }).limit(1),
      sb.from('dm_messages').select('*', { count: 'exact', head: true }).eq('conversation_id', c.id).neq('sender_id', user.id).gt('created_at', m.last_read_at > cutoff ? m.last_read_at : cutoff),
    ]);
    const members = (allMem ?? []).filter((x: any) => x.conversation_id === c.id);
    const other = c.is_group ? null : P.get(members.find((x: any) => x.user_id !== user.id)?.user_id);
    return { id: c.id, is_group: c.is_group, name: c.is_group ? c.name : other?.display_name ?? 'Unknown', avatar_url: c.is_group ? c.avatar_url : other?.avatar_url ?? null, username: other?.username ?? null, other_id: other?.id ?? null, last_seen_at: other?.last_seen_at ?? null,
      last: last?.[0] ?? null, unread: count ?? 0, muted: m.muted, pinned: m.pinned, member_count: members.length, hidden: !last?.length && !!m.deleted_before };
  }));
  let out = items.filter((i) => !i.hidden);
  if (q) out = out.filter((i) => (i.name ?? '').toLowerCase().includes(q) || (i.username ?? '').toLowerCase().includes(q));
  out.sort((a, b) => Number(b.pinned) - Number(a.pinned));
  return json({ items: out });
}

// POST {userId} start direct chat; {phone,dial} or {username} discovery; {group:{name, memberIds[]}} create group
export async function POST(req: Request) {
  const r = await requireUser(); if ('res' in r) return r.res; const { sb, user } = r.ctx; const b = await body<any>(req); const a = admin();
  if (b.group) {
    const name = str(b.group.name, 80); const ids: string[] = (Array.isArray(b.group.memberIds) ? b.group.memberIds : []).filter(isUuid).filter((i: string) => i !== user.id).slice(0, 255);
    if (!name) return fail('Group name is required.'); if (!ids.length) return fail('Add at least one member.');
    const { data: ok } = await sb.from('public_profiles').select('id').in('id', ids); const valid = (ok ?? []).map((x: any) => x.id);
    const { data: blocks } = await a.from('user_relations').select('user_id, target_id').eq('kind', 'block').or(`user_id.eq.${user.id},target_id.eq.${user.id}`);
    const blocked = new Set((blocks ?? []).flatMap((x: any) => [x.user_id, x.target_id])); const members = valid.filter((i: string) => !blocked.has(i));
    const { data: c, error } = await a.from('dm_conversations').insert({ is_group: true, name, description: str(b.group.description, 300) || null, avatar_url: str(b.group.avatar_url, 600) || null, created_by: user.id }).select('id').single();
    if (error || !c) return fail('Could not create group.', 500);
    await a.from('dm_members').insert([{ conversation_id: c.id, user_id: user.id, role: 'admin' }, ...members.map((id: string) => ({ conversation_id: c.id, user_id: id, role: 'member' }))]);
    await a.from('dm_messages').insert({ conversation_id: c.id, sender_id: user.id, kind: 'system', body: `${name} was created` });
    const { notify } = await import('@/lib/m/api'); members.forEach((id: string) => notify({ user: id, actor: user.id, type: 'group_invite', entityType: 'dm', entityId: c.id, message: name }));
    return json({ id: c.id }, 201);
  }
  let target: string | null = isUuid(b.userId) ? b.userId : null;
  if (!target && b.username) { const { data: p } = await sb.from('public_profiles').select('id').ilike('username', str(b.username, 30).replace(/^@/, '')).maybeSingle(); target = p?.id ?? null; }
  if (!target && b.phone) {
    const { normalizePhone } = await import('@/lib/m/phone'); const n = normalizePhone(String(b.phone), String(b.dial ?? '')); if (!n) return fail('Enter a valid international phone number.');
    const { data: ph } = await a.from('user_phones').select('user_id').eq('e164', n.e164).maybeSingle();
    if (ph) { const { data: pr } = await a.from('profiles').select('phone_discoverable, is_suspended').eq('id', ph.user_id).maybeSingle(); if (pr?.phone_discoverable && !pr.is_suspended) target = ph.user_id; }
  }
  if (!target) return fail('No MARO account was found that can be contacted this way.', 404); // same message whether absent or private (no number enumeration)
  if (target === user.id) return fail("That's you.");
  const { data: cid, error } = await a.rpc('dm_start_direct', { p_me: user.id, p_other: target });
  if (error) return fail(error.message.includes('blocked') ? 'You cannot message this person.' : 'Could not start the conversation.', 403);
  return json({ id: cid });
}
