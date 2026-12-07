'use client';

import { useEffect, useRef, useState } from 'react';
import s from './viewer.module.css';

/**
 * Copies the address of this analysis (no query string or hash) and says so in a live region that
 * clears itself. A browser that refuses clipboard access gets "Could not copy" instead.
 */
export function CopyLink({ className }: { className?: string }) {
  const [note, setNote] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  async function copy() {
    let ok = false;
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${window.location.pathname}`);
      ok = true;
    } catch {
      ok = false;
    }
    setNote('');
    // A second click within the window announces again: clear first, then set on the next frame.
    await new Promise((r) => setTimeout(r, 0));
    setNote(ok ? 'Link copied' : 'Could not copy the link');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setNote(''), 2500);
  }
  return (
    <span className={`${s.copyLink} ${className ?? ''}`}>
      <button type="button" className={s.copyButton} onClick={() => void copy()}>
        Copy link
      </button>
      <span role="status" aria-live="polite" className={note ? `${s.copyNote} fade` : s.copyNote}>
        {note}
      </span>
    </span>
  );
}
