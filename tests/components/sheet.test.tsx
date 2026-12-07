// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useImperativeHandle } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CityCanvasProps } from '@/components/CityCanvas';
import { Viewer } from '@/components/Viewer';
import { viewerAnalysis } from '../helpers/viewerFixture';

vi.mock('@/lib/a11y', async (orig) => ({
  ...(await orig<typeof import('@/lib/a11y')>()),
  canUseWebGL: () => true,
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

let cityProps: CityCanvasProps | null = null;
vi.mock('@/components/CityCanvas', () => ({
  CityCanvas: (props: CityCanvasProps) => {
    cityProps = props;
    useImperativeHandle(props.ref, () => ({ flyToPath: vi.fn(), flyToDistrict: vi.fn() }), []);
    return <div data-testid="city" />;
  },
}));
vi.mock('@/components/TreemapView', () => ({ TreemapView: () => <div data-testid="treemap" /> }));

// A matchMedia whose answer can change, the way a rotation or a window resize changes it.
let phoneNow = true;
const mqListeners = new Set<() => void>();
function stubPhone(matches: boolean) {
  phoneNow = matches;
  mqListeners.clear();
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() {
      return phoneNow;
    },
    media: query,
    addEventListener: (_: string, fn: () => void) => mqListeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => {
      mqListeners.delete(fn);
    },
  }));
}
function crossBreakpoint(toPhone: boolean) {
  act(() => {
    phoneNow = toPhone;
    for (const fn of [...mqListeners]) fn();
  });
}

beforeEach(() => {
  cityProps = null;
  stubPhone(true);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const analysis = viewerAnalysis();
const trigger = () => screen.getByRole('button', { name: /report card and details/i });
const sheet = () => document.querySelector('[data-sheet]') as HTMLElement;

describe('phone bottom sheet', () => {
  it('keeps the trigger outside the sheet, so a closed sheet cannot hide it', () => {
    render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
    expect(sheet().contains(trigger())).toBe(false);
    expect(sheet().contains(screen.getByLabelText('Report card'))).toBe(true);
    expect(sheet().contains(screen.getByLabelText('File details'))).toBe(true);
  });

  it('a closed sheet is inert, so nothing in it can be focused or read', () => {
    render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
    expect(sheet().hasAttribute('inert')).toBe(true);
    expect(sheet().getAttribute('role')).toBeNull();
  });

  it('opens as a modal dialog, with focus moved inside', async () => {
    render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
    await userEvent.click(trigger());
    expect(sheet().hasAttribute('inert')).toBe(false);
    expect(sheet().getAttribute('role')).toBe('dialog');
    expect(sheet().getAttribute('aria-modal')).toBe('true');
    expect(sheet().getAttribute('aria-label')).toBeTruthy();
    expect(sheet().contains(document.activeElement)).toBe(true);
  });

  it('does not claim to be a dialog on a wide screen', async () => {
    stubPhone(false);
    render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
    await userEvent.click(trigger());
    expect(sheet().getAttribute('role')).toBeNull();
    expect(sheet().hasAttribute('inert')).toBe(false);
  });

  it('a scrim shows only while open, and a tap on it closes the sheet and returns focus', async () => {
    render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
    const scrim = document.querySelector('[data-scrim]') as HTMLElement;
    expect(scrim.getAttribute('data-open')).toBe('false');
    await userEvent.click(trigger());
    expect(scrim.getAttribute('data-open')).toBe('true');
    expect(scrim.getAttribute('aria-hidden')).toBe('true');
    await userEvent.click(scrim);
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger());
  });

  it('closes when the selection is cleared', async () => {
    render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
    act(() => cityProps?.onSelect?.({ kind: 'building', path: 'src/a.ts' }));
    expect(trigger().getAttribute('aria-expanded')).toBe('true');
    act(() => cityProps?.onSelect?.(null));
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
  });

  it('traps Tab inside the open sheet, skipping folder rows hidden in the closed details', async () => {
    render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
    await userEvent.click(trigger());
    const summary = sheet().querySelector('summary') as HTMLElement;
    const first = sheet().querySelector('button') as HTMLElement;
    // Nothing selected: the folders summary is the last thing that can take focus.
    summary.focus();
    await userEvent.tab();
    expect(document.activeElement).toBe(first);
    await userEvent.tab({ shift: true });
    expect(document.activeElement).toBe(summary);
  });

  it('includes folder rows once the details are open', async () => {
    render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
    await userEvent.click(trigger());
    const details = sheet().querySelector('details') as HTMLDetailsElement;
    details.open = true;
    const rows = details.querySelectorAll<HTMLElement>('button');
    rows[rows.length - 1]!.focus();
    await userEvent.tab();
    expect(document.activeElement).toBe(sheet().querySelector('button'));
  });

  it('Escape in the search box closes its list and leaves the sheet open', async () => {
    render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
    await userEvent.click(trigger());
    const box = screen.getByRole('combobox', { name: /search files/i });
    await userEvent.type(box, 'a');
    expect(screen.queryByRole('listbox')).not.toBeNull();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(trigger().getAttribute('aria-expanded')).toBe('true');
  });

  it('Clear selection inside the open sheet keeps focus in the sheet', async () => {
    render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
    act(() => cityProps?.onSelect?.({ kind: 'building', path: 'src/a.ts' }));
    await userEvent.click(screen.getByRole('button', { name: /clear selection/i }));
    expect(trigger().getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(sheet());
  });

  it('Escape elsewhere still closes the sheet and returns focus to the trigger', async () => {
    render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
    await userEvent.click(trigger());
    await userEvent.keyboard('{Escape}');
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger());
  });

  describe('Close button', () => {
    const closeButton = () => screen.queryByRole('button', { name: 'Close report and details' });

    it('is the first focusable element in the open dialog', async () => {
      render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
      await userEvent.click(trigger());
      const first = sheet().querySelector<HTMLElement>('button, a[href], summary, input')!;
      expect(first).toBe(closeButton());
      expect(sheet().contains(closeButton())).toBe(true);
    });

    it('closes the sheet and returns focus to the trigger', async () => {
      render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
      await userEvent.click(trigger());
      await userEvent.click(closeButton()!);
      expect(trigger().getAttribute('aria-expanded')).toBe('false');
      expect(sheet().hasAttribute('inert')).toBe(true);
      expect(document.activeElement).toBe(trigger());
    });

    it('is not rendered while the sheet is closed or on a wide screen', async () => {
      render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
      expect(closeButton()).toBeNull();
      cleanup();
      stubPhone(false);
      render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
      await userEvent.click(trigger());
      expect(closeButton()).toBeNull();
    });
  });

  describe('crossing the breakpoint with the sheet open', () => {
    it('closes the sheet and moves focus to <main>, because the trigger is hidden on wide', async () => {
      render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
      await userEvent.click(trigger());
      expect(sheet().contains(document.activeElement)).toBe(true);
      crossBreakpoint(false);
      expect(trigger().getAttribute('aria-expanded')).toBe('false');
      expect(sheet().getAttribute('role')).toBeNull();
      expect(document.activeElement).toBe(document.getElementById('main'));
    });

    it('does not reopen when the layout returns to a phone', async () => {
      render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
      await userEvent.click(trigger());
      crossBreakpoint(false);
      crossBreakpoint(true);
      expect(trigger().getAttribute('aria-expanded')).toBe('false');
      expect(sheet().getAttribute('role')).toBeNull();
      expect(sheet().hasAttribute('inert')).toBe(true);
    });

    it('leaves focus alone when the sheet is closed', async () => {
      render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
      const other = screen.getByRole('combobox', { name: /search files/i });
      other.focus();
      crossBreakpoint(false);
      expect(document.activeElement).toBe(other);
    });

    it('stops listening on unmount', () => {
      const { unmount } = render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
      expect(mqListeners.size).toBeGreaterThan(0);
      unmount();
      expect(mqListeners.size).toBe(0);
    });
  });
});
