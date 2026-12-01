import type { Analysis } from '@/lib/analysis/types';

/**
 * Whether a stored live row replaces a curated snapshot. Three conditions, all required:
 * - the row analysed a different head than the snapshot (the same head is the same content, so the
 *   snapshot stays and a rebuilt snapshot is never shadowed by a row at its own head), and
 * - the row was analysed after the snapshot's `window.to` (the unix-second time of the repo's latest
 *   human commit in the window, not a build time), and
 * - the row's own `window.to` is not earlier than the snapshot's. `window.to` ignores merge and bot
 *   commits, so the head can land long after it and `analysedAt > window.to` alone cannot prove the row
 *   came after the snapshot's head. An older head's human commits are a subset of a newer head's, so a
 *   row at an older head has an earlier or equal `window.to`: this stops a stale row analysed just
 *   before a gallery rebuild from shadowing the rebuilt snapshot. `>=` keeps a row that only adds
 *   merge or bot commits.
 */
export function liveIsNewer(
  snapshot: Analysis,
  row: { analysis: Pick<Analysis, 'repo' | 'window'>; analysedAt: Date },
): boolean {
  const at = row.analysedAt.getTime();
  return (
    Number.isFinite(at) &&
    row.analysis.repo.headSha !== snapshot.repo.headSha &&
    row.analysis.window.to >= snapshot.window.to &&
    at > snapshot.window.to * 1000
  );
}
