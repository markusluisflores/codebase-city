import { AnalyseGate } from '@/components/AnalyseGate';
import { HomeGallery } from '@/components/HomeGallery';
import s from '@/components/gallery.module.css';
import { loadHomeCards } from '@/lib/home-gallery';

// Featured (curated) cards come from committed JSON, with a newer live analysis of the same repo replacing its snapshot; Recently analysed cards come from Postgres. The page is regenerated at most once a
// minute (the CDN serves it in between), so a repo analysed live shows up within about a minute without a
// database read per visit. With no database the page is the Featured group alone.
export const revalidate = 60;

export default async function Home() {
  const { featured, recent } = await loadHomeCards();
  return (
    <main id="main" tabIndex={-1} className={s.page}>
      <section className={s.hero}>
        <h1>
          Codebase <span>City</span>
        </h1>
        <p>See any repo as a city. Find the files to read first.</p>
        <AnalyseGate />
      </section>
      <HomeGallery featured={featured} recent={recent} />
    </main>
  );
}
