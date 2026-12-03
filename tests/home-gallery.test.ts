import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { setDb } from '@/lib/db/client';
import { backfillCards, listLiveCards, listOverridesFor, type LiveOverride } from '@/lib/db/cards';
import { getCached, putCached, putCard } from '@/lib/db/cache';
import { liveIsNewer } from '@/lib/curated';
import type { CuratedEntry } from '@/lib/gallery';
import { SCHEMA_VERSION } from '@/lib/analysis/schema';
import {
  THUMB_H,
  THUMB_MAX_RECTS,
  THUMB_W,
  galleryCard,
  parseCard,
  type GalleryCard,
} from '@/lib/gallery-cards';
import { treemap2D } from '@/lib/layout/treemap';
import { HOME_RECENT_CAP, loadHomeCards, mergeCards } from '@/lib/home-gallery';
import { pgAdapter, useTestDb } from './helpers/pgliteDb';
import { sampleAnalysis } from './helpers/sampleAnalysis';

const card = (owner: string, name: string, live: boolean, on = '2026-11-01'): GalleryCard => ({
  owner,
  name,
  language: 'TypeScript',
  analysedOn: on,
  live,
  rects: [],
});

const HEAD_A = 'a'.repeat(40);
const HEAD_B = 'b'.repeat(40);
const WINDOW_TO = 1_710_000_000; // 2024-03-09, the sample analysis's window.to

/** A curated entry: its snapshot card (dated like galleryCard does) and the stamp `liveIsNewer` reads. */
const entry = (
  owner: string,
  name: string,
  on = '2026-11-01',
  snap: { headSha?: string; to?: number; builtAt?: string } = {},
): CuratedEntry => ({
  card: card(owner, name, false, on),
  snapshot: {
    repo: { headSha: snap.headSha ?? HEAD_A },
    window: { to: snap.to ?? WINDOW_TO },
    builtAt: snap.builtAt,
  },
});

/** A stored live row for a curated repo; by default newer than any snapshot, at another head. */
const over = (
  owner: string,
  name: string,
  on: string,
  row: { headSha?: string; to?: number; at?: string } = {},
): LiveOverride => ({
  card: card(owner, name, true, on),
  row: {
    analysis: { repo: { headSha: row.headSha ?? HEAD_B }, window: { to: row.to ?? WINDOW_TO } },
    analysedAt: new Date(row.at ?? `${on}T12:00:00Z`),
  },
});

describe('mergeCards', () => {
  const names = (cs: GalleryCard[]) => cs.map((c) => c.name);

  it('puts curated repos in Featured in the order given and other analyses in Recent as given', () => {
    const out = mergeCards(
      [entry('a', 'one'), entry('a', 'zed')],
      [card('b', 'two', true), card('c', 'three', true)],
    );
    expect(names(out.featured)).toEqual(['one', 'zed']);
    expect(names(out.recent)).toEqual(['two', 'three']);
  });

  it('a newer live row for a curated repo replaces its card in place, in Featured only', () => {
    const curated = [
      entry('x', 'first'),
      entry('Facebook', 'React', '2026-11-01', { builtAt: '2026-11-01T00:00:00Z' }),
    ];
    const newer = over('facebook', 'react', '2026-11-20');
    const out = mergeCards(curated, [newer.card], [newer]);
    expect(names(out.featured)).toEqual(['first', 'react']);
    expect(out.featured[1]).toMatchObject({ analysedOn: '2026-11-20' });
    expect(out.recent).toEqual([]);
  });

  it('keeps the snapshot card when the live row is not newer, and does not repeat it in Recent', () => {
    const snap = entry('Facebook', 'React', '2026-11-10', { builtAt: '2026-11-10T00:00:00Z' });
    const stale = over('facebook', 'react', '2026-11-02');
    const out = mergeCards([snap], [stale.card], [stale]);
    expect(out.featured).toEqual([snap.card]);
    expect(out.recent).toEqual([]);
  });

  it('of several newer live rows for one curated repo the latest analysedAt wins', () => {
    const snap = entry('a', 'one', '2026-11-01', { builtAt: '2026-11-01T00:00:00Z' });
    const out = mergeCards(
      [snap],
      [],
      [
        over('a', 'one', '2026-11-05'),
        over('A', 'ONE', '2026-11-09'),
        over('a', 'one', '2026-11-07'),
      ],
    );
    expect(out.featured[0]!.analysedOn).toBe('2026-11-09');
  });

  it('a live row for another repo never replaces a curated card', () => {
    const snap = entry('a', 'one');
    expect(mergeCards([snap], [], [over('a', 'other', '2026-12-01')]).featured).toEqual([
      snap.card,
    ]);
  });

  it('drops a repeated live repo from Recent, ignoring case', () => {
    expect(mergeCards([], [card('a', 'x', true), card('A', 'X', true)]).recent).toHaveLength(1);
  });

  it('caps Recent at HOME_RECENT_CAP without limiting Featured', () => {
    const curated = Array.from({ length: 20 }, (_, i) => entry('c', `r${i}`));
    const live = Array.from({ length: 20 }, (_, i) => card('l', `r${i}`, true));
    const out = mergeCards(curated, live);
    expect(out.featured).toHaveLength(20);
    expect(out.recent).toHaveLength(HOME_RECENT_CAP);
    expect(names(out.recent)).toEqual(live.slice(0, HOME_RECENT_CAP).map((c) => c.name));
    expect(mergeCards(curated, live, [], 5).recent).toHaveLength(5);
  });

  it('is empty in both groups when both inputs are', () => {
    expect(mergeCards([], [])).toEqual({ featured: [], recent: [] });
  });
});

describe('loadHomeCards', () => {
  const curated = async () => [
    entry('a', 'one', '2026-11-01', { builtAt: '2026-11-01T00:00:00Z' }),
  ];
  const names = (cs: GalleryCard[]) => cs.map((c) => c.name);
  const oneCard = entry('a', 'one', '2026-11-01', { builtAt: '2026-11-01T00:00:00Z' }).card;

  it('splits curated and live into the two groups', async () => {
    const out = await loadHomeCards({
      curated,
      live: async () => [card('b', 'two', true)],
      backfill: async () => 0,
    });
    expect(names(out.featured)).toEqual(['one']);
    expect(names(out.recent)).toEqual(['two']);
  });

  it('falls back to Featured alone when the live query fails', async () => {
    const out = await loadHomeCards({
      curated,
      live: async () => {
        throw new Error('database query failed');
      },
      backfill: async () => 0,
    });
    expect(out).toEqual({ featured: [oneCard], recent: [] });
  });

  it('still lists Recent when the backfill fails', async () => {
    const out = await loadHomeCards({
      curated,
      live: async () => [card('b', 'two', true)],
      backfill: async () => {
        throw new Error('x');
      },
    });
    expect(out.recent).toHaveLength(1);
  });

  it('shows Featured alone with no DATABASE_URL (the real, unmocked database layer)', async () => {
    setDb(null);
    const saved = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;
    try {
      expect(await loadHomeCards({ curated })).toEqual({ featured: [oneCard], recent: [] });
    } finally {
      if (saved !== undefined) process.env.DATABASE_URL = saved;
    }
  });

  it('is empty with no curated and no live cards', async () => {
    expect(
      await loadHomeCards({
        curated: async () => [],
        live: async () => [],
        backfill: async () => 0,
      }),
    ).toEqual({ featured: [], recent: [] });
  });

  it('fills Recent to its cap even when curated repos are among the newest rows', async () => {
    const curatedEntries = [entry('a', 'one'), entry('a', 'two')];
    // Newest first: the two curated repos, then plenty of others. A fetch of only the cap would leave Recent short.
    const newest = [
      card('a', 'one', true, '2026-12-02'),
      card('a', 'two', true, '2026-12-02'),
      ...Array.from({ length: HOME_RECENT_CAP + 5 }, (_, i) => card('v', 'r' + i, true)),
    ];
    const out = await loadHomeCards({
      curated: async () => curatedEntries,
      live: async (limit) => newest.slice(0, limit),
      liveFor: async () => [],
      backfill: async () => 0,
    });
    expect(out.recent).toHaveLength(HOME_RECENT_CAP);
    expect(out.recent.every((c) => c.owner === 'v')).toBe(true);
  });

  it('a curated repo newer live analysis stays in Featured with the newer data and is not in Recent', async () => {
    const out = await loadHomeCards({
      curated,
      live: async () => [card('A', 'ONE', true, '2026-12-01'), card('b', 'two', true)],
      liveFor: async () => [over('a', 'one', '2026-12-01')],
      backfill: async () => 0,
    });
    expect(out.featured.map((c) => [c.name.toLowerCase(), c.analysedOn])).toEqual([
      ['one', '2026-12-01'],
    ]);
    expect(names(out.recent)).toEqual(['two']);
  });

  it('a curated override is found even when the newest-live list does not include it', async () => {
    const out = await loadHomeCards({
      curated,
      live: async () => [card('b', 'two', true)],
      liveFor: async () => [over('a', 'one', '2026-12-01')],
      backfill: async () => 0,
    });
    expect(out.featured.map((c) => [c.name, c.analysedOn])).toEqual([['one', '2026-12-01']]);
    expect(names(out.recent)).toEqual(['two']);
  });

  it('keeps the snapshot cards when only the curated lookup fails', async () => {
    const out = await loadHomeCards({
      curated,
      live: async () => [card('b', 'two', true)],
      liveFor: async () => {
        throw new Error('x');
      },
      backfill: async () => 0,
    });
    expect(names(out.featured)).toEqual(['one']);
    expect(names(out.recent)).toEqual(['two']);
  });
});

describe('listOverridesFor (real database)', () => {
  let t: Awaited<ReturnType<typeof useTestDb>>;
  beforeAll(async () => {
    t = await useTestDb();
  });
  beforeEach(async () => {
    await t.reset();
    setDb(pgAdapter(t.pg));
  });

  it('returns only the rows of the named repos, ignoring case, however old, with the stamp liveIsNewer reads', async () => {
    const at = new Date('2025-01-01T00:00:00Z');
    await putCached(sampleAnalysis('Octo', 'Repo', HEAD_B), at);
    await putCached(sampleAnalysis('Other', 'Thing'), new Date('2026-11-16T00:00:00Z'));
    const out = await listOverridesFor([{ owner: 'OCTO', name: 'repo' }]);
    expect(out.map((o) => `${o.card.owner}/${o.card.name}`)).toEqual(['Octo/Repo']);
    expect(out[0]!.row).toEqual({
      analysis: { repo: { headSha: HEAD_B }, window: { to: WINDOW_TO } },
      analysedAt: at,
    });
    expect(await listOverridesFor([])).toEqual([]);
  });

  it('skips a row with no card', async () => {
    await putCached(sampleAnalysis('Octo', 'Repo'), new Date('2026-11-16T00:00:00Z'));
    await t.pg.exec('UPDATE analyses SET card = NULL');
    expect(await listOverridesFor([{ owner: 'octo', name: 'repo' }])).toEqual([]);
  });

  // The home card and the viewer must pick the same winner (snapshot or live row) in every case. The
  // snapshot is the repo's curated gallery analysis; the live row goes through the real database.
  const BUILT = '2026-11-20T12:00:00.000Z';
  const cases: {
    label: string;
    snapshot: { headSha: string; to: number; builtAt?: string };
    live: { headSha: string; to: number; at: string };
    liveWins: boolean;
  }[] = [
    {
      label: 'head differs and the row was analysed after the build',
      snapshot: { headSha: HEAD_A, to: WINDOW_TO, builtAt: BUILT },
      live: { headSha: HEAD_B, to: WINDOW_TO + 5, at: '2026-11-25T12:00:00Z' },
      liveWins: true,
    },
    {
      // The reported gap: an older head analysed after the snapshot's window.to day but before the build.
      label:
        'bot-only rebuild: older head analysed on a later day than window.to, before the build',
      snapshot: { headSha: HEAD_A, to: WINDOW_TO, builtAt: BUILT },
      live: { headSha: HEAD_B, to: WINDOW_TO, at: '2026-11-18T12:00:00Z' },
      liveWins: false,
    },
    {
      label: 'live newer on the same day as the build but later',
      snapshot: { headSha: HEAD_A, to: WINDOW_TO, builtAt: BUILT },
      live: { headSha: HEAD_B, to: WINDOW_TO, at: '2026-11-20T18:00:00Z' },
      liveWins: true,
    },
    {
      label: 'live analysed earlier the same day as the build',
      snapshot: { headSha: HEAD_A, to: WINDOW_TO, builtAt: BUILT },
      live: { headSha: HEAD_B, to: WINDOW_TO, at: '2026-11-20T06:00:00Z' },
      liveWins: false,
    },
    {
      label: 'same head, analysed after the build',
      snapshot: { headSha: HEAD_A, to: WINDOW_TO, builtAt: BUILT },
      live: { headSha: HEAD_A, to: WINDOW_TO, at: '2026-11-25T12:00:00Z' },
      liveWins: false,
    },
    {
      label: 'live has an earlier window.to',
      snapshot: { headSha: HEAD_A, to: WINDOW_TO, builtAt: BUILT },
      live: { headSha: HEAD_B, to: WINDOW_TO - 1, at: '2026-11-25T12:00:00Z' },
      liveWins: false,
    },
    {
      // The schema rejects a malformed builtAt, so this is the defensive fallback only.
      label: 'unparseable builtAt falls back to window.to',
      snapshot: { headSha: HEAD_A, to: WINDOW_TO, builtAt: 'not a date' },
      live: { headSha: HEAD_B, to: WINDOW_TO, at: '2024-03-09T16:00:01Z' },
      liveWins: true,
    },
    {
      label: 'no builtAt (legacy snapshot): row after window.to wins',
      snapshot: { headSha: HEAD_A, to: WINDOW_TO },
      live: { headSha: HEAD_B, to: WINDOW_TO, at: '2024-03-09T16:00:01Z' },
      liveWins: true,
    },
    {
      label: 'no builtAt (legacy snapshot): row before window.to loses',
      snapshot: { headSha: HEAD_A, to: WINDOW_TO },
      live: { headSha: HEAD_B, to: WINDOW_TO, at: '2024-03-09T15:59:59Z' },
      liveWins: false,
    },
  ];

  it.each(cases)('home card and viewer agree: $label', async ({ snapshot, live, liveWins }) => {
    const snap = sampleAnalysis('Octo', 'Repo', snapshot.headSha);
    snap.window = { ...snap.window, to: snapshot.to };
    snap.builtAt = snapshot.builtAt;
    const liveAnalysis = sampleAnalysis('Octo', 'Repo', live.headSha);
    liveAnalysis.window = { ...liveAnalysis.window, to: live.to };
    await putCached(liveAnalysis, new Date(live.at));

    // The viewer's decision: liveIsNewer on the parsed row.
    const viewerRow = await getCached('Octo', 'Repo', SCHEMA_VERSION);
    const viewerShowsLive = liveIsNewer(snap, viewerRow!);

    // The home page's decision: the curated entry as listGalleryEntries builds it, and the stored rows.
    const entries: CuratedEntry[] = [
      {
        card: galleryCard(snap),
        snapshot: {
          repo: { headSha: snap.repo.headSha },
          window: { to: snap.window.to },
          builtAt: snap.builtAt,
        },
      },
    ];
    const out = await loadHomeCards({
      curated: async () => entries,
      live: async () => [],
      backfill: async () => 0,
    });
    expect(out.featured).toHaveLength(1);
    const homeShowsLive = out.featured[0]!.live;

    expect(viewerShowsLive).toBe(liveWins);
    expect(homeShowsLive).toBe(viewerShowsLive);
  });
});

describe('card mapping', () => {
  it('maps an analysis and its analysedAt to a live card', () => {
    const c = galleryCard(sampleAnalysis('Octo', 'Repo'), new Date('2026-11-20T23:59:59Z'));
    expect(c).toMatchObject({
      owner: 'Octo',
      name: 'Repo',
      language: 'TypeScript',
      analysedOn: '2026-11-20',
      live: true,
    });
  });

  it('marks a card without analysedAt as curated, dated by the window end when the snapshot has no builtAt', () => {
    const c = galleryCard(sampleAnalysis());
    expect(c.live).toBe(false);
    expect(c.analysedOn).toBe('2024-03-09');
  });

  it('dates a curated card by the day its snapshot was built (UTC), not by the window end', () => {
    const a = { ...sampleAnalysis(), builtAt: '2026-11-20T23:59:59.000Z' };
    expect(galleryCard(a).analysedOn).toBe('2026-11-20');
    expect(galleryCard({ ...a, builtAt: 'not a date' }).analysedOn).toBe('2024-03-09');
  });

  it('keeps the largest rects of a many-directory layout, in their original order', () => {
    const a = sampleAnalysis('many', 'big');
    a.files = Array.from({ length: 800 }, (_, i) => ({
      ...a.files[0]!,
      path: `d${i % 400}/f${i}.ts`,
      size: i % 97 === 0 ? 5_000_000 : 100 + (i % 50),
    }));
    const all = treemap2D(a.files, THUMB_W, THUMB_H, THUMB_MAX_RECTS);
    expect(all.length).toBeGreaterThan(THUMB_MAX_RECTS);
    const round = (n: number) => Math.round(n * 10) / 10;
    const keep = new Set(
      all
        .map((r, i) => ({ i, area: r.w * r.h }))
        .sort((x, y) => y.area - x.area || x.i - y.i)
        .slice(0, THUMB_MAX_RECTS)
        .map((e) => e.i),
    );
    const expected = all
      .filter((_, i) => keep.has(i))
      .map((r) => ({ x: round(r.x), y: round(r.y), w: round(r.w), h: round(r.h) }));
    const c = galleryCard(a, new Date('2026-11-20T00:00:00Z'));
    expect(c.rects.map(({ x, y, w, h }) => ({ x, y, w, h }))).toEqual(expected);
  });

  it('parseCard accepts its own output and rejects malformed ones', () => {
    const c = galleryCard(sampleAnalysis(), new Date('2026-11-20T00:00:00Z'));
    expect(parseCard(JSON.parse(JSON.stringify(c)))).toEqual(c);
    expect(parseCard(null)).toBeNull();
    expect(
      parseCard({ ...c, rects: [{ x: 0, y: 0, w: 1, h: 1, fill: 'url(javascript:x)' }] }),
    ).toBeNull();
    expect(parseCard({ ...c, analysedOn: 'yesterday' })).toBeNull();
  });
});

describe('live cards in Postgres', () => {
  let t: Awaited<ReturnType<typeof useTestDb>>;
  beforeAll(async () => {
    t = await useTestDb();
  });
  beforeEach(async () => {
    setDb(pgAdapter(t.pg));
    await t.reset();
  });

  it('putCached stores a card; listLiveCards returns newest first and honours the limit', async () => {
    await putCached(sampleAnalysis('a', 'old'), new Date('2026-11-01T00:00:00Z'));
    await putCached(sampleAnalysis('b', 'new'), new Date('2026-11-10T00:00:00Z'));
    await putCached(sampleAnalysis('c', 'mid'), new Date('2026-11-05T00:00:00Z'));
    expect((await listLiveCards(24)).map((c) => c.name)).toEqual(['new', 'mid', 'old']);
    expect(await listLiveCards(1)).toHaveLength(1);
    expect((await listLiveCards(24))[0]!.live).toBe(true);
  });

  it('is empty with no rows', async () => {
    expect(await listLiveCards(24)).toEqual([]);
  });

  it('skips a row whose card is missing or malformed', async () => {
    await putCached(sampleAnalysis('a', 'ok'), new Date('2026-11-01T00:00:00Z'));
    await putCached(sampleAnalysis('b', 'bad'), new Date('2026-11-02T00:00:00Z'));
    await putCached(sampleAnalysis('c', 'none'), new Date('2026-11-03T00:00:00Z'));
    await t.pg.exec(`UPDATE analyses SET card = '{"owner":1}'::jsonb WHERE name = 'bad'`);
    await t.pg.exec(`UPDATE analyses SET card = NULL WHERE name = 'none'`);
    expect((await listLiveCards(24)).map((c) => c.name)).toEqual(['ok']);
  });

  it('backfills rows without a card, newest first, up to the limit', async () => {
    await putCached(sampleAnalysis('a', 'one'), new Date('2026-11-01T00:00:00Z'));
    await putCached(sampleAnalysis('b', 'two'), new Date('2026-11-02T00:00:00Z'));
    await t.pg.exec('UPDATE analyses SET card = NULL');
    expect(await backfillCards(1)).toBe(1);
    expect((await listLiveCards(24)).map((c) => c.owner)).toEqual(['b']);
    expect(await backfillCards(5)).toBe(1);
    expect(await listLiveCards(24)).toHaveLength(2);
    expect(await backfillCards(5)).toBe(0);
  });

  it('backfill marks an unparsable row with a sentinel, skips it next time, and still fills later rows', async () => {
    await putCached(sampleAnalysis('a', 'good'), new Date('2026-11-01T00:00:00Z'));
    await putCached(sampleAnalysis('b', 'broken'), new Date('2026-11-02T00:00:00Z'));
    await t.pg.exec('UPDATE analyses SET card = NULL');
    await t.pg.exec(`UPDATE analyses SET analysis = '{"nope":true}'::jsonb WHERE name = 'broken'`);
    // 'broken' is newer, so it is read first; the valid row after it must still be filled.
    expect(await backfillCards(5)).toBe(1);
    expect((await listLiveCards(24)).map((c) => c.name)).toEqual(['good']);
    const sentinel = await t.pg.query<{ card: unknown }>(
      `SELECT card FROM analyses WHERE name = 'broken'`,
    );
    expect(sentinel.rows[0]!.card).toEqual({});
    expect(await backfillCards(5)).toBe(0);
  });

  it('backfill leaves card NULL after a database error, then fills the row on the next call', async () => {
    await putCached(sampleAnalysis('a', 'flaky'), new Date('2026-11-01T00:00:00Z'));
    await t.pg.exec('UPDATE analyses SET card = NULL');
    const real = pgAdapter(t.pg);
    let failed = false;
    setDb({
      query: async (text, params) => {
        if (!failed && text.includes('SELECT analysis')) {
          failed = true;
          throw new Error('transient database error');
        }
        return real.query(text, params);
      },
    });
    expect(await backfillCards(5)).toBe(0);
    expect(failed).toBe(true);
    const after = await t.pg.query<{ card: unknown }>(
      `SELECT card FROM analyses WHERE name = 'flaky'`,
    );
    expect(after.rows[0]!.card).toBeNull();
    expect(await backfillCards(5)).toBe(1);
    expect((await listLiveCards(24)).map((c) => c.name)).toEqual(['flaky']);
  });

  it('a repo with many directories still lists: its card is capped to the largest rects and parses', async () => {
    const a = sampleAnalysis('many', 'dirs');
    a.files = Array.from({ length: 2000 }, (_, i) => ({
      ...a.files[0]!,
      path: `d${i % 500}/f${i}.ts`,
    }));
    const c = galleryCard(a, new Date('2026-11-20T00:00:00Z'));
    expect(c.rects.length).toBeLessThanOrEqual(300);
    expect(c.rects.length).toBeGreaterThan(0);
    expect(parseCard(JSON.parse(JSON.stringify(c)))).toEqual(c);
    await putCached(a, new Date('2026-11-20T00:00:00Z'));
    expect((await listLiveCards(24)).map((x) => x.name)).toEqual(['dirs']);
  });

  it('putCard with onlyIfNull never overwrites an existing card, and fills a NULL one', async () => {
    await putCached(sampleAnalysis('a', 'x'), new Date('2026-11-01T00:00:00Z'));
    const first = galleryCard(sampleAnalysis('a', 'x'), new Date('2026-11-01T00:00:00Z'));
    const other = { ...first, language: 'Other-lang' };
    await putCard('a', 'x', SCHEMA_VERSION, other, { onlyIfNull: true });
    expect((await listLiveCards(24))[0]!.language).toBe(first.language);
    await t.pg.exec('UPDATE analyses SET card = NULL');
    await putCard('a', 'x', SCHEMA_VERSION, other, { onlyIfNull: true });
    expect((await listLiveCards(24))[0]!.language).toBe('Other-lang');
  });

  it('a failed card write on a re-analysis clears the old card instead of keeping it', async () => {
    await putCached(sampleAnalysis('a', 'x'), new Date('2026-11-01T00:00:00Z'));
    const real = pgAdapter(t.pg);
    let failed = false;
    setDb({
      query: async (text, params) => {
        if (!failed && text.includes('SET card = $4')) {
          failed = true;
          throw new Error('card write failed');
        }
        return real.query(text, params);
      },
    });
    await putCached(sampleAnalysis('a', 'x'), new Date('2026-11-09T00:00:00Z'));
    expect(failed).toBe(true);
    const rows = await t.pg.query<{ card: unknown }>('SELECT card FROM analyses');
    expect(rows.rows).toHaveLength(1);
    expect(rows.rows[0]!.card).toBeNull();
  });

  it('a failed card write does not fail putCached or lose the analysis', async () => {
    const real = pgAdapter(t.pg);
    setDb({
      query: async (text, params) => {
        if (text.includes('SET card')) throw new Error('column "card" does not exist');
        return real.query(text, params);
      },
    });
    await expect(putCached(sampleAnalysis('a', 'x'), new Date())).resolves.toBeUndefined();
    const rows = await t.pg.query('SELECT 1 FROM analyses');
    expect(rows.rows).toHaveLength(1);
  });
});
