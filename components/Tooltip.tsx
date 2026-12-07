import { useLayoutEffect, useRef } from 'react';
import { truncateTip } from '@/lib/render/text';

/** Hover tooltip. The text is repo-derived, so it renders only as a React text node, cut to 200 characters. */
export function Tooltip({ text, x, y }: { text: string; x: number; y: number }) {
  const ref = useRef<HTMLDivElement>(null);
  // Flip to the other side of the pointer when the tooltip would run past the right or bottom edge
  // of the canvas holder; set on the element before paint, so it never shows in the wrong place.
  useLayoutEffect(() => {
    const el = ref.current;
    const holder = el?.parentElement;
    if (!el || !holder) return;
    const left = x + 14 + el.offsetWidth > holder.clientWidth ? x - 14 - el.offsetWidth : x + 14;
    const top = y + 14 + el.offsetHeight > holder.clientHeight ? y - 14 - el.offsetHeight : y + 14;
    el.style.left = `${Math.max(0, left)}px`;
    el.style.top = `${Math.max(0, top)}px`;
  });
  return (
    <div
      ref={ref}
      role="tooltip"
      className="fadeFast"
      style={{
        position: 'absolute',
        width: 'max-content', // natural width, so the edge test measures the real size, not a squeezed one
        left: x + 14,
        top: y + 14,
        maxWidth: 360,
        padding: '6px 10px',
        background: 'var(--surface)',
        color: 'var(--text)',
        border: '1px solid var(--border)',
        borderRadius: 6,
        font: '12px/1.4 var(--font-mono, ui-monospace, monospace)',
        overflowWrap: 'anywhere',
        pointerEvents: 'none',
        zIndex: 2,
      }}
    >
      {truncateTip(text)}
    </div>
  );
}
