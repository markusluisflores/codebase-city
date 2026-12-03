import type { GalleryCard } from '@/lib/gallery-cards';
import { GalleryGrid } from './GalleryGrid';
import s from './gallery.module.css';

function Group({ id, title, cards }: { id: string; title: string; cards: readonly GalleryCard[] }) {
  return (
    <section aria-labelledby={id} className={s.group}>
      <h2 id={id} className={s.heading}>
        {title}
      </h2>
      <GalleryGrid cards={cards} />
    </section>
  );
}

/**
 * The home page's gallery: "Featured repos" (the curated set, each with its newest data) and "Recently
 * analysed" (visitor-added). A group with no cards is left out with its heading; the empty state shows
 * only when both are empty. Server-renderable.
 */
export function HomeGallery({
  featured,
  recent,
}: {
  featured: readonly GalleryCard[];
  recent: readonly GalleryCard[];
}) {
  if (featured.length === 0 && recent.length === 0) {
    return (
      <section aria-label="Gallery">
        <GalleryGrid cards={[]} />
      </section>
    );
  }
  return (
    <>
      {featured.length > 0 ? (
        <Group id="featured-heading" title="Featured repos" cards={featured} />
      ) : null}
      {recent.length > 0 ? (
        <Group id="recent-heading" title="Recently analysed" cards={recent} />
      ) : null}
    </>
  );
}
