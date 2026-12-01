import type { Analysis } from '@/lib/analysis/types';

/**
 * Whether a stored live row replaces a curated snapshot. Two conditions, both required:
 * - the row analysed a different head than the snapshot (the same head is the same content, so the
 *   snapshot stays and a rebuilt snapshot is never shadowed by a row at its own head), and
 * - the row was analysed after the snapshot's `window.to`, which is the unix-second time of the repo's
 *   latest commit in the window, not a build time. A row analysed before that cannot postdate the
 *   snapshot's head, so a stale row never shadows a snapshot rebuilt at a later head.
 */
export function liveIsNewer(
  snapshot: Analysis,
  row: { analysis: Pick<Analysis, 'repo'>; analysedAt: Date },
): boolean {
  const at = row.analysedAt.getTime();
  return (
    Number.isFinite(at) &&
    row.analysis.repo.headSha !== snapshot.repo.headSha &&
    at > snapshot.window.to * 1000
  );
}
