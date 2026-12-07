import { useEffect, useMemo, useRef } from 'react';

export interface HoverFocusHandlers {
  enter(path: string): void;
  leave(): void;
  focus(path: string): void;
  blur(): void;
}

/**
 * Drives a preview from a list entry: it follows the pointer and keyboard focus, and clears only when
 * neither still holds it, so leaving one does not drop a preview the other keeps alive.
 */
export function useHoverFocus(onPreview: (path: string | null) => void): HoverFocusHandlers {
  const hovering = useRef(false);
  const focused = useRef(false);
  const cb = useRef(onPreview);
  useEffect(() => {
    cb.current = onPreview;
  });
  return useMemo(
    () => ({
      enter(path) {
        hovering.current = true;
        cb.current(path);
      },
      leave() {
        hovering.current = false;
        if (!focused.current) cb.current(null);
      },
      focus(path) {
        focused.current = true;
        cb.current(path);
      },
      blur() {
        focused.current = false;
        if (!hovering.current) cb.current(null);
      },
    }),
    [],
  );
}
