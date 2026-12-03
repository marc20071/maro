import { body, fail, isUuid, json, requireUser, str } from '@/lib/m/api';
export const runtime = 'nodejs';
// Generic report endpoint for users, comments and groups. (Content/tracks/stories have dedicated routes.)
export async function POST(req: Request) {
  const r = await requireUser(); if ('res' in r) return r.res; const b = await body<any>(req);
  if (!['user', 'comment', 'dm_message', 'dm_group', 'campaign'].includes(b.targetType) || !isUuid(b.targetId)) return fail('Invalid report.');
  const { error } = await r.ctx.sb.from('reports').insert({ reporter_id: r.ctx.user.id, target_type: b.targetType, target_id: b.targetId, reason: str(b.reason, 80) || 'other', details: str(b.details, 2000) || null });
  if (error && error.code !== '23505') return fail('Could not submit report.', 400); return json({ ok: true });
}
