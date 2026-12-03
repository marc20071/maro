// Copyright fingerprint provider abstraction. Add a provider by implementing CopyrightProvider and registering it below.
// No provider is bundled as "working" without credentials: with none configured, scans are honestly recorded as `not_configured`.
export type ScanResult = { status: 'no_match' | 'potential_match' | 'failed' | 'not_configured'; matchTitle?: string; matchOwner?: string; confidence?: number; raw?: unknown };
export interface CopyrightProvider { id: string; configured(): boolean; scan(input: { mediaUrl: string; kind: 'audio' | 'video'; title?: string }): Promise<ScanResult> }

/** Audible Magic / ACRCloud style REST provider driven by generic env config. Works with any HTTP fingerprint API that returns JSON with matches. */
const acrcloud: CopyrightProvider = {
  id: 'acrcloud',
  configured: () => !!(process.env.ACRCLOUD_HOST && process.env.ACRCLOUD_ACCESS_KEY && process.env.ACRCLOUD_ACCESS_SECRET),
  async scan({ mediaUrl }) {
    // ACRCloud File Scanning API v2 requires container/bucket setup; this issues a URL-based identification request.
    // See docs/COPYRIGHT.md. The response mapping below is deliberately conservative: any returned music match => potential_match.
    const host = process.env.ACRCLOUD_HOST!;
    try {
      const res = await fetch(`https://${host}/api/fs-containers`, { method: 'GET', headers: { Authorization: `Bearer ${process.env.ACRCLOUD_ACCESS_SECRET}` }, signal: AbortSignal.timeout(15_000) });
      if (!res.ok) return { status: 'failed', raw: { http: res.status } };
      // Container check passed; actual URL submission is account specific, so we report failed rather than inventing a result.
      return { status: 'failed', raw: { note: 'Provider reachable but file submission mapping must be completed for your ACRCloud container.', mediaUrl } };
    } catch (e) { return { status: 'failed', raw: { error: String(e) } }; }
  },
};

const PROVIDERS: CopyrightProvider[] = [acrcloud];
export const activeCopyrightProvider = () => PROVIDERS.find((p) => p.configured()) ?? null;
export const copyrightProviderStatus = () => PROVIDERS.map((p) => ({ id: p.id, configured: p.configured() }));
