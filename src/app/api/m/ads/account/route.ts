import { admin, body, fail, getSetting, json, requireUser, str } from '@/lib/m/api';
import { anyPaymentConfigured, paymentProviders } from '@/lib/m/providers/payments';
export const runtime = 'nodejs';
export async function GET() {
  const r = await requireUser(); if ('res' in r) return r.res;
  const [{ data: adv }, { data: tx }, { data: intents }, rates] = await Promise.all([r.ctx.sb.from('advertisers').select('*').eq('user_id', r.ctx.user.id).maybeSingle(), r.ctx.sb.from('ad_transactions').select('*').eq('advertiser_id', r.ctx.user.id).order('created_at', { ascending: false }).limit(50), r.ctx.sb.from('payment_intents').select('*').eq('user_id', r.ctx.user.id).eq('purpose', 'advertiser_deposit').order('created_at', { ascending: false }).limit(20), getSetting<any>('ads', {})]);
  return json({ advertiser: adv, transactions: tx ?? [], intents: intents ?? [], rates, paymentsConfigured: anyPaymentConfigured(), providers: paymentProviders() });
}
export async function POST(req: Request) { // register as advertiser
  const r = await requireUser(); if ('res' in r) return r.res; const b = await body<any>(req);
  const name = str(b.business_name, 100); if (name.length < 2) return fail('Enter your business or advertiser name.');
  const { data: ex } = await r.ctx.sb.from('advertisers').select('user_id').eq('user_id', r.ctx.user.id).maybeSingle(); if (ex) return fail('You already have an advertiser account.');
  const { error } = await admin().from('advertisers').insert({ user_id: r.ctx.user.id, business_name: name, contact_email: str(b.contact_email, 120) || r.ctx.user.email, country: str(b.country, 2).toUpperCase() || null, status: 'approved' });
  return error ? fail('Could not create advertiser account.', 500) : json({ ok: true }, 201);
}
