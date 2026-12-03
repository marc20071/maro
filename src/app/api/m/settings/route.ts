import { getSetting, json } from '@/lib/m/api';
import { mediaConfig } from '@/lib/m/providers/media';
import { copyrightProviderStatus } from '@/lib/m/providers/copyright';
import { paymentProviders } from '@/lib/m/providers/payments';
export const runtime = 'nodejs';
// Public, non-secret platform configuration used by the UI (categories, limits, integration availability).
export async function GET() {
  const [categories, limits] = await Promise.all([getSetting<string[]>('categories', []), getSetting<any>('limits', {})]);
  return json({ categories, limits, integrations: { videoProvider: mediaConfig().cloudflareConfigured ? 'cloudflare_stream' : 'supabase_storage', copyright: copyrightProviderStatus().some((p) => p.configured), payments: Object.values(paymentProviders()).some(Boolean), push: !!process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY, ads: process.env.NEXT_PUBLIC_ADS_ENABLED === 'true' } });
}
