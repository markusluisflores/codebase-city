import type { Analysis } from '@/lib/analysis/types';

/**
 * Whether a stored live row replaces a curated snapshot. The snapshot's `window.to` (unix seconds) is
 * when it was built; a live row analysed after that is newer. An older or equal row loses, so a rebuilt
 * snapshot always beats a stale row and a live result never replaces a snapshot it does not postdate.
 */
export function liveIsNewer(snapshot: Analysis, row: { analysedAt: Date }): boolean {
  const at = row.analysedAt.getTime();
  return Number.isFinite(at) && at > snapshot.window.to * 1000;
}
