import { backfillCards, listCardsFor, listLiveCards } from '@/lib/db/cards';
import { listGalleryCards } from '@/lib/gallery';
import type { GalleryCard } from '@/lib/gallery-cards';

/**
 * Most visitor-added analyses the home page lists under "Recently analysed". 12 fills three whole rows of
 * the four-column grid (and divides into rows at 3 and 2 columns), and with the 7 curated repos keeps the
 * page near the 24 cards it had before the two groups, instead of growing with every visitor.
 */
export const HOME_RECENT_CAP = 12;
/** Cards built from a full analysis per render, for rows that have none yet. */
const BACKFILL_PER_RENDER = 2;

const key = (c: GalleryCard): string => `${c.owner}/${c.name}`.toLowerCase();

/** The home page's two groups, each in display order. */
export interface HomeGroups {
  /** The curated repos, in curated order, each with its newest data. Never capped: the curated list is committed. */
  featured: GalleryCard[];
  /** Visitor-added analyses that are not curated repos, newest first, at most `HOME_RECENT_CAP`. */
  recent: GalleryCard[];
}

/**
 * Splits cards into the two groups. Featured is the curated list in the order given; a live card for a
 * curated repo whose `analysedOn` is the same day or later replaces the snapshot card in its place (day
 * granularity: the cards carry only a day, so on the snapshot's own day the live card wins; the viewer
 * compares exact times). Recent is the live cards (as given, newest first) for repos that are not
 * curated, one per repo, at most `recentCap`. Case is ignored, so a live row for a curated repo never
 * appears in Recent. The `live` field on a card is stored data and plays no part in grouping or display.
 */
export function mergeCards(
  curated: readonly GalleryCard[],
  live: readonly GalleryCard[],
  recentCap: number = HOME_RECENT_CAP,
): HomeGroups {
  const liveByKey = new Map<string, GalleryCard>();
  for (const c of live) {
    const k = key(c);
    const prev = liveByKey.get(k);
    if (!prev || c.analysedOn > prev.analysedOn) liveByKey.set(k, c);
  }
  const featured: GalleryCard[] = [];
  const curatedKeys = new Set<string>();
  for (const c of curated) {
    const k = key(c);
    if (curatedKeys.has(k)) continue;
    curatedKeys.add(k);
    const l = liveByKey.get(k);
    featured.push(l && l.analysedOn >= c.analysedOn ? l : c);
  }
  const recent: GalleryCard[] = [];
  const seen = new Set<string>();
  for (const c of live) {
    const k = key(c);
    if (curatedKeys.has(k) || seen.has(k)) continue;
    if (recent.length >= recentCap) break;
    seen.add(k);
    recent.push(c);
  }
  return { featured, recent };
}

export interface HomeDeps {
  curated?: () => Promise<GalleryCard[]>;
  live?: (limit: number) => Promise<GalleryCard[]>;
  /** Live cards of the given curated repos, wherever they rank by age. */
  liveFor?: (repos: readonly { owner: string; name: string }[]) => Promise<GalleryCard[]>;
  backfill?: (limit: number) => Promise<number>;
}

/**
 * The home page's two groups. Featured never depends on the database: with no `DATABASE_URL`, an
 * unmigrated table or any database error the page shows Featured alone (Recent empty), with no error.
 */
export async function loadHomeCards(deps: HomeDeps = {}): Promise<HomeGroups> {
  const curated = await (deps.curated ?? listGalleryCards)();
  let live: GalleryCard[] = [];
  try {
    // Cards for older rows are built first so a freshly migrated database shows them on this render.
    await (deps.backfill ?? backfillCards)(BACKFILL_PER_RENDER).catch(() => 0);
    // The newest live cards, plus the curated repos' own live cards, which a newer live analysis uses
    // to replace the snapshot card. Fetch the cap plus the curated count: curated repos among the newest
    // are dropped after, and must not leave Recent short.
    const [newest, overrides] = await Promise.all([
      (deps.live ?? listLiveCards)(HOME_RECENT_CAP + curated.length),
      // Independent of the newest list: its failure only leaves the snapshot cards in place.
      (deps.liveFor ?? listCardsFor)(curated).catch((): GalleryCard[] => []),
    ]);
    live = [...newest, ...overrides];
  } catch {
    live = [];
  }
  return mergeCards(curated, live);
}
