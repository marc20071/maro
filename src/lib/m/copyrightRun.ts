import { admin } from './api';
import { activeCopyrightProvider } from './providers/copyright';

/** Records a scan and updates the target's copyright_status. Honest: no provider => `not_configured`. */
export async function runCopyrightScan(target: { type: 'content' | 'track'; id: string; mediaUrl: string | null; kind: 'audio' | 'video'; title?: string }) {
  const a = admin();
  const table = target.type === 'content' ? 'content' : 'music_tracks';
  const provider = activeCopyrightProvider();
  if (!provider || !target.mediaUrl) {
    await a.from('copyright_scans').insert({ target_type: target.type, target_id: target.id, provider: provider?.id ?? 'none', status: 'not_configured', completed_at: new Date().toISOString() });
    await a.from(table).update({ copyright_status: 'not_configured' }).eq('id', target.id);
    return 'not_configured';
  }
  const { data: scan } = await a.from('copyright_scans').insert({ target_type: target.type, target_id: target.id, provider: provider.id, status: 'scanning' }).select('id').single();
  await a.from(table).update({ copyright_status: 'scanning' }).eq('id', target.id);
  const r = await provider.scan({ mediaUrl: target.mediaUrl, kind: target.kind, title: target.title });
  const map: Record<string, string> = { no_match: 'no_match', potential_match: 'potential_match', failed: 'pending', not_configured: 'not_configured' };
  await a.from('copyright_scans').update({ status: r.status, match_title: r.matchTitle ?? null, match_owner: r.matchOwner ?? null, confidence: r.confidence ?? null, raw: r.raw ?? null, completed_at: new Date().toISOString() }).eq('id', scan!.id);
  await a.from(table).update({ copyright_status: map[r.status] }).eq('id', target.id);
  return r.status;
}
