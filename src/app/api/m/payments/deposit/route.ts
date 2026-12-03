import { randomUUID } from 'crypto';
import { admin, body, fail, json, requireUser } from '@/lib/m/api';
import { createDepositIntent, paymentProviders } from '@/lib/m/providers/payments';
export const runtime = 'nodejs';
export async function POST(req: Request) {
  const r = await requireUser(); if ('res' in r) return r.res; const { user } = r.ctx; const b = await body<any>(req);
  const cents = Math.round(Number(b.amount) * 100); if (!(cents >= 500) || cents > 5_000_000) return fail('Deposit must be between 5.00 and 50,000.00.');
  const { data: adv } = await r.ctx.sb.from('advertisers').select('currency').eq('user_id', user.id).maybeSingle(); if (!adv) return fail('Create an advertiser account first.', 403);
  const provider = b.provider === 'stripe' ? 'stripe' : 'flutterwave'; const a = admin(); const ref = `maro_${randomUUID()}`;
  const { data: pi } = await a.from('payment_intents').insert({ user_id: user.id, purpose: 'advertiser_deposit', provider, amount_cents: cents, currency: adv.currency, status: 'pending', provider_ref: ref }).select('id').single();
  const intent = await createDepositIntent({ provider, amountCents: cents, currency: adv.currency, email: user.email ?? '', reference: ref, redirectUrl: `${process.env.NEXT_PUBLIC_APP_URL || ''}/advertise?deposit=${ref}` });
  await a.from('payment_intents').update({ status: intent.status === 'pending' ? 'pending' : intent.status, redirect_url: intent.redirectUrl ?? null, error: intent.error ?? null, updated_at: new Date().toISOString() }).eq('id', pi!.id);
  await a.from('ad_transactions').insert({ advertiser_id: user.id, kind: 'deposit', amount_cents: cents, currency: adv.currency, provider, provider_ref: ref, status: intent.status === 'unconfigured' ? 'unconfigured' : intent.status === 'failed' ? 'failed' : 'pending', note: intent.error ?? null });
  if (intent.status === 'unconfigured') return json({ status: 'unconfigured', message: intent.error, configured: paymentProviders() }, 200);
  if (intent.status === 'failed') return fail(intent.error || 'Payment provider error.', 502);
  return json({ status: intent.status, redirectUrl: intent.redirectUrl, reference: ref });
}
// GET ?ref= verifies with the provider (server-to-server) and credits the ledger exactly once.
export async function GET(req: Request) {
  const r = await requireUser(); if ('res' in r) return r.res; const ref = new URL(req.url).searchParams.get('ref') || '';
  const a = admin(); const { data: pi } = await a.from('payment_intents').select('*').eq('provider_ref', ref).eq('user_id', r.ctx.user.id).maybeSingle(); if (!pi) return fail('Unknown payment.', 404);
  if (pi.status === 'succeeded') return json({ status: 'succeeded' });
  if (pi.provider !== 'flutterwave') return json({ status: pi.status });
  const { verifyFlutterwave } = await import('@/lib/m/providers/payments'); const ok = await verifyFlutterwave(ref, pi.amount_cents, pi.currency);
  if (!ok) return json({ status: pi.status });
  const { data: upd } = await a.from('payment_intents').update({ status: 'succeeded', updated_at: new Date().toISOString() }).eq('id', pi.id).neq('status', 'succeeded').select('id').maybeSingle();
  if (upd) { const { data: adv } = await a.from('advertisers').select('balance_cents').eq('user_id', pi.user_id).single(); await a.from('advertisers').update({ balance_cents: Number(adv!.balance_cents) + Number(pi.amount_cents) }).eq('user_id', pi.user_id); await a.from('ad_transactions').update({ status: 'succeeded' }).eq('provider_ref', ref).eq('kind', 'deposit'); }
  return json({ status: 'succeeded' });
}
