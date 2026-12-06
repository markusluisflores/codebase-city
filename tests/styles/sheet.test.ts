import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(join(process.cwd(), 'components/viewer.module.css'), 'utf8');
const start = css.indexOf('@media (max-width: 760px)');
const phone = css.slice(start, css.indexOf('\n}\n', start));

describe('phone sheet CSS', () => {
  it('slides with transform and hides with visibility instead of display: none', () => {
    expect(phone).toMatch(/\.sheet\s*\{[^}]*transform: translateY\(100%\)[^}]*visibility: hidden/s);
    expect(phone).toMatch(/\.sheet\[data-open='true'\]\s*\{[^}]*translateY\(0\)/s);
    expect(phone).not.toMatch(/data-open='false'\][^{]*\{\s*display: none/);
  });

  it('delays the switch to hidden by the exit duration, and not the switch to visible', () => {
    expect(phone).toMatch(/visibility 0s linear var\(--dur-exit\)/);
    expect(phone).not.toMatch(/visibility 0s linear var\(--dur-(base|fast)\)/);
    // Opening must not transition visibility at all: focus moves in on the same tick, and a
    // visibility transition keeps the element hidden at its first frame.
    for (const open of phone.matchAll(/\[data-open='true'\]\s*\{[^}]*\}/g))
      expect(open[0]).not.toMatch(/transition:[^;]*visibility/);
  });

  it('has one scroller, with the safe-area inset on the bar', () => {
    expect(phone).toMatch(/\.sheet\s*\{[^}]*overflow-y: auto/s);
    expect(phone).toMatch(/\.left,\s*\.right\s*\{[^}]*overflow-y: visible/s);
    expect(phone).not.toMatch(/max-height: 30dvh/);
    expect(phone).toContain('env(safe-area-inset-bottom)');
  });

  it('gives the touch targets a 44px minimum', () => {
    const block = phone.slice(phone.indexOf('/* 44px touch targets. */'));
    const sel = block.slice(0, block.indexOf('{'));
    for (const name of [
      '.entry',
      '.folderRow',
      '.toggle button',
      '.picker select',
      '.search input',
      '.link',
      '.foldersSummary',
    ])
      expect(sel).toContain(name);
    expect(block.slice(0, block.indexOf('}'))).toContain('min-height: 44px');
  });

  it('uses a black scrim between 40 and 60 percent', () => {
    const a = Number(/\.scrim\s*\{[^}]*rgb\(0 0 0 \/ ([\d.]+)\)/s.exec(phone)?.[1]);
    expect(a).toBeGreaterThanOrEqual(0.4);
    expect(a).toBeLessThanOrEqual(0.6);
  });

  it('pads the fixed bar and the body by the left and right safe-area insets', () => {
    const panels = /\.panels\s*\{[^}]*\}/s.exec(phone)?.[0] ?? '';
    expect(panels).toContain('padding-left: env(safe-area-inset-left)');
    expect(panels).toContain('padding-right: env(safe-area-inset-right)');
    const sheet = /\.sheet\s*\{[^}]*\}/s.exec(phone)?.[0] ?? '';
    expect(sheet).toContain('padding-left: env(safe-area-inset-left)');
    expect(sheet).toContain('padding-right: env(safe-area-inset-right)');
    const globals = readFileSync(join(process.cwd(), 'app/globals.css'), 'utf8');
    const body = globals.match(/^body\s*\{[^}]*\}/gm)?.join(' ') ?? '';
    expect(body).toContain('padding-left: env(safe-area-inset-left)');
    expect(body).toContain('padding-right: env(safe-area-inset-right)');
  });

  it('keeps the trigger hidden outside the phone block, so focus cannot land on it there', () => {
    expect(css.slice(0, start)).toMatch(/\n\.sheetButton\s*\{\s*display: none;/);
  });

  it('gives the Close button a 44px target that stays in view while the sheet scrolls', () => {
    const close = /\.sheetClose\s*\{[^}]*\}/s.exec(phone)?.[0] ?? '';
    expect(close).toMatch(/min-height: 44px/);
    expect(close).toMatch(/min-width: 44px/);
    expect(close).toMatch(/position: sticky/);
    expect(css.slice(0, start)).not.toMatch(/\.sheetClose\s*\{[^}]*display: block/s);
  });
});
