import { SCHEMA_VERSION } from '@/lib/analysis/schema';
import type { Analysis } from '@/lib/analysis/types';
import { getCached } from '@/lib/db/cache';
import { liveIsNewer } from '@/lib/curated';
import { readGallery } from '@/lib/gallery';
import { isGitHubOwner } from '@/lib/repo/url';
import { validateOwnerName } from '@/lib/repo/validate';
import { apiError, streamEnvelope } from './response';

export interface ViewerDeps {
  gallery?: (owner: string, name: string) => Promise<Analysis | null>;
}

/**
 * Cached for the CDN so the public path cannot be used to hammer the database: a stored analysis can be
 * 8 MB of jsonb that is parsed on every uncached read. A re-analysis shows up within the s-maxage.
 */
export const VIEWER_CACHE = 'public, max-age=0, s-maxage=300';
// A miss is never cached: a visitor who analyses a small repo must see it as soon as the job is done.
const MISS_CACHE = 'no-store';
/** A curated repo's live-row read may not delay the showcase: past this the snapshot is served. */
export const CURATED_READ_TIMEOUT_MS = 1500;

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), ms);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

/**
 * GET /api/analysis/:owner/:name. Public. Reads the static gallery and the Postgres row (a curated repo's live row
 * wins only when newer), and nothing else: it never calls GitHub or the Sandbox. The body is streamed (Vercel's non-streamed response cap is 4.5 MB).
 */
export async function handleViewer(
  owner: string,
  name: string,
  deps: ViewerDeps = {},
  requestUrl?: string,
): Promise<Response> {
  if (!isGitHubOwner(owner) || !validateOwnerName(name)) return apiError('invalid_repo');
  // The CDN keys on the full URL, so a query string or a case variant would each cost one database
  // read of a possibly 8 MB row. Anything but the canonical URL is redirected before any read.
  if (requestUrl !== undefined) {
    const canonical = `/api/analysis/${owner.toLowerCase()}/${name.toLowerCase()}`;
    let url: URL | null = null;
    try {
      url = new URL(requestUrl);
    } catch {
      url = null;
    }
    if (url && (url.pathname !== canonical || requestUrl.includes('?'))) {
      return new Response(null, {
        status: 308,
        headers: { location: canonical, 'cache-control': 'public, max-age=0, s-maxage=86400' },
      });
    }
  }
  const gallery = await (deps.gallery ?? readGallery)(owner, name);
  if (gallery) {
    // A curated repo: a live row newer than the snapshot wins. The snapshot is the fallback for any
    // database error or row that fails validation (getCached returns null for one): the showcase never breaks.
    let newer: Awaited<ReturnType<typeof getCached>> = null;
    try {
      const row = await withTimeout(
        getCached(owner, name, SCHEMA_VERSION),
        CURATED_READ_TIMEOUT_MS,
      );
      if (row && liveIsNewer(gallery, row)) newer = row;
    } catch {
      newer = null;
    }
    if (newer) {
      return streamEnvelope(
        { source: 'live', analysedAt: newer.analysedAt.toISOString() },
        newer.analysis,
        { 'cache-control': VIEWER_CACHE },
      );
    }
    return streamEnvelope({ source: 'gallery', analysedAt: null }, gallery, {
      'cache-control': VIEWER_CACHE,
    });
  }
  let row;
  try {
    row = await getCached(owner, name, SCHEMA_VERSION);
  } catch {
    return apiError('db_unavailable');
  }
  if (!row) {
    const res = apiError('analysis_not_found');
    res.headers.set('cache-control', MISS_CACHE);
    return res;
  }
  return streamEnvelope(
    { source: 'live', analysedAt: row.analysedAt.toISOString() },
    row.analysis,
    {
      'cache-control': VIEWER_CACHE,
    },
  );
}
