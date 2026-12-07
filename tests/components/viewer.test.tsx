// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useImperativeHandle } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CityCanvasProps } from '@/components/CityCanvas';
import type { TreemapViewProps } from '@/components/TreemapView';
import { Viewer } from '@/components/Viewer';
import { ViewerLoader } from '@/components/ViewerLoader';
import { viewerAnalysis } from '../helpers/viewerFixture';

const webgl = vi.hoisted(() => ({ ok: true }));
vi.mock('@/lib/a11y', async (orig) => ({
  ...(await orig<typeof import('@/lib/a11y')>()),
  canUseWebGL: () => webgl.ok,
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const flyToPath = vi.fn();
const flyToDistrict = vi.fn();
let cityProps: CityCanvasProps | null = null;
let treemapProps: TreemapViewProps | null = null;

vi.mock('@/components/CityCanvas', () => ({
  CityCanvas: (props: CityCanvasProps) => {
    cityProps = props;
    useImperativeHandle(props.ref, () => ({ flyToPath, flyToDistrict }), []);
    return <div data-testid="city" />;
  },
}));
vi.mock('@/components/TreemapView', () => ({
  TreemapView: (props: TreemapViewProps) => {
    treemapProps = props;
    return <div data-testid="treemap" />;
  },
}));

beforeEach(() => {
  cityProps = null;
  treemapProps = null;
  flyToPath.mockClear();
  flyToDistrict.mockClear();
  webgl.ok = true;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const analysis = viewerAnalysis();

describe('Viewer', () => {
  it('shows "analysed on <date> at <sha>" for a stored row', () => {
    render(<Viewer analysis={analysis} source="live" analysedAt="2026-11-14T10:00:00.000Z" />);
    expect(
      within(screen.getByRole('banner')).getByText(/analysed on 2026-11-14 at bbbbbbb/i),
    ).toBeTruthy();
    expect(screen.getByText('octo/repo')).toBeTruthy();
  });

  it('falls back to the window end for a gallery analysis', () => {
    render(<Viewer analysis={analysis} source="gallery" analysedAt={null} />);
    expect(
      within(screen.getByRole('banner')).getByText(/analysed on 2024-03-09 at bbbbbbb/i),
    ).toBeTruthy();
  });

  it('gives the repo name a title and an ellipsis-safe element', () => {
    render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
    const h1 = screen.getByRole('heading', { level: 1 });
    expect(h1.getAttribute('title')).toBe('octo/repo');
  });

  it('carries the motion class on the viewer shell, the legend and the details content', () => {
    const { container } = render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
    expect(container.firstElementChild!.className).toContain('fade'); // opacity only: no transform on the 100dvh shell
    expect(screen.getByRole('region', { name: 'Legend' }).className).toContain('appear');
    expect(
      screen.getByRole('complementary', { name: 'File details' }).querySelector('.appear'),
    ).not.toBeNull();
  });

  it('fades the noWebGL notice in and explains the disabled 3D button', () => {
    webgl.ok = false;
    render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
    const notice = screen.getByText(/3D needs WebGL/i);
    expect(notice.className).toContain('appear');
    const three = screen.getByRole('button', { name: '3D' });
    expect(three).toHaveProperty('disabled', true);
    expect(three.getAttribute('title')).toMatch(/webgl/i);
  });

  it('remounts the details content when the selection changes, so it fades in again', async () => {
    render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
    const aside = screen.getByRole('complementary', { name: 'File details' });
    const before = aside.querySelector('.appear');
    await userEvent.type(screen.getByRole('combobox', { name: /search files/i }), 'readme');
    await userEvent.click(screen.getAllByRole('option')[0]!);
    expect(aside.querySelector('.appear')).not.toBe(before);
  });

  it('toggles between the 3D city and the 2D treemap', async () => {
    render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
    expect(screen.getByTestId('city')).toBeTruthy();
    expect(screen.queryByTestId('treemap')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: '2D' }));
    expect(screen.getByTestId('treemap')).toBeTruthy();
    expect(screen.queryByTestId('city')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: '3D' }));
    expect(screen.getByTestId('city')).toBeTruthy();
  });

  it('search selects a building and shows its details', async () => {
    render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
    await userEvent.type(screen.getByRole('combobox', { name: /search files/i }), 'readme');
    await userEvent.click(screen.getByRole('option', { name: /docs\/readme\.md/ }));
    expect(cityProps?.selectedPath).toBe('docs/readme.md');
    expect(flyToPath).toHaveBeenCalledWith('docs/readme.md');
    expect(screen.getByRole('complementary', { name: /file details/i }).textContent).toContain(
      'docs/readme.md',
    );
  });

  it('a report-card click flies the camera to that file', async () => {
    render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
    const card = screen.getByRole('complementary', { name: /report card/i });
    await userEvent.click(card.querySelector('button[data-path="src/b.ts"]') as HTMLButtonElement);
    expect(flyToPath).toHaveBeenCalledWith('src/b.ts');
    expect(cityProps?.selectedPath).toBe('src/b.ts');
  });

  it('selecting a building in the canvas updates details; empty ground clears it', () => {
    render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
    act(() => cityProps?.onSelect?.({ kind: 'building', path: 'src/a.ts' }));
    expect(screen.getByRole('link', { name: /GitHub/ }).getAttribute('href')).toContain(
      `/blob/${'b'.repeat(40)}/src/a.ts`,
    );
    act(() => cityProps?.onSelect?.(null));
    expect(screen.getByText(/select a file/i)).toBeTruthy();
  });

  it('flagged district tooltip reads single owner: <name> (<share>%); unflagged shows none', () => {
    render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
    expect(cityProps?.tooltipText?.({ kind: 'district', path: 'src' })).toBe(
      'single owner: Ada Lovelace (86%)',
    );
    const plain = cityProps?.tooltipText?.({ kind: 'district', path: 'docs' }) ?? '';
    expect(plain).not.toMatch(/single owner/);
    expect([...(cityProps?.badgedDistricts ?? [])]).toEqual(['src']);
  });

  it('changes the colour mode and the legend with the picker', async () => {
    render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
    const before = cityProps?.colours;
    await userEvent.selectOptions(screen.getByLabelText(/colour by/i), 'age');
    expect(cityProps?.colours).not.toBe(before);
    expect(screen.getByText('30 days or less')).toBeTruthy();
  });

  it('keeps the colour array parallel to the buildings', () => {
    render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
    expect(cityProps?.colours).toHaveLength(cityProps?.layout.buildings.length ?? -1);
  });

  it('has the landmarks', () => {
    render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
    expect(screen.getByRole('banner')).toBeTruthy();
    expect(screen.getByRole('main')).toBeTruthy();
    expect(screen.getAllByRole('complementary')).toHaveLength(2);
  });

  it('passes treemap props in 2D mode', async () => {
    render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
    await userEvent.click(screen.getByRole('button', { name: '2D' }));
    expect(treemapProps?.files).toHaveLength(4);
    expect(treemapProps?.colourOf('src/a.ts')).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it('2D tooltip keeps the file path and adds the single-owner district line', async () => {
    render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
    await userEvent.click(screen.getByRole('button', { name: '2D' }));
    expect([...(treemapProps?.badgedDistricts ?? [])]).toEqual(['src']);
    expect(treemapProps?.tooltipText?.('src/a.ts')).toBe(
      'src/a.ts (single owner: Ada Lovelace (86%))',
    );
    expect(treemapProps?.tooltipText?.('docs/readme.md')).toBe('docs/readme.md');
  });
});

const srcRow = () => document.querySelector<HTMLElement>('[data-path="src"]')!;

describe('Viewer: folder list', () => {
  it('lists the districts with file counts, collapsed inside the report card', () => {
    render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
    const row = srcRow();
    expect(row.closest('details')?.open).toBe(false);
  });

  it('hover tints the district in 3D and clears on leave', async () => {
    render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
    const row = srcRow();
    await userEvent.hover(row);
    expect(cityProps?.highlightedDistrict).toBe('src');
    await userEvent.unhover(row);
    expect(cityProps?.highlightedDistrict).toBeNull();
    expect(flyToDistrict).not.toHaveBeenCalled();
  });

  it('click keeps the tint and flies the camera; a second click clears it', async () => {
    render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
    const row = srcRow();
    await userEvent.click(row);
    expect(flyToDistrict).toHaveBeenCalledWith('src');
    expect(row.getAttribute('aria-pressed')).toBe('true');
    await userEvent.unhover(row);
    expect(cityProps?.highlightedDistrict).toBe('src');
    await userEvent.click(row);
    // The pointer is still over the row (a tap never leaves): the tint must follow the choice, not the preview.
    expect(cityProps?.highlightedDistrict).toBeNull();
  });

  it('a click closes the phone sheet so it does not cover the district', async () => {
    render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
    await userEvent.click(screen.getByRole('button', { name: /report card and details/i }));
    await userEvent.click(srcRow());
    expect(
      screen
        .getByRole('button', { name: /report card and details/i })
        .getAttribute('aria-expanded'),
    ).toBe('false');
  });

  it('in 2D the treemap gets the paths and the tint, and a click does not fly', async () => {
    render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
    await userEvent.click(screen.getByRole('button', { name: '2D' }));
    await userEvent.click(srcRow());
    expect(treemapProps?.districtPaths).toContain('src');
    expect(treemapProps?.highlightedDistrict).toBe('src');
    expect(flyToDistrict).not.toHaveBeenCalled();
  });
});

describe('ViewerLoader', () => {
  it('requests the lower-case route and renders the viewer when ready', async () => {
    const fetchMock = vi.fn<(url: string) => Promise<Response>>(() =>
      Promise.resolve(Response.json({ source: 'live', analysedAt: null, analysis })),
    );
    vi.stubGlobal('fetch', fetchMock);
    render(<ViewerLoader owner="Octo" repo="Repo" />);
    await waitFor(() => expect(screen.getByTestId('city')).toBeTruthy());
    expect(fetchMock.mock.calls[0]?.[0] as string).toBe('/api/analysis/octo/repo');
  });

  const readyFetch = (unlocked: boolean, analysedAt: () => string) => (url: string) =>
    Promise.resolve(
      url === '/api/session'
        ? Response.json(
            unlocked
              ? { unlocked: true, expiresAt: '2026-12-02T09:00:00.000Z' }
              : { unlocked: false },
          )
        : Response.json({ source: 'live', analysedAt: analysedAt(), analysis }),
    );

  it('shows "Check for new commits" under the bar to an unlocked visitor on a live analysis', async () => {
    vi.stubGlobal(
      'fetch',
      readyFetch(true, () => '2026-11-03T10:00:00.000Z'),
    );
    render(<ViewerLoader owner="octo" repo="repo" />);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Check for new commits' })).toBeTruthy(),
    );
  });

  it('shows no re-analyse control to a locked visitor', async () => {
    vi.stubGlobal(
      'fetch',
      readyFetch(false, () => '2026-11-03T10:00:00.000Z'),
    );
    render(<ViewerLoader owner="octo" repo="repo" />);
    await waitFor(() => expect(screen.getByTestId('city')).toBeTruthy());
    expect(screen.queryByRole('button', { name: 'Check for new commits' })).toBeNull();
  });

  it('says the copy may be stale when a re-analysis finished but the reload returned the old analysis', async () => {
    const JOB = '11111111-1111-4111-8111-111111111111';
    const base = readyFetch(true, () => '2026-11-03T10:00:00.000Z');
    vi.stubGlobal('fetch', (url: string) => {
      if (url === '/api/analyze') return Promise.resolve(Response.json({ status: 'job', id: JOB }));
      if (url === `/api/jobs/${JOB}`)
        return Promise.resolve(Response.json({ phase: 'done', errorCode: null, message: null }));
      return base(url);
    });
    render(<ViewerLoader owner="octo" repo="repo" />);
    await userEvent.click(await screen.findByRole('button', { name: 'Check for new commits' }));
    await userEvent.click(screen.getByRole('button', { name: 'Check and re-analyse' }));
    await waitFor(() => expect(screen.getByText(/may show the previous one/i)).toBeTruthy());
    expect(screen.getByRole('button', { name: 'Reload' })).toBeTruthy();
  });

  it('reloads with the finished job id as ?v=, after an ordinary first load without one', async () => {
    const JOB = '11111111-1111-4111-8111-111111111111';
    const analysisUrls: string[] = [];
    const base = readyFetch(true, () => '2026-11-03T10:00:00.000Z');
    vi.stubGlobal('fetch', (url: string) => {
      if (url.startsWith('/api/analysis/')) analysisUrls.push(url);
      if (url === '/api/analyze') return Promise.resolve(Response.json({ status: 'job', id: JOB }));
      if (url === `/api/jobs/${JOB}`)
        return Promise.resolve(Response.json({ phase: 'done', errorCode: null, message: null }));
      return base(url);
    });
    render(<ViewerLoader owner="octo" repo="repo" />);
    await userEvent.click(await screen.findByRole('button', { name: 'Check for new commits' }));
    await userEvent.click(screen.getByRole('button', { name: 'Check and re-analyse' }));
    await waitFor(() => expect(analysisUrls).toHaveLength(2));
    expect(analysisUrls).toEqual(['/api/analysis/octo/repo', `/api/analysis/octo/repo?v=${JOB}`]);
    // The old analysis came back anyway: the fallback note and Reload stay, and Reload keeps the version.
    await waitFor(() => expect(screen.getByText(/may show the previous one/i)).toBeTruthy());
    await userEvent.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(analysisUrls).toHaveLength(3));
    expect(analysisUrls[2]).toBe(`/api/analysis/octo/repo?v=${JOB}`);
  });

  it('shows no stale note when the reload returns a newer analysis', async () => {
    const JOB = '11111111-1111-4111-8111-111111111111';
    let stamp = '2026-11-03T10:00:00.000Z';
    const base = readyFetch(true, () => stamp);
    vi.stubGlobal('fetch', (url: string) => {
      if (url === '/api/analyze') return Promise.resolve(Response.json({ status: 'job', id: JOB }));
      if (url === `/api/jobs/${JOB}`) {
        stamp = '2026-11-25T10:00:00.000Z';
        return Promise.resolve(Response.json({ phase: 'done', errorCode: null, message: null }));
      }
      return base(url);
    });
    render(<ViewerLoader owner="octo" repo="repo" />);
    await userEvent.click(await screen.findByRole('button', { name: 'Check for new commits' }));
    await userEvent.click(screen.getByRole('button', { name: 'Check and re-analyse' }));
    await waitFor(() =>
      expect(within(screen.getByRole('banner')).getByText(/25 nov|2026-11-25/i)).toBeTruthy(),
    );
    expect(screen.queryByText(/may show the previous one/i)).toBeNull();
  });

  const curatedFetch =
    (unlocked: boolean, replaced: () => boolean = () => false) =>
    (url: string) =>
      Promise.resolve(
        url === '/api/session'
          ? Response.json(
              unlocked
                ? { unlocked: true, expiresAt: '2026-12-02T09:00:00.000Z' }
                : { unlocked: false },
            )
          : replaced()
            ? Response.json({ source: 'live', analysedAt: '2026-12-05T10:00:00.000Z', analysis })
            : Response.json({ source: 'gallery', analysedAt: null, analysis }),
      );

  it('shows "Check for new commits" to an unlocked visitor on a curated snapshot, and not to a locked one', async () => {
    vi.stubGlobal('fetch', curatedFetch(true));
    render(<ViewerLoader owner="octo" repo="repo" />);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Check for new commits' })).toBeTruthy(),
    );
    cleanup();
    vi.stubGlobal('fetch', curatedFetch(false));
    render(<ViewerLoader owner="octo" repo="repo" />);
    await waitFor(() => expect(screen.getByTestId('city')).toBeTruthy());
    expect(screen.queryByRole('button', { name: 'Check for new commits' })).toBeNull();
  });

  it('a curated snapshot: stale note when the reload still returns the snapshot, none once the live result arrives', async () => {
    const JOB = '11111111-1111-4111-8111-111111111111';
    let done = false;
    const base = curatedFetch(true, () => done);
    vi.stubGlobal('fetch', (url: string) => {
      if (url === '/api/analyze') return Promise.resolve(Response.json({ status: 'job', id: JOB }));
      if (url === `/api/jobs/${JOB}`)
        return Promise.resolve(Response.json({ phase: 'done', errorCode: null, message: null }));
      return base(url);
    });
    render(<ViewerLoader owner="octo" repo="repo" />);
    await userEvent.click(await screen.findByRole('button', { name: 'Check for new commits' }));
    await userEvent.click(screen.getByRole('button', { name: 'Check and re-analyse' }));
    await waitFor(() => expect(screen.getByText(/may show the previous one/i)).toBeTruthy());
    done = true; // the CDN copy has expired: Reload now returns the live row
    await userEvent.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByText(/may show the previous one/i)).toBeNull());
  });

  const notFoundFetch = (unlocked: boolean) => (url: string) =>
    Promise.resolve(
      url === '/api/session'
        ? Response.json(
            unlocked
              ? { unlocked: true, expiresAt: '2026-12-02T09:00:00.000Z' }
              : { unlocked: false },
          )
        : Response.json({ error: 'analysis_not_found', message: 'x' }, { status: 404 }),
    );

  it('shows a not-analysed state with a link home, asking only for the password when locked', async () => {
    vi.stubGlobal('fetch', notFoundFetch(false));
    render(<ViewerLoader owner="octo" repo="repo" />);
    await waitFor(() => expect(screen.getByText(/not analysed yet/i)).toBeTruthy());
    expect(screen.getByRole('link', { name: /gallery/i }).getAttribute('href')).toBe('/');
    // The repo is already known, so there is no repo field: one password field and one button.
    // The panel waits for the first status answer, so it is not there in the same tick as the heading.
    expect(await screen.findByLabelText(/demo password/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Unlock and analyse' })).toBeTruthy();
    expect(screen.queryByLabelText(/github repository/i)).toBeNull();
  });

  it('first analysis: after the job finishes the reload carries the job id and shows the viewer', async () => {
    const JOB = '22222222-2222-4222-8222-222222222222';
    const analysisUrls: string[] = [];
    let done = false;
    vi.stubGlobal('fetch', (url: string) => {
      if (url.startsWith('/api/analysis/')) {
        analysisUrls.push(url);
        return Promise.resolve(
          done
            ? Response.json({ source: 'live', analysedAt: '2026-11-25T10:00:00.000Z', analysis })
            : Response.json({ error: 'analysis_not_found', message: 'x' }, { status: 404 }),
        );
      }
      if (url === '/api/analyze') return Promise.resolve(Response.json({ status: 'job', id: JOB }));
      if (url === `/api/jobs/${JOB}`) {
        done = true;
        return Promise.resolve(Response.json({ phase: 'done', errorCode: null, message: null }));
      }
      return notFoundFetch(true)(url);
    });
    render(<ViewerLoader owner="octo" repo="repo" />);
    await userEvent.click(await screen.findByRole('button', { name: /analyse/i }));
    await waitFor(() => expect(screen.getByTestId('city')).toBeTruthy());
    expect(analysisUrls).toEqual(['/api/analysis/octo/repo', `/api/analysis/octo/repo?v=${JOB}`]);
  });

  it('Try again after an error with no finished job asks for the bare URL, never ?v=', async () => {
    const urls: string[] = [];
    vi.stubGlobal('fetch', (url: string) => {
      if (url.startsWith('/api/analysis/')) urls.push(url);
      return Promise.reject(new Error('offline'));
    });
    render(<ViewerLoader owner="octo" repo="repo" />);
    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(urls.length).toBeGreaterThanOrEqual(2));
    expect(urls.every((u) => u === '/api/analysis/octo/repo')).toBe(true);
  });

  it('offers the prefilled analyse form on a not-analysed repo when already unlocked', async () => {
    vi.stubGlobal('fetch', notFoundFetch(true));
    render(<ViewerLoader owner="octo" repo="repo" />);
    await waitFor(() =>
      expect((screen.getByLabelText(/github repository/i) as HTMLInputElement).value).toBe(
        'octo/repo',
      ),
    );
    expect(screen.queryByLabelText(/demo password/i)).toBeNull();
  });

  it('shows a loading status first, and an error message on failure', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
    render(<ViewerLoader owner="octo" repo="repo" />);
    expect(screen.getByRole('status')).toBeTruthy();
    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
  });
});

describe('Viewer: arcs, states and accessibility', () => {
  it('draws arcs for the selected file only, and none when nothing is selected', () => {
    render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
    expect(cityProps?.arcs).toEqual([]);
    act(() => cityProps?.onSelect?.({ kind: 'building', path: 'src/a.ts' }));
    expect(cityProps?.arcs).toHaveLength(1);
    expect(cityProps?.arcs?.[0]?.path).toBe('src/b.ts');
    // A file with no partners gets no arcs.
    act(() => cityProps?.onSelect?.({ kind: 'building', path: 'docs/old file #1.md' }));
    expect(cityProps?.arcs).toEqual([]);
    act(() => cityProps?.onSelect?.(null));
    expect(cityProps?.arcs).toEqual([]);
  });

  it('shows the thin-history note in every history-based mode, and not in language mode', async () => {
    render(
      <Viewer analysis={viewerAnalysis({ thinHistory: true })} source="live" analysedAt={null} />,
    );
    for (const mode of ['hotspot', 'churn', 'age', 'bugfix', 'ownership']) {
      await userEvent.selectOptions(screen.getByLabelText(/colour by/i), mode);
      expect(screen.getByText(/thin history/i)).toBeTruthy();
    }
    await userEvent.selectOptions(screen.getByLabelText(/colour by/i), 'language');
    expect(screen.queryByText(/thin history/i)).toBeNull();
  });

  it('has no thin-history note for a repo with enough commits', () => {
    render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
    expect(screen.queryByText(/thin history/i)).toBeNull();
  });

  it('without WebGL shows the 2D treemap and an explanation, and disables the 3D button', () => {
    webgl.ok = false;
    render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
    expect(screen.getByTestId('treemap')).toBeTruthy();
    expect(screen.queryByTestId('city')).toBeNull();
    expect(screen.getByText(/needs WebGL/i)).toBeTruthy();
    expect((screen.getByRole('button', { name: '3D' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('announces the selection politely', () => {
    render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
    act(() => cityProps?.onSelect?.({ kind: 'building', path: 'src/a.ts' }));
    expect(screen.getByText('Selected src/a.ts').getAttribute('aria-live')).toBe('polite');
  });

  it('Escape closes the details sheet and returns focus to its button', async () => {
    render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
    const button = screen.getByRole('button', { name: /report card and details/i });
    await userEvent.click(button); // opens
    expect(button.getAttribute('aria-expanded')).toBe('true');
    const entry = document.querySelector('button[data-path="src/a.ts"]') as HTMLButtonElement;
    entry.focus();
    await userEvent.keyboard('{Escape}');
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(button);
  });

  it('moves focus to the main region on mount, and has a heading hierarchy from h1', () => {
    render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
    expect(document.activeElement).toBe(screen.getByRole('main'));
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('main').id).toBe('main');
  });

  it('Escape closes the sheet even when focus is on the main region, not in the panels', async () => {
    render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
    const button = screen.getByRole('button', { name: /report card and details/i });
    await userEvent.click(button); // opens
    screen.getByRole('main').focus(); // as after tapping the canvas
    await userEvent.keyboard('{Escape}');
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(button);
  });

  it('selecting in the 2D view opens the details sheet', async () => {
    render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
    await userEvent.click(screen.getByRole('button', { name: '2D' }));
    const button = screen.getByRole('button', { name: /report card and details/i });
    expect(button.getAttribute('aria-expanded')).toBe('false');
    act(() => treemapProps?.onSelect?.('src/a.ts'));
    expect(button.getAttribute('aria-expanded')).toBe('true');
  });

  it('repo-derived strings render as text, never as elements', () => {
    const evil = '<img src=x onerror=alert(1)>';
    const base = viewerAnalysis();
    const hostile = {
      ...base,
      files: base.files.map((f, i) =>
        i === 0
          ? { ...f, path: evil, mainAuthor: evil, coChange: [{ path: evil, shared: 1, score: 1 }] }
          : f,
      ),
      report: { ...base.report, readFirst: [evil] },
    };
    const { container } = render(<Viewer analysis={hostile} source="live" analysedAt={null} />);
    act(() => cityProps?.onSelect?.({ kind: 'building', path: evil }));
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getAllByText(evil, { exact: false }).length).toBeGreaterThan(0);
  });

  it('a Clear selection button appears with a selection, clears it and moves focus to the canvas region', async () => {
    render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
    expect(screen.queryByRole('button', { name: /clear selection/i })).toBeNull();
    act(() => cityProps?.onSelect?.({ kind: 'building', path: 'src/a.ts' }));
    await userEvent.click(screen.getByRole('button', { name: /clear selection/i }));
    expect(screen.queryByRole('button', { name: /clear selection/i })).toBeNull();
    expect(screen.getByText(/select a file in the city/i)).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('main'));
  });

  it('Escape deselects the file, but not from the search box', async () => {
    render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
    act(() => cityProps?.onSelect?.({ kind: 'building', path: 'src/a.ts' }));
    await userEvent.click(document.querySelector('input[role="combobox"]')!);
    await userEvent.keyboard('{Escape}');
    expect(screen.getByRole('button', { name: /clear selection/i })).toBeTruthy();
    screen.getByRole('main').focus();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('button', { name: /clear selection/i })).toBeNull();
  });

  it('scrolls the matching report entry into view when a file is selected elsewhere', () => {
    const spy = vi.spyOn(Element.prototype, 'scrollIntoView');
    render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
    spy.mockClear();
    act(() => cityProps?.onSelect?.({ kind: 'building', path: 'src/a.ts' }));
    const entry = document.querySelector('button[data-path="src/a.ts"]');
    expect(spy.mock.contexts).toContain(entry);
    spy.mockRestore();
  });

  it('Details says the GitHub link opens a new tab, and the sheet button keeps one name', () => {
    render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
    act(() => cityProps?.onSelect?.({ kind: 'building', path: 'src/a.ts' }));
    const link = screen.getByText(/open on github/i).closest('a')!;
    expect(link.textContent).toContain('(opens in a new tab)');
    expect(link.getAttribute('target')).toBe('_blank');
    const trigger = screen.getByRole('button', { name: 'Report card and details' });
    // Selecting opens the sheet, and the name stays the same: aria-expanded carries the state.
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
  });

  it('Copy link copies the address without query or hash and says so, then clears the note', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
    await userEvent.click(
      within(screen.getByRole('banner')).getByRole('button', { name: 'Copy link' }),
    );
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}${window.location.pathname}`);
    expect(screen.getAllByText('Link copied').length).toBeGreaterThan(0);
    await act(async () => void (await vi.advanceTimersByTimeAsync(3000)));
    expect(screen.queryByText('Link copied')).toBeNull();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('Copy link says so when the browser refuses clipboard access', async () => {
    vi.stubGlobal('navigator', {
      ...navigator,
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error('no')) },
    });
    render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
    await userEvent.click(
      within(screen.getByRole('banner')).getByRole('button', { name: 'Copy link' }),
    );
    expect(screen.getAllByText('Could not copy the link').length).toBeGreaterThan(0);
    vi.unstubAllGlobals();
  });

  it('hovering a report-card entry previews it in 3D and in 2D, and clears on leave', async () => {
    render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
    const entry = document.querySelector('button[data-path="src/a.ts"]') as HTMLButtonElement;
    await userEvent.hover(entry);
    expect(cityProps?.previewPath).toBe('src/a.ts');
    await userEvent.unhover(entry);
    expect(cityProps?.previewPath).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: '2D' }));
    await userEvent.hover(entry);
    expect(treemapProps?.previewPath).toBe('src/a.ts');
  });

  it('the preview goes away when the entry is chosen, so it does not double the selection outline', async () => {
    render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
    const entry = document.querySelector('button[data-path="src/a.ts"]') as HTMLButtonElement;
    await userEvent.click(entry); // a click hovers first, then selects
    expect(cityProps?.selectedPath).toBe('src/a.ts');
    expect(cityProps?.previewPath).toBeNull();
  });

  it('hovering the entry that is already selected shows no preview', async () => {
    render(<Viewer analysis={analysis} source="live" analysedAt={null} />);
    act(() => cityProps?.onSelect?.({ kind: 'building', path: 'src/a.ts' }));
    const entry = document.querySelector('button[data-path="src/a.ts"]') as HTMLButtonElement;
    await userEvent.hover(entry);
    expect(cityProps?.selectedPath).toBe('src/a.ts');
    expect(cityProps?.previewPath).toBeNull();
  });
});
