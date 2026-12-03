/** What `liveIsNewer` reads of a curated snapshot. An `Analysis` has all of it. */
export interface SnapshotStamp {
  repo: { headSha: string };
  window: { to: number };
  builtAt?: string;
}

/** What `liveIsNewer` reads of a stored live row. */
export interface LiveRow {
  analysis: { repo: { headSha: string }; window: { to: number } };
  analysedAt: Date;
}

/**
 * When a curated snapshot counts as analysed, in ms: its `builtAt`, or for a snapshot written before
 * `builtAt` existed (or with an unparseable one) its `window.to`, a lower bound on the build time.
 * The home card's date and `liveIsNewer` both use it, so the card and the viewer agree.
 */
export function snapshotAnalysedMs(snapshot: Pick<SnapshotStamp, 'window' | 'builtAt'>): number {
  const builtMs = snapshot.builtAt ? Date.parse(snapshot.builtAt) : Number.NaN;
  return Number.isFinite(builtMs) ? builtMs : snapshot.window.to * 1000;
}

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
export function liveIsNewer(snapshot: SnapshotStamp, row: LiveRow): boolean {
  const at = row.analysedAt.getTime();
  const after = snapshotAnalysedMs(snapshot);
  return (
    Number.isFinite(at) &&
    row.analysis.repo.headSha !== snapshot.repo.headSha &&
    row.analysis.window.to >= snapshot.window.to &&
    at > after
  );
}
