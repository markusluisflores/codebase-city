import s from './states.module.css';

/** Shown when there are no gallery analyses to list. Server-renderable. */
export function EmptyGallery() {
  return (
    <div className={s.empty}>
      <strong>No repos to show yet.</strong>
      <span>Unlock above, then paste a public GitHub repo to analyse it.</span>
    </div>
  );
}
