'use client';

import { useEffect, useId, useMemo, useState } from 'react';
import { searchPaths } from '@/lib/viewer/model';
import s from './viewer.module.css';
import st from './states.module.css';

const SEARCH_LIMIT = 8; // the default of searchPaths, named here so the announcement can say it

export interface SearchBoxProps {
  paths: readonly string[];
  onSelect: (path: string) => void;
}

/** File search as an ARIA combobox: type, move with the arrow keys, Enter or click to choose. */
export function SearchBox({ paths, onSelect }: SearchBoxProps) {
  const id = useId();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(false);
  const results = useMemo(() => searchPaths(paths, query, SEARCH_LIMIT), [paths, query]);
  const showList = open && results.length > 0;
  const showEmpty = open && query.trim() !== '' && results.length === 0;

  // Keep the active row in view when the arrow keys move past the list's edge. `nearest` does nothing
  // for a fully visible row; a row only partly in view is scrolled just enough to show it.
  useEffect(() => {
    if (showList) document.getElementById(`${id}-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [id, active, showList]);

  // searchPaths stops at SEARCH_LIMIT, so a full list may be only the first few of many matches.
  const announcement = showEmpty
    ? 'No files match.'
    : showList
      ? results.length >= SEARCH_LIMIT
        ? `Showing the first ${SEARCH_LIMIT} matching files`
        : `${results.length} matching ${results.length === 1 ? 'file' : 'files'}`
      : '';

  const choose = (path: string) => {
    onSelect(path);
    setQuery('');
    setOpen(false);
  };

  return (
    <div className={s.search}>
      <input
        type="search"
        role="combobox"
        aria-label="Search files"
        aria-expanded={showList}
        aria-controls={showList ? `${id}-list` : undefined}
        aria-activedescendant={showList ? `${id}-${active}` : undefined}
        aria-autocomplete="list"
        placeholder="Search files"
        autoComplete="off"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onBlur={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && results.length > 0) {
            e.preventDefault();
            setOpen(true);
            setActive((a) => (a + 1) % results.length);
          } else if (e.key === 'ArrowUp' && results.length > 0) {
            e.preventDefault();
            setActive((a) => (a - 1 + results.length) % results.length);
          } else if (e.key === 'Enter' && showList) {
            e.preventDefault();
            const path = results[active];
            if (path !== undefined) choose(path);
          } else if (e.key === 'Escape') {
            // Closes the list only; the viewer's window handler ignores Escape from this field.
            setOpen(false);
          }
        }}
      />
      {showList ? (
        <ul
          id={`${id}-list`}
          role="listbox"
          aria-label="Matching files"
          className={`${s.results} appear`}
        >
          {results.map((path, i) => (
            <li
              key={path}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === active}
              // Keep focus in the input so the list does not close before the click lands.
              onMouseDown={(e) => e.preventDefault()}
              // Hover moves the highlight, so the row under the mouse is the row a click picks.
              // Mouse move, not enter: a list that scrolls under a still mouse must not steal it.
              onMouseMove={() => active !== i && setActive(i)}
              onClick={() => choose(path)}
            >
              {path}
            </li>
          ))}
        </ul>
      ) : null}
      {/* One live region that stays in the tree, so a change of text is announced. It is the visible
          "No files match" box when empty and visually hidden when it carries the result count. */}
      <div role="status" aria-live="polite" className={showEmpty ? s.empty : st.sr}>
        {announcement}
      </div>
    </div>
  );
}
