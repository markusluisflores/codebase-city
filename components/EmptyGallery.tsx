import s from './states.module.css';

/** Shown when there are no gallery analyses to list. Server-renderable. */
export function EmptyGallery() {
  return (
    <div className={s.empty}>
      <strong>No repos to show yet.</strong>
      <span>Analyse a public GitHub repo above to add the first one.</span>
    </div>
  );
}
