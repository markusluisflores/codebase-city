import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = process.cwd();
const modules = readdirSync(join(root, 'components'))
  .filter((f) => f.endsWith('.module.css'))
  .map((f) => ({ file: f, css: readFileSync(join(root, 'components', f), 'utf8') }));
const globals = readFileSync(join(root, 'app/globals.css'), 'utf8');
const all = [...modules, { file: 'globals.css', css: globals }];

const TOKENS = ['--dur-fast', '--dur-base', '--dur-exit'];
const LAYOUT =
  /\b(width|height|margin[\w-]*|padding[\w-]*|top|left|right|bottom|inset|all|max-height|min-height|font-size|flex[\w-]*|gap)\b/;

function declarations(css: string, prop: RegExp): string[] {
  return [...css.matchAll(prop)].map((m) => m[1]!.trim());
}

describe('motion rules', () => {
  it('defines the four motion tokens once, in globals.css', () => {
    for (const t of [...TOKENS, '--ease-out']) expect(globals).toContain(`${t}:`);
    for (const m of modules) expect(m.css).not.toMatch(/--(dur-|ease-)[\w-]*\s*:/);
  });

  it('every transition uses a token duration and lists no layout-affecting property', () => {
    for (const { file, css } of all) {
      for (const value of declarations(css, /(?<![\w-])transition\s*:([^;]+);/g)) {
        // Split on commas that are not inside parentheses (cubic-bezier, var()).
        const parts = value.split(/,(?![^(]*\))/).map((p) => p.trim());
        for (const part of parts) {
          expect(part, `${file}: ${part}`).toMatch(/var\(--dur-(fast|base|exit)\)/);
          const prop = part.split(/\s+/)[0]!;
          expect(prop, `${file}: ${part}`).not.toMatch(LAYOUT);
        }
      }
      for (const v of declarations(css, /transition-property\s*:([^;]+);/g)) {
        expect(v, file).not.toMatch(LAYOUT);
      }
    }
  });

  it('the only @keyframes besides the appear, fade and spin helpers are named in the allow-list', () => {
    const names = all.flatMap(({ css }) => declarations(css, /@keyframes\s+([\w-]+)/g));
    expect(names.sort()).toEqual(['appear', 'fade', 'pulse', 'spin']);
  });

  it('animations use a token duration, except pulse and spin', () => {
    for (const { file, css } of all) {
      for (const v of declarations(css, /(?<![\w-])animation\s*:([^;]+);/g)) {
        if (/^(pulse|spin)\b/.test(v)) continue;
        expect(v, file).toMatch(/var\(--dur-(base|exit|fast)\)/);
      }
    }
  });

  it('the reduced-motion block neutralises delays as well as durations', () => {
    const block = globals.slice(globals.indexOf('prefers-reduced-motion'));
    expect(block).toContain('transition-duration: 0.01ms !important');
    expect(block).toContain('transition-delay: 0s !important');
    expect(block).toContain('animation-duration: 0.01ms !important');
  });
});

describe('small polish (tooltip, gallery card, form field)', () => {
  const gallery = modules.find((m) => m.file === 'gallery.module.css')!.css;
  const states = modules.find((m) => m.file === 'states.module.css')!.css;

  it('the fast fade helper reuses the fade keyframe with the fast token', () => {
    expect(globals).toMatch(/\.fadeFast\s*\{[^}]*animation:\s*fade var\(--dur-fast\)/);
  });

  it('a gallery card lifts 2px on hover, settles on press, and animates transform only beside the border', () => {
    expect(gallery).toMatch(/\.card:hover\s*\{[^}]*transform:\s*translateY\(-2px\)/);
    expect(gallery).toMatch(/\.card:active\s*\{[^}]*transform:\s*none/);
    expect(gallery).toMatch(/\.card\s*\{[^}]*transition:[^;]*border-color[^;]*transform/);
  });

  it('the repo field looks inactive while a job runs', () => {
    expect(states).toMatch(/\.row input\[readonly\]\s*\{[^}]*cursor:\s*progress/);
  });
});
