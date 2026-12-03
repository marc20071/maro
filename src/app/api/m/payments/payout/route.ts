import { admin, body, fail, json, requireUser, str } from '@/lib/m/api';
import { anyPaymentConfigured } from '@/lib/m/providers/payments';
export const runtime = 'nodejs';
// Creators REQUEST payouts. They are never auto-marked paid: an admin (finance) processes them and records the provider reference.
export async function POST(req: Request) {
  const r = await requireUser(); if ('res' in r) return r.res; const b = await body<any>(req); const a = admin();
  const { data: m } = await a.from('creator_monetization').select('status').eq('user_id', r.ctx.user.id).maybeSingle(); if (m?.status !== 'approved') return fail('Monetization is not approved on your account.', 403);
  const cents = Math.round(Number(b.amount) * 100); if (!(cents >= 1000)) return fail('Minimum payout is 10.00.');
  const [{ data: earn }, { data: pay }] = await Promise.all([a.from('creator_earnings').select('amount_cents').eq('user_id', r.ctx.user.id).eq('status', 'approved'), a.from('creator_payouts').select('amount_cents').eq('user_id', r.ctx.user.id).in('status', ['requested', 'processing', 'paid'])]);
  const bal = (earn ?? []).reduce((s: number, x: any) => s + Number(x.amount_cents), 0) - (pay ?? []).reduce((s: number, x: any) => s + Number(x.amount_cents), 0);
  if (cents > bal) return fail('Amount exceeds your approved balance.');
  const method = ['mtn_momo', 'airtel_money', 'bank', 'stripe', 'manual'].includes(b.method) ? b.method : 'manual'; const dest = str(b.destination, 120); if (!dest) return fail('Enter the payout destination (phone number or account).');
  const { error } = await a.from('creator_payouts').insert({ user_id: r.ctx.user.id, amount_cents: cents, method, destination: dest, status: anyPaymentConfigured() ? 'requested' : 'unconfigured' });
  return error ? fail('Could not request payout.', 500) : json({ ok: true, status: anyPaymentConfigured() ? 'requested' : 'unconfigured' }, 201);
}
