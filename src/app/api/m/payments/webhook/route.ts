import { admin, fail, json } from '@/lib/m/api';
import { verifyFlutterwave } from '@/lib/m/providers/payments';
export const runtime = 'nodejs';
// Flutterwave webhook. Authenticated by the secret hash header; the payment is then re-verified server-to-server before crediting.
export async function POST(req: Request) {
  const hash = process.env.FLUTTERWAVE_WEBHOOK_HASH; if (!hash || req.headers.get('verif-hash') !== hash) return fail('Unauthorized.', 401);
  const ev = await req.json().catch(() => null); const ref = ev?.data?.tx_ref ?? ev?.txRef; if (typeof ref !== 'string') return json({ ok: true });
  const a = admin(); const { data: pi } = await a.from('payment_intents').select('*').eq('provider_ref', ref).maybeSingle(); if (!pi || pi.status === 'succeeded') return json({ ok: true });
  if (!(await verifyFlutterwave(ref, pi.amount_cents, pi.currency))) return json({ ok: true });
  const { data: upd } = await a.from('payment_intents').update({ status: 'succeeded', updated_at: new Date().toISOString() }).eq('id', pi.id).neq('status', 'succeeded').select('id').maybeSingle();
  if (upd) { const { data: adv } = await a.from('advertisers').select('balance_cents').eq('user_id', pi.user_id).single(); await a.from('advertisers').update({ balance_cents: Number(adv!.balance_cents) + Number(pi.amount_cents) }).eq('user_id', pi.user_id); await a.from('ad_transactions').update({ status: 'succeeded' }).eq('provider_ref', ref).eq('kind', 'deposit'); }
  return json({ ok: true });
}
