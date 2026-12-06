import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as viewerRoute from '@/app/api/analysis/[owner]/[name]/route';
import { CURATED_READ_TIMEOUT_MS, handleViewer, VIEWER_CACHE } from '@/lib/api/viewer';
import type { Analysis } from '@/lib/analysis/types';
import { putCached } from '@/lib/db/cache';
import { createOrReuseJob, setJobPhase } from '@/lib/db/jobs';
import { setDb } from '@/lib/db/client';
import { readGallery } from '@/lib/gallery';
import { pgAdapter, useTestDb } from '../helpers/pgliteDb';
import { sampleAnalysis } from '../helpers/sampleAnalysis';

let t: Awaited<ReturnType<typeof useTestDb>>;
beforeAll(async () => {
  t = await useTestDb();
});
beforeEach(async () => {
  await t.reset();
  setDb(pgAdapter(t.pg));
});
afterEach(() => vi.restoreAllMocks());

const NOW = new Date('2026-11-16T12:00:00Z');

/** An analysis well over Vercel's 4.5 MB non-streamed response cap, still valid for the schema. */
function bigAnalysis(): Analysis {
  const a = sampleAnalysis('Octo', 'Big');
  const base = a.files[0]!;
  a.files = Array.from({ length: 6000 }, (_, i) => ({
    ...base,
    path: `dir${i % 50}/${String(i).padStart(5, '0')}-${'x'.repeat(800)}.ts`,
  }));
  return a;
}

describe('GET /api/analysis/:owner/:name (public viewer lookup)', () => {
  it('exports only GET on the Node runtime', () => {
    expect(Object.keys(viewerRoute).sort()).toEqual(['GET', 'runtime']);
  });

  it('needs no session, never calls GitHub (fetch) and returns a stored analysis with cache headers', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    await putCached(sampleAnalysis('Octo', 'Repo'), NOW);
    const res = await viewerRoute.GET(new Request('http://localhost/api/analysis/octo/repo'), {
      params: Promise.resolve({ owner: 'octo', name: 'repo' }),
    });
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body).toMatchObject({ source: 'live', analysedAt: NOW.toISOString() });
    expect(body.analysis.repo.headSha).toBe('a'.repeat(40));
    expect(res.headers.get('cache-control')).toBe(VIEWER_CACHE);
    // One minute: a re-analysis must reach a visitor quickly (the CDN still collapses repeat reads).
    expect(VIEWER_CACHE).toBe('public, max-age=0, s-maxage=60');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('serves the snapshot of a curated repo when there is no live row', async () => {
    const res = await handleViewer('octo', 'repo', { gallery: async () => sampleAnalysis() });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ source: 'gallery', analysedAt: null });
  });

  it('a live row newer than the curated snapshot overrides it', async () => {
    await putCached(sampleAnalysis('Octo', 'Repo', 'c'.repeat(40)), NOW);
    const res = await handleViewer('octo', 'repo', { gallery: async () => sampleAnalysis() });
    const body = await res.json();
    expect(body).toMatchObject({ source: 'live', analysedAt: NOW.toISOString() });
    expect(body.analysis.repo.headSha).toBe('c'.repeat(40));
  });

  it('a live row at the snapshot head is ignored (same content: the snapshot stays)', async () => {
    await putCached(sampleAnalysis('Octo', 'Repo'), NOW);
    const res = await handleViewer('octo', 'repo', { gallery: async () => sampleAnalysis() });
    expect((await res.json()).source).toBe('gallery');
  });

  it('a row at an older head, analysed after the snapshot window.to, does not shadow a rebuilt snapshot', async () => {
    const old = sampleAnalysis('Octo', 'Repo', 'd'.repeat(40));
    old.window = { ...old.window, to: 1_700_000_000 }; // an older head: earlier human-commit time
    await putCached(old, NOW); // analysed after the snapshot's window.to (1_710_000_000)
    const res = await handleViewer('octo', 'repo', { gallery: async () => sampleAnalysis() });
    expect((await res.json()).source).toBe('gallery');
  });

  it('a bot-only rebuild keeps the snapshot over an older-head row analysed before the build', async () => {
    const old = sampleAnalysis('Octo', 'Repo', 'd'.repeat(40)); // same window.to: the rebuild added bot commits only
    await putCached(old, new Date('2026-11-18T12:00:00Z'));
    const snapshot = { ...sampleAnalysis(), builtAt: '2026-11-20T12:00:00.000Z' };
    const res = await handleViewer('octo', 'repo', { gallery: async () => snapshot });
    expect((await res.json()).source).toBe('gallery');
  });

  it('a live row analysed after the snapshot build wins', async () => {
    const old = sampleAnalysis('Octo', 'Repo', 'd'.repeat(40));
    await putCached(old, NOW); // 2026-11-16
    const snapshot = { ...sampleAnalysis(), builtAt: '2026-11-10T12:00:00.000Z' };
    const res = await handleViewer('octo', 'repo', { gallery: async () => snapshot });
    expect((await res.json()).source).toBe('live');
  });

  it('a slow database read falls back to the snapshot after the timeout', async () => {
    vi.useFakeTimers();
    try {
      setDb({ query: () => new Promise(() => undefined) });
      const pending = handleViewer('octo', 'repo', { gallery: async () => sampleAnalysis() });
      await vi.advanceTimersByTimeAsync(CURATED_READ_TIMEOUT_MS + 10);
      const res = await pending;
      expect((await res.json()).source).toBe('gallery');
    } finally {
      vi.useRealTimers();
    }
  });

  it('a live row older than the snapshot is ignored', async () => {
    await putCached(
      sampleAnalysis('Octo', 'Repo', 'c'.repeat(40)),
      new Date('2024-01-01T00:00:00Z'),
    );
    const res = await handleViewer('octo', 'repo', { gallery: async () => sampleAnalysis() });
    expect((await res.json()).source).toBe('gallery');
  });

  it('a row that fails validation falls back to the snapshot', async () => {
    await putCached(sampleAnalysis('Octo', 'Repo'), NOW);
    await t.pg.query(`UPDATE analyses SET analysis = '{"broken":true}'::jsonb`);
    const res = await handleViewer('octo', 'repo', { gallery: async () => sampleAnalysis() });
    expect(res.status).toBe(200);
    expect((await res.json()).source).toBe('gallery');
  });

  it('a database failure falls back to the snapshot silently', async () => {
    setDb({
      query: async () => {
        throw new Error('database down');
      },
    });
    const res = await handleViewer('octo', 'repo', { gallery: async () => sampleAnalysis() });
    expect(res.status).toBe(200);
    expect((await res.json()).source).toBe('gallery');
  });

  it('a miss is an uncached 404 with a fixed message', async () => {
    const res = await handleViewer('octo', 'nothing-here');
    expect(res.status).toBe(404);
    expect((await res.json()).error).toBe('analysis_not_found');
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it.each(['..', '.', '-x', 'a b', 'a;b', '', 'x'.repeat(101), '%2e%2e'])(
    'rejects the name %j before any database call',
    async (bad) => {
      setDb({
        query: async () => {
          throw new Error('must not be called');
        },
      });
      expect((await handleViewer(bad, 'repo')).status).toBe(400);
      expect((await handleViewer('octo', bad)).status).toBe(400);
    },
  );

  it('streams an analysis over 4.5 MB (no Content-Length) and the body parses', async () => {
    await putCached(bigAnalysis(), NOW);
    const res = await handleViewer('octo', 'big');
    expect(res.headers.get('content-length')).toBeNull();
    const buf = new Uint8Array(await res.arrayBuffer());
    expect(buf.length).toBeGreaterThan(4_500_000);
    const parsed = JSON.parse(new TextDecoder().decode(buf));
    expect(parsed.analysis.files).toHaveLength(6000);
  });

  it('redirects a query string or a case variant to the canonical URL before any database read', async () => {
    setDb({
      query: async () => {
        throw new Error('must not be called');
      },
    });
    for (const url of [
      'http://localhost/api/analysis/octo/repo?x=1',
      'http://localhost/api/analysis/Octo/Repo',
      'http://localhost/api/analysis/octo/repo?',
    ]) {
      const res = await viewerRoute.GET(new Request(url), {
        params: Promise.resolve({
          owner: url.includes('Octo') ? 'Octo' : 'octo',
          name: url.includes('Repo') ? 'Repo' : 'repo',
        }),
      });
      expect(res.status, url).toBe(308);
      expect(res.headers.get('location')).toBe('/api/analysis/octo/repo');
    }
  });

  it('serves the canonical URL, and rejects an owner GitHub cannot have (gallery name collision)', async () => {
    await putCached(sampleAnalysis('Octo', 'Repo'), NOW);
    const ok = await viewerRoute.GET(new Request('http://localhost/api/analysis/octo/repo'), {
      params: Promise.resolve({ owner: 'octo', name: 'repo' }),
    });
    expect(ok.status).toBe(200);
    expect((await handleViewer('x__y', 'z')).status).toBe(400);
    expect(await readGallery('x__y', 'z')).toBeNull();
  });

  it('a database failure is a fixed 503 with no raw error', async () => {
    setDb({
      query: async () => {
        throw new Error('postgres://u:hunter2@h/db');
      },
    });
    const res = await handleViewer('octo', 'repo');
    expect(res.status).toBe(503);
    expect(await res.text()).not.toMatch(/hunter2|postgres/);
  });
});

describe('readGallery', () => {
  const dir = mkdtempSync(join(tmpdir(), 'gallery-'));
  writeFileSync(join(dir, 'Octo__Repo.json'), JSON.stringify(sampleAnalysis('Octo', 'Repo')));
  writeFileSync(
    join(dir, 'old__one.json'),
    JSON.stringify(sampleAnalysis('old', 'one', 'a'.repeat(40), 0)),
  );
  writeFileSync(join(dir, 'bad__json.json'), '{nope');

  it('finds a file case-insensitively; rejects a stale schema, a bad file and a traversal name', async () => {
    expect((await readGallery('octo', 'REPO', dir))?.repo.owner).toBe('Octo');
    expect(await readGallery('old', 'one', dir)).toBeNull();
    expect(await readGallery('bad', 'json', dir)).toBeNull();
    expect(await readGallery('..', 'x', dir)).toBeNull();
    expect(await readGallery('octo', '../Octo__Repo', dir)).toBeNull();
    expect(await readGallery('octo', 'repo', join(dir, 'missing'))).toBeNull();
  });
});

describe('GET /api/analysis/:owner/:name?v=<job id> (versioned reload)', () => {
  const JOB = '11111111-1111-4111-8111-111111111111';
  const url = (q: string) => `http://localhost/api/analysis/octo/repo${q}`;
  const ok = async () => true;

  it('serves the same body and cache header for a verified version, keyed only by the URL', async () => {
    await putCached(sampleAnalysis('Octo', 'Repo'), NOW);
    const plain = await handleViewer('octo', 'repo', { jobDone: ok }, url(''));
    const versioned = await handleViewer('octo', 'repo', { jobDone: ok }, url(`?v=${JOB}`));
    expect(versioned.status).toBe(200);
    expect(versioned.headers.get('cache-control')).toBe(VIEWER_CACHE);
    expect(await versioned.text()).toBe(await plain.text());
  });

  it('checks the version against a finished job of this repo, lower-cased', async () => {
    const jobDone = vi.fn(ok);
    await handleViewer('Octo', 'Repo', { jobDone, gallery: async () => null }, url(`?v=${JOB}`));
    expect(jobDone).toHaveBeenCalledWith(JOB, 'octo', 'repo');
  });

  it.each([
    ['an unknown job', async () => false],
    [
      'a failing job lookup',
      async () => {
        throw new Error('db down');
      },
    ],
  ])(
    'redirects %s to the canonical URL with a short cache, before any analysis read',
    async (_n, jobDone) => {
      const gallery = vi.fn(async () => null);
      const res = await handleViewer('octo', 'repo', { jobDone, gallery }, url(`?v=${JOB}`));
      expect(res.status).toBe(308);
      expect(res.headers.get('location')).toBe('/api/analysis/octo/repo');
      expect(res.headers.get('cache-control')).toBe('public, max-age=0, s-maxage=60');
      expect(gallery).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['junk', '?v=abc'],
    ['an oversize value', `?v=${JOB}${JOB}`],
    ['upper case', '?v=AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA'],
    ['a second version', `?v=${JOB}&v=${JOB}`],
    ['an extra parameter', `?v=${JOB}&x=1`],
    ['another parameter', '?x=1'],
    ['an empty version', '?v='],
    ['a bare question mark', '?'],
  ])('redirects %s with the long cache and never looks the job up', async (_n, q) => {
    const jobDone = vi.fn(ok);
    const gallery = vi.fn(async () => null);
    const res = await handleViewer('octo', 'repo', { jobDone, gallery }, url(q));
    expect(res.status).toBe(308);
    expect(res.headers.get('location')).toBe('/api/analysis/octo/repo');
    expect(res.headers.get('cache-control')).toBe('public, max-age=0, s-maxage=86400');
    expect(jobDone).not.toHaveBeenCalled();
    expect(gallery).not.toHaveBeenCalled();
  });

  it('uses the real jobs table by default: a finished job of the repo verifies, others redirect', async () => {
    await putCached(sampleAnalysis('Octo', 'Repo'), NOW);
    const { id } = await createOrReuseJob('octo', 'repo', NOW);
    const get = (v: string) =>
      viewerRoute.GET(new Request(url(`?v=${v}`)), {
        params: Promise.resolve({ owner: 'octo', name: 'repo' }),
      });
    expect((await get(id)).status).toBe(308); // still queued
    await setJobPhase(id, 'done');
    expect((await get(id)).status).toBe(200);
    expect((await get(JOB)).status).toBe(308); // unknown job
  });

  it('a verified version on a not-analysed repo is still an uncached 404', async () => {
    const res = await handleViewer('octo', 'repo', { jobDone: ok }, url(`?v=${JOB}`));
    expect(res.status).toBe(404);
    expect(res.headers.get('cache-control')).toBe('no-store');
  });
});
