// Payment provider abstraction. Nothing is ever reported as paid without provider confirmation.
// Supported structure: Flutterwave (cards + MTN/Airtel Mobile Money in Rwanda) and a manual ledger mode.
export type Intent = { status: 'pending' | 'requires_action' | 'unconfigured' | 'failed'; providerRef?: string; redirectUrl?: string; error?: string };

export const paymentProviders = () => ({
  flutterwave: !!process.env.FLUTTERWAVE_SECRET_KEY,
  stripe: !!process.env.STRIPE_SECRET_KEY,
});
export const anyPaymentConfigured = () => Object.values(paymentProviders()).some(Boolean);

export async function createDepositIntent(o: { provider: 'flutterwave' | 'stripe'; amountCents: number; currency: string; email: string; reference: string; redirectUrl: string }): Promise<Intent> {
  if (o.provider === 'flutterwave') {
    if (!process.env.FLUTTERWAVE_SECRET_KEY) return { status: 'unconfigured', error: 'FLUTTERWAVE_SECRET_KEY is not set.' };
    try {
      const res = await fetch('https://api.flutterwave.com/v3/payments', {
        method: 'POST', headers: { Authorization: `Bearer ${process.env.FLUTTERWAVE_SECRET_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ tx_ref: o.reference, amount: o.amountCents / 100, currency: o.currency, redirect_url: o.redirectUrl, payment_options: 'card,mobilemoneyrwanda,mobilemoneyghana,banktransfer', customer: { email: o.email }, customizations: { title: 'MARO Ads deposit' } }),
        signal: AbortSignal.timeout(20_000),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.status !== 'success') return { status: 'failed', error: j.message || `Flutterwave error ${res.status}` };
      return { status: 'requires_action', providerRef: o.reference, redirectUrl: j.data?.link };
    } catch (e) { return { status: 'failed', error: String(e) }; }
  }
  if (!process.env.STRIPE_SECRET_KEY) return { status: 'unconfigured', error: 'STRIPE_SECRET_KEY is not set.' };
  return { status: 'unconfigured', error: 'Stripe Checkout session creation is not implemented yet. Use Flutterwave or extend lib/m/providers/payments.ts.' };
}

/** Server-to-server verification. Only a verified successful transaction may credit a balance. */
export async function verifyFlutterwave(txRef: string, expectedCents: number, currency: string): Promise<boolean> {
  if (!process.env.FLUTTERWAVE_SECRET_KEY) return false;
  const res = await fetch(`https://api.flutterwave.com/v3/transactions/verify_by_reference?tx_ref=${encodeURIComponent(txRef)}`, { headers: { Authorization: `Bearer ${process.env.FLUTTERWAVE_SECRET_KEY}` }, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) return false;
  const j = await res.json();
  return j.status === 'success' && j.data?.status === 'successful' && j.data?.currency === currency && Math.round(Number(j.data?.amount) * 100) >= expectedCents;
}
