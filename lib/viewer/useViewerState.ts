'use client';

import { useCallback, useEffect, useState } from 'react';
import { loadAnalysis, type ViewerState } from './load';

/**
 * Loads the analysis for a repo and returns the state plus a `reload` (the retry button; after a finished
 * job, pass its id so this and later loads are a new URL for the CDN).
 * A change of owner or repo, or a reload, starts a fresh load; a stale response is ignored. The
 * state is "loading" whenever the stored result belongs to an earlier request.
 */
export function useViewerState(
  owner: string,
  repo: string,
): [ViewerState, (version?: string) => void] {
  const [attempt, setAttempt] = useState(0);
  const repoKey = `${owner}/${repo}`.toLowerCase();
  // The id of the last finished job for this repo: every load after it asks for `?v=<id>`.
  const [version, setVersion] = useState<{ repo: string; id: string } | null>(null);
  const id = version?.repo === repoKey ? version.id : undefined;
  const key = `${attempt}:${owner}/${repo}`;
  const [result, setResult] = useState<{ key: string; state: ViewerState } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    loadAnalysis(owner, repo, undefined, controller.signal, id).then((state) => {
      if (!controller.signal.aborted) setResult({ key, state });
    });
    return () => controller.abort();
  }, [owner, repo, key, id]);

  const reload = useCallback(
    (finishedJob?: string) => {
      // A click handler passes an event here; only a string is a job id.
      if (typeof finishedJob === 'string' && finishedJob)
        setVersion({ repo: repoKey, id: finishedJob });
      setAttempt((n) => n + 1);
    },
    [repoKey],
  );
  const state: ViewerState = result && result.key === key ? result.state : { kind: 'loading' };
  return [state, reload];
}
