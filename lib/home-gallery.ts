import { liveIsNewer } from '@/lib/curated';
import { backfillCards, listLiveCards, listOverridesFor, type LiveOverride } from '@/lib/db/cards';
import { listGalleryEntries, type CuratedEntry } from '@/lib/gallery';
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
 * Splits cards into the two groups. Featured is the curated list in the order given, each repo with its
 * newest data: a live row for it replaces the snapshot card in its place when `liveIsNewer` says the
 * viewer would show that row instead (a different head, analysed after the snapshot was built, not an
 * older window), so the home card and the viewer pick the same winner; of several such rows the latest
 * `analysedAt` wins. Recent is `live` (as given, newest first) for repos that are not curated, one per
 * repo, at most `recentCap`. Case is ignored, so a live row for a curated repo never appears in Recent.
 * The `live` field on a card is stored data and plays no part in grouping or display.
 */
export function mergeCards(
  curated: readonly CuratedEntry[],
  live: readonly GalleryCard[],
  overrides: readonly LiveOverride[] = [],
  recentCap: number = HOME_RECENT_CAP,
): HomeGroups {
  const featured: GalleryCard[] = [];
  const curatedKeys = new Set<string>();
  for (const entry of curated) {
    const k = key(entry.card);
    if (curatedKeys.has(k)) continue;
    curatedKeys.add(k);
    let winner: LiveOverride | undefined;
    for (const o of overrides) {
      if (key(o.card) !== k || !liveIsNewer(entry.snapshot, o.row)) continue;
      if (!winner || o.row.analysedAt > winner.row.analysedAt) winner = o;
    }
    featured.push(winner ? winner.card : entry.card);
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
  curated?: () => Promise<CuratedEntry[]>;
  live?: (limit: number) => Promise<GalleryCard[]>;
  /** Live rows of the given curated repos, wherever they rank by age. */
  liveFor?: (repos: readonly { owner: string; name: string }[]) => Promise<LiveOverride[]>;
  backfill?: (limit: number) => Promise<number>;
}

/**
 * The home page's two groups. Featured never depends on the database: with no `DATABASE_URL`, an
 * unmigrated table or any database error the page shows Featured alone (Recent empty), with no error.
 */
export async function loadHomeCards(deps: HomeDeps = {}): Promise<HomeGroups> {
  const curated = await (deps.curated ?? listGalleryEntries)();
  let live: GalleryCard[] = [];
  let overrides: LiveOverride[] = [];
  try {
    // Cards for older rows are built first so a freshly migrated database shows them on this render.
    await (deps.backfill ?? backfillCards)(BACKFILL_PER_RENDER).catch(() => 0);
    // The newest live cards for Recent, fetched as the cap plus the curated count: curated repos among
    // the newest are dropped after, and must not leave Recent short. The curated repos' own live rows,
    // wherever they rank by age, are fetched separately for Featured.
    const [newest, own] = await Promise.all([
      (deps.live ?? listLiveCards)(HOME_RECENT_CAP + curated.length),
      // Independent of the newest list: its failure only leaves the snapshot cards in place.
      (deps.liveFor ?? listOverridesFor)(curated.map((e) => e.card)).catch(
        (): LiveOverride[] => [],
      ),
    ]);
    live = newest;
    overrides = own;
  } catch {
    live = [];
    overrides = [];
  }
  return mergeCards(curated, live, overrides);
}
