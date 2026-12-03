import { admin, body, fail, isUuid, json, notify, rateLimit, requireUser, str } from '@/lib/m/api';
import { copyrightProviderStatus } from '@/lib/m/providers/copyright';
export const runtime = 'nodejs';
// GET: claims against my content + my strikes + provider status. POST {action:'claim'|'dispute'|'appeal'}
export async function GET() {
  const r = await requireUser(); if ('res' in r) return r.res; const { sb, user } = r.ctx;
  const [{ data: claims }, { data: strikes }, { data: disputes }] = await Promise.all([sb.from('copyright_claims').select('*').order('created_at', { ascending: false }).limit(100), sb.from('copyright_strikes').select('*').eq('user_id', user.id).order('created_at', { ascending: false }), sb.from('copyright_disputes').select('*').eq('user_id', user.id).order('created_at', { ascending: false })]);
  return json({ claims: claims ?? [], strikes: strikes ?? [], disputes: disputes ?? [], providers: copyrightProviderStatus() });
}
export async function POST(req: Request) {
  const r = await requireUser(); if ('res' in r) return r.res; const { sb, user } = r.ctx; if (!rateLimit(`cr:${user.id}`, 10, 3600_000)) return fail('Too many submissions.', 429); const b = await body<any>(req); const a = admin();
  if (b.action === 'claim') {
    if (!isUuid(b.targetId) || !['content', 'track'].includes(b.targetType)) return fail('Invalid target.'); if (b.goodFaith !== true) return fail('You must make the good-faith statement.');
    const desc = str(b.description, 4000), name = str(b.name, 120), email = str(b.email, 120), sig = str(b.signature, 120); if (desc.length < 10 || !name || !/^\S+@\S+\.\S+$/.test(email) || !sig) return fail('Complete all required fields.');
    const table = b.targetType === 'content' ? 'content' : 'music_tracks'; const { data: t } = await a.from(table).select(b.targetType === 'content' ? 'author_id, copyright_status' : 'owner_id, copyright_status').eq('id', b.targetId).maybeSingle(); if (!t) return fail('Content not found.', 404);
    const { data: c, error } = await a.from('copyright_claims').insert({ claimant_id: user.id, claimant_name: name, claimant_email: email, target_type: b.targetType, target_id: b.targetId, work_description: desc, evidence_url: str(b.evidenceUrl, 500) || null, good_faith_statement: true, signature: sig }).select('id').single();
    if (error) return fail('Could not submit claim.', 400); await a.from(table).update({ copyright_status: 'claim_submitted' }).eq('id', b.targetId);
    notify({ user: (t as any).author_id ?? (t as any).owner_id, type: 'copyright', entityType: 'claim', entityId: c!.id, message: 'A copyright claim was filed against your content.' }); return json({ id: c!.id }, 201);
  }
  if (b.action === 'dispute' || b.action === 'appeal') {
    if (!isUuid(b.claimId)) return fail('Invalid claim.'); const st = str(b.statement, 4000); if (st.length < 10) return fail('Explain your position (at least 10 characters).');
    const { data: claim } = await sb.from('copyright_claims').select('id, target_type, target_id, status').eq('id', b.claimId).maybeSingle(); if (!claim) return fail('Claim not found.', 404);
    if (b.action === 'appeal' && claim.status !== 'upheld') return fail('Only upheld claims can be appealed.');
    const { error } = await a.from('copyright_disputes').insert({ claim_id: claim.id, user_id: user.id, kind: b.action, statement: st }); if (error) return fail('Could not submit.', 400);
    await a.from(claim.target_type === 'content' ? 'content' : 'music_tracks').update({ copyright_status: 'disputed' }).eq('id', claim.target_id); return json({ ok: true }, 201);
  }
  return fail('Unknown action.');
}
