import { backfillCards, listCardsFor, listLiveCards } from '@/lib/db/cards';
import { listGalleryCards } from '@/lib/gallery';
import type { GalleryCard } from '@/lib/gallery-cards';

/** Most cards the home page shows: curated ones first (a newer live analysis replaces its snapshot card), then other live analyses, newest first. */
export const HOME_CARD_CAP = 24;
/** Cards built from a full analysis per render, for rows that have none yet. */
const BACKFILL_PER_RENDER = 2;

const key = (c: GalleryCard): string => `${c.owner}/${c.name}`.toLowerCase();

/**
 * Curated cards first, in the order given, then live cards (as given, newest first) for repos that are
 * not curated, at most `cap` in all. Newest wins for a curated repo: a live card for it whose
 * `analysedOn` is the same day or later replaces the snapshot card in its place, and is labelled as
 * curated (`live: false`). Day granularity: the cards carry only a day, so on the snapshot's own day the
 * live card wins (the viewer compares exact times). Case is ignored.
 */
export function mergeCards(
  curated: readonly GalleryCard[],
  live: readonly GalleryCard[],
  cap: number = HOME_CARD_CAP,
): GalleryCard[] {
  const liveByKey = new Map<string, GalleryCard>();
  for (const c of live) {
    const k = key(c);
    const prev = liveByKey.get(k);
    if (!prev || c.analysedOn > prev.analysedOn) liveByKey.set(k, c);
  }
  const seen = new Set<string>();
  const out: GalleryCard[] = [];
  const push = (c: GalleryCard): void => {
    if (out.length >= cap) return;
    const k = key(c);
    if (seen.has(k)) return;
    seen.add(k);
    out.push(c);
  };
  for (const c of curated) {
    const l = liveByKey.get(key(c));
    push(l && l.analysedOn >= c.analysedOn ? { ...l, live: false } : c);
  }
  const curatedKeys = new Set(curated.map(key));
  for (const c of live) if (!curatedKeys.has(key(c))) push(c);
  return out;
}

export interface HomeDeps {
  curated?: () => Promise<GalleryCard[]>;
  live?: (limit: number) => Promise<GalleryCard[]>;
  /** Live cards of the given curated repos, wherever they rank by age. */
  liveFor?: (repos: readonly { owner: string; name: string }[]) => Promise<GalleryCard[]>;
  backfill?: (limit: number) => Promise<number>;
}

/**
 * The home page's cards. The curated set never depends on the database: with no `DATABASE_URL`, an
 * unmigrated table or any database error the page shows the curated gallery alone, with no error.
 */
export async function loadHomeCards(deps: HomeDeps = {}): Promise<GalleryCard[]> {
  const curated = await (deps.curated ?? listGalleryCards)();
  let live: GalleryCard[] = [];
  try {
    // Cards for older rows are built first so a freshly migrated database shows them on this render.
    await (deps.backfill ?? backfillCards)(BACKFILL_PER_RENDER).catch(() => 0);
    // The newest live cards, plus the curated repos' own live cards, which a newer live analysis uses
    // to replace the snapshot card. Fetch the cap, not the free slots: curated duplicates are dropped after.
    const [newest, overrides] = await Promise.all([
      (deps.live ?? listLiveCards)(HOME_CARD_CAP),
      // Independent of the newest list: its failure only leaves the snapshot cards in place.
      (deps.liveFor ?? listCardsFor)(curated).catch((): GalleryCard[] => []),
    ]);
    live = [...newest, ...overrides];
  } catch {
    live = [];
  }
  return mergeCards(curated, live);
}
