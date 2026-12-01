import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { setDb } from '@/lib/db/client';
import { backfillCards, listCardsFor, listLiveCards } from '@/lib/db/cards';
import { putCached, putCard } from '@/lib/db/cache';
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
import { HOME_CARD_CAP, loadHomeCards, mergeCards } from '@/lib/home-gallery';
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

describe('mergeCards', () => {
  it('lists curated cards first, then live cards in the order given', () => {
    const out = mergeCards(
      [card('a', 'one', false)],
      [card('b', 'two', true), card('c', 'three', true)],
    );
    expect(out.map((c) => c.name)).toEqual(['one', 'two', 'three']);
  });

  it('a live card for a curated repo that is the same day or newer replaces it in place, without the Live label', () => {
    const curated = [
      card('x', 'first', false, '2026-11-01'),
      card('Facebook', 'React', false, '2026-11-01'),
    ];
    const out = mergeCards(curated, [card('facebook', 'react', true, '2026-11-20')]);
    expect(out.map((c) => c.name)).toEqual(['first', 'react']);
    expect(out[1]).toMatchObject({ live: false, analysedOn: '2026-11-20' });
    expect(
      mergeCards(curated, [card('facebook', 'react', true, '2026-11-01')])[1]!.analysedOn,
    ).toBe('2026-11-01');
    expect(out).toHaveLength(2);
  });

  it('keeps the snapshot card when the live card for it is older', () => {
    const out = mergeCards(
      [card('Facebook', 'React', false, '2026-11-10')],
      [card('facebook', 'react', true, '2026-11-02')],
    );
    expect(out).toEqual([card('Facebook', 'React', false, '2026-11-10')]);
  });

  it('drops a repeated live repo', () => {
    expect(mergeCards([], [card('a', 'x', true), card('A', 'X', true)])).toHaveLength(1);
  });

  it('caps the total, keeping curated cards before live ones', () => {
    const curated = Array.from({ length: 20 }, (_, i) => card('c', `r${i}`, false));
    const live = Array.from({ length: 20 }, (_, i) => card('l', `r${i}`, true));
    const out = mergeCards(curated, live);
    expect(out).toHaveLength(HOME_CARD_CAP);
    expect(out.slice(0, 20).every((c) => !c.live)).toBe(true);
    expect(mergeCards(curated, live, 5).every((c) => !c.live)).toBe(true);
  });

  it('is empty when both are', () => {
    expect(mergeCards([], [])).toEqual([]);
  });
});

describe('loadHomeCards', () => {
  const curated = async () => [card('a', 'one', false)];

  it('merges curated and live', async () => {
    const out = await loadHomeCards({
      curated,
      live: async () => [card('b', 'two', true)],
      backfill: async () => 0,
    });
    expect(out.map((c) => c.live)).toEqual([false, true]);
  });

  it('falls back to the curated gallery when the live query fails', async () => {
    const out = await loadHomeCards({
      curated,
      live: async () => {
        throw new Error('database query failed');
      },
      backfill: async () => 0,
    });
    expect(out).toEqual([card('a', 'one', false)]);
  });

  it('still lists live cards when the backfill fails', async () => {
    const out = await loadHomeCards({
      curated,
      live: async () => [card('b', 'two', true)],
      backfill: async () => {
        throw new Error('x');
      },
    });
    expect(out).toHaveLength(2);
  });

  it('shows the curated gallery with no DATABASE_URL (the real, unmocked database layer)', async () => {
    setDb(null);
    const saved = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;
    try {
      expect(await loadHomeCards({ curated })).toEqual([card('a', 'one', false)]);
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
    ).toEqual([]);
  });

  it('still reads curated overrides when the curated set alone fills the cap, and keeps the cap', async () => {
    const many = Array.from({ length: HOME_CARD_CAP + 3 }, (_, i) => card('c', `r${i}`, false));
    const out = await loadHomeCards({
      curated: async () => many,
      live: async () => [card('l', 'extra', true)],
      liveFor: async () => [card('c', 'r0', true, '2026-12-01')],
      backfill: async () => 0,
    });
    expect(out).toHaveLength(HOME_CARD_CAP);
    expect(out[0]).toMatchObject({ name: 'r0', analysedOn: '2026-12-01', live: false });
    expect(out.every((c) => !c.live)).toBe(true);
  });

  it('a curated override is found even when the newest-live list does not include it', async () => {
    const out = await loadHomeCards({
      curated,
      live: async () => [card('b', 'two', true)],
      liveFor: async () => [card('a', 'one', true, '2026-12-01')],
      backfill: async () => 0,
    });
    expect(out.map((c) => [c.name, c.live, c.analysedOn])).toEqual([
      ['one', false, '2026-12-01'],
      ['two', true, '2026-11-01'],
    ]);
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
    expect(out.map((c) => c.name)).toEqual(['one', 'two']);
  });
});

describe('listCardsFor (real database)', () => {
  let t: Awaited<ReturnType<typeof useTestDb>>;
  beforeAll(async () => {
    t = await useTestDb();
  });
  beforeEach(async () => {
    await t.reset();
    setDb(pgAdapter(t.pg));
  });

  it('returns only the cards of the named repos, ignoring case, however old', async () => {
    await putCached(sampleAnalysis('Octo', 'Repo'), new Date('2025-01-01T00:00:00Z'));
    await putCached(sampleAnalysis('Other', 'Thing'), new Date('2026-11-16T00:00:00Z'));
    const out = await listCardsFor([{ owner: 'OCTO', name: 'repo' }]);
    expect(out.map((c) => `${c.owner}/${c.name}`)).toEqual(['Octo/Repo']);
    expect(await listCardsFor([])).toEqual([]);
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

  it('marks a card without analysedAt as curated, dated by the window end', () => {
    const c = galleryCard(sampleAnalysis());
    expect(c.live).toBe(false);
    expect(c.analysedOn).toBe('2024-03-09');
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
