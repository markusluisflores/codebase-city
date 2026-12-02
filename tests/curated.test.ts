import { describe, expect, it } from 'vitest';
import { liveIsNewer } from '@/lib/curated';
import { sampleAnalysis } from './helpers/sampleAnalysis';

const OLD_HEAD = 'd'.repeat(40);
const NEW_HEAD = 'e'.repeat(40);
const WINDOW_TO = 1_710_000_000; // the sample's window.to: a human commit in March 2024
const BUILT = '2026-11-20T12:00:00.000Z';
const row = (head: string, to: number, analysedAt: string) => {
  const analysis = sampleAnalysis('Octo', 'Repo', head);
  analysis.window = { ...analysis.window, to };
  return { analysis, analysedAt: new Date(analysedAt) };
};

describe('liveIsNewer', () => {
  it('a bot or merge only rebuild: an older-head row analysed before the build does not win', () => {
    // The rebuild's head only adds bot commits, so window.to is unchanged; the row at the previous
    // head was analysed long after window.to but before the build.
    const snapshot = { ...sampleAnalysis('Octo', 'Repo', NEW_HEAD), builtAt: BUILT };
    expect(liveIsNewer(snapshot, row(OLD_HEAD, WINDOW_TO, '2026-11-18T12:00:00Z'))).toBe(false);
  });

  it('a live analysis made after the build at a different head wins', () => {
    const snapshot = { ...sampleAnalysis('Octo', 'Repo', NEW_HEAD), builtAt: BUILT };
    expect(liveIsNewer(snapshot, row(OLD_HEAD, WINDOW_TO + 5, '2026-11-25T12:00:00Z'))).toBe(true);
  });

  it('a row at the snapshot head never wins, even after the build', () => {
    const snapshot = { ...sampleAnalysis('Octo', 'Repo', NEW_HEAD), builtAt: BUILT };
    expect(liveIsNewer(snapshot, row(NEW_HEAD, WINDOW_TO, '2026-11-25T12:00:00Z'))).toBe(false);
  });

  it('a row with an earlier window.to never wins, even after the build', () => {
    const snapshot = { ...sampleAnalysis('Octo', 'Repo', NEW_HEAD), builtAt: BUILT };
    expect(liveIsNewer(snapshot, row(OLD_HEAD, WINDOW_TO - 1, '2026-11-25T12:00:00Z'))).toBe(false);
  });

  it('analysed at the very build instant does not win (strictly after)', () => {
    const snapshot = { ...sampleAnalysis('Octo', 'Repo', NEW_HEAD), builtAt: BUILT };
    expect(liveIsNewer(snapshot, row(OLD_HEAD, WINDOW_TO, BUILT))).toBe(false);
  });

  it('without builtAt it falls back to window.to', () => {
    const snapshot = sampleAnalysis('Octo', 'Repo', NEW_HEAD);
    expect(liveIsNewer(snapshot, row(OLD_HEAD, WINDOW_TO, '2024-03-09T15:59:59Z'))).toBe(false);
    expect(liveIsNewer(snapshot, row(OLD_HEAD, WINDOW_TO, '2024-03-09T16:00:01Z'))).toBe(true);
  });

  it('an unparseable builtAt falls back to window.to', () => {
    // Defensive branch only: the schema rejects a malformed builtAt, so a parsed snapshot never has one.
    const snapshot = { ...sampleAnalysis('Octo', 'Repo', NEW_HEAD), builtAt: 'not a date' };
    expect(liveIsNewer(snapshot, row(OLD_HEAD, WINDOW_TO, '2026-11-18T12:00:00Z'))).toBe(true);
  });

  it('an invalid analysedAt never wins', () => {
    const snapshot = { ...sampleAnalysis('Octo', 'Repo', NEW_HEAD), builtAt: BUILT };
    expect(
      liveIsNewer(snapshot, { ...row(OLD_HEAD, WINDOW_TO, BUILT), analysedAt: new Date(NaN) }),
    ).toBe(false);
  });
});
