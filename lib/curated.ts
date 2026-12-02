import type { Analysis } from '@/lib/analysis/types';

/**
 * Whether a stored live row replaces a curated snapshot. Three conditions, all required:
 * - the row analysed a different head than the snapshot (the same head is the same content, so the
 *   snapshot stays and a rebuilt snapshot is never shadowed by a row at its own head), and
 * - the row was analysed after the snapshot was built: after its `builtAt` (when the gallery build ran)
 *   or, for a snapshot written before `builtAt` existed, after its `window.to` (the unix-second time of
 *   the repo's latest human commit in the window, a lower bound on the build time, not the build time), and
 * - the row's own `window.to` is not earlier than the snapshot's. `window.to` ignores merge and bot
 *   commits, so an older head's human commits are a subset of a newer head's: a row at an older head has
 *   an earlier or equal `window.to`. This stops a stale row analysed just before a gallery rebuild from
 *   shadowing the rebuilt snapshot. `>=` keeps a row that only adds merge or bot commits after the build.
 *   Comparing `analysedAt` with `builtAt` rather than `window.to` is what rejects an older-head row when
 *   the rebuild itself added only merge or bot commits (a newer head with the same `window.to`).
 */
export function liveIsNewer(
  snapshot: Analysis,
  row: { analysis: Pick<Analysis, 'repo' | 'window'>; analysedAt: Date },
): boolean {
  const at = row.analysedAt.getTime();
  const builtMs = snapshot.builtAt ? Date.parse(snapshot.builtAt) : Number.NaN;
  // No builtAt (an older snapshot) or an unparseable one: fall back to the human-commit time.
  const after = Number.isFinite(builtMs) ? builtMs : snapshot.window.to * 1000;
  return (
    Number.isFinite(at) &&
    row.analysis.repo.headSha !== snapshot.repo.headSha &&
    row.analysis.window.to >= snapshot.window.to &&
    at > after
  );
}
