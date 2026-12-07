'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { canUseWebGL } from '@/lib/a11y';
import type { Analysis } from '@/lib/analysis/types';
import { cityLayout } from '@/lib/layout/city';
import { arcsFor } from '@/lib/render/arcs';
import {
  COLD,
  COLOUR_MODES,
  buildColourContext,
  colourFor,
  type ColourMode,
} from '@/lib/render/colours';
import { districtBadges } from '@/lib/render/legend';
import { districtTooltip, formatDay, shortSha, treemapTooltip } from '@/lib/viewer/model';
import { CityCanvas, type CityCanvasHandle, type CityHit } from './CityCanvas';
import { districtFileCounts } from '@/lib/render/labels';
import { DetailsPanel } from './DetailsPanel';
import { FolderList } from './FolderList';
import { Legend } from './Legend';
import { ReanalyseStrip } from './ReanalyseStrip';
import { CopyLink } from './CopyLink';
import { ReportCard } from './ReportCard';
import { SearchBox } from './SearchBox';
import { ThinHistoryNote } from './ThinHistoryNote';
import { TreemapView } from './TreemapView';
import s from './viewer.module.css';
import st from './states.module.css';

export interface ViewerProps {
  analysis: Analysis;
  source: 'gallery' | 'live';
  /** ISO timestamp of the stored row; null for a gallery analysis (the window end is shown instead). */
  analysedAt: string | null;
  /**
   * Turns on "Check for new commits" for unlocked visitors on a live analysis. `onDone` reloads the data
   * when a re-analysis finishes; `stale` says the reload still returned the previous analysis.
   */
  reanalyse?: { onDone: (jobId?: string) => void; stale: boolean; onReload: () => void };
}

const MODE_LABEL: Record<ColourMode, string> = {
  hotspot: 'Hotspot',
  churn: 'Churn',
  age: 'Age',
  bugfix: 'Bug-fix density',
  language: 'Language',
  ownership: 'Ownership',
};

type View = '3d' | '2d';

// Keep in step with the max-width in viewer.module.css: below it the panels are a bottom sheet.
const PHONE_QUERY = '(max-width: 760px)';

function subscribePhone(onChange: () => void) {
  if (typeof window.matchMedia !== 'function') return () => {};
  const mq = window.matchMedia(PHONE_QUERY);
  mq.addEventListener('change', onChange);
  return () => mq.removeEventListener('change', onChange);
}
const phoneNow = () =>
  typeof window.matchMedia === 'function' && window.matchMedia(PHONE_QUERY).matches;

const FOCUSABLE =
  'a[href], button:not(:disabled), summary, input, select, textarea, [tabindex]:not([tabindex="-1"])';

/** The viewer for one stored analysis: top bar, report card, canvas with legend and picker, details. */
export function Viewer({ analysis, analysedAt, reanalyse }: ViewerProps) {
  const { repo, window: win, files, districts, report, stats } = analysis;
  const [mode, setMode] = useState<ColourMode>('hotspot');
  const [view, setView] = useState<View>('3d');
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  // A report-card entry under the pointer or focus: outlined lightly in the city and the treemap.
  const [previewPath, setPreviewPath] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  // Folder list: `previewFolder` follows hover or focus, `chosenFolder` is the last click.
  const [previewFolder, setPreviewFolder] = useState<string | null>(null);
  const [chosenFolder, setChosenFolder] = useState<string | null>(null);
  // Checked once, up front: the viewer only renders in the browser (after the analysis loads).
  const [noWebGL, setNoWebGL] = useState(() => !canUseWebGL());
  const city = useRef<CityCanvasHandle>(null);
  const main = useRef<HTMLElement>(null);
  const sheetButton = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  // The sheet is a modal dialog only where it is a sheet; on wide screens the panels are plain sidebars.
  const phone = useSyncExternalStore(subscribePhone, phoneNow, () => false);
  const modal = phone && sheetOpen;

  // A route change lands on the main region, so keyboard and screen-reader users start in the content.
  useEffect(() => {
    main.current?.focus({ preventScroll: true });
  }, []);

  const byPath = useMemo(() => new Map(files.map((f) => [f.path, f] as const)), [files]);
  const paths = useMemo(() => files.map((f) => f.path), [files]);
  const ctx = useMemo(() => buildColourContext(files, win.to), [files, win.to]);
  const layout = useMemo(() => cityLayout(files), [files]);
  const badges = useMemo(() => districtBadges(districts), [districts]);
  const badgeByPath = useMemo(() => new Map(badges.map((b) => [b.path, b] as const)), [badges]);
  const badged = useMemo<ReadonlySet<string>>(() => new Set(badges.map((b) => b.path)), [badges]);

  const districtPaths = useMemo(() => districts.map((d) => d.path), [districts]);
  const folders = useMemo(() => {
    const counts = districtFileCounts(districtPaths, paths);
    return districtPaths.map((path) => ({ path, files: counts.get(path) ?? 0 }));
  }, [districtPaths, paths]);
  const highlightedFolder = previewFolder ?? chosenFolder;

  const chooseFolder = useCallback(
    (path: string) => {
      // A tap fires hover and focus first and nothing clears them: drop the preview so the tint follows the choice.
      setPreviewFolder(null);
      if (chosenFolder === path) {
        setChosenFolder(null);
        return;
      }
      setChosenFolder(path);
      // On phones the sheet would cover the district the camera flies to; focus follows it out.
      if (sheetOpen) {
        setSheetOpen(false);
        sheetButton.current?.focus();
      }
      if (view === '3d' && !noWebGL) city.current?.flyToDistrict(path);
    },
    [chosenFolder, view, noWebGL, sheetOpen],
  );

  const colourOf = useCallback(
    (path: string) => {
      const f = byPath.get(path);
      return f ? colourFor(mode, f, ctx) : COLD;
    },
    [byPath, mode, ctx],
  );
  // Escape closes the phone sheet wherever focus is (after a tap on the canvas it stays on <main>)
  // and hands focus back to the button that opens it. Escape in the search box belongs to the search
  // box (it closes its list), so it is ignored here.
  useEffect(() => {
    if (!sheetOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (e.target instanceof Element && e.target.closest('[role="combobox"]')) return;
      setSheetOpen(false);
      sheetButton.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sheetOpen]);

  // Escape deselects the file when nothing else wants the key: not in a field or the search box, and
  // not while the phone sheet is open (there Escape closes the sheet first).
  useEffect(() => {
    if (selectedPath === null || modal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (
        e.target instanceof Element &&
        e.target.closest('input, textarea, select, [role="combobox"]')
      )
        return;
      setSelectedPath(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedPath, modal]);

  // The Clear button unmounts with the selection, so focus goes to the canvas region, or stays in the
  // sheet when it is the open modal.
  const clearSelection = useCallback(() => {
    setSelectedPath(null);
    (modal ? sheet.current : main.current)?.focus({ preventScroll: true });
  }, [modal]);

  // Modal: focus moves in when the sheet opens. Closing hands it back to the trigger when it would
  // otherwise be lost (inside the now-inert sheet, or dropped to the page). If the layout went wide
  // with the sheet open, focus goes to <main>: the trigger is hidden there and cannot take it.
  const wasModal = useRef(false);
  useEffect(() => {
    if (modal && !wasModal.current) sheet.current?.focus({ preventScroll: true });
    if (!modal && wasModal.current) {
      const a = document.activeElement;
      if (a === document.body || sheet.current?.contains(a))
        (phone ? sheetButton.current : main.current)?.focus();
    }
    wasModal.current = modal;
  }, [modal, phone]);

  // Going wide with the sheet open closes it, so it does not reopen when the layout comes back.
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(PHONE_QUERY);
    const onChange = () => {
      if (!mq.matches) setSheetOpen(false);
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const closeSheet = () => {
    setSheetOpen(false);
    sheetButton.current?.focus();
  };

  // Tab stays inside the open sheet.
  const trapTab = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!modal || e.key !== 'Tab') return;
    // Rows inside a closed <details> cannot take focus; only its summary can.
    const items = [...e.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => {
      const d = el.closest('details');
      return !d || d.open || (el.tagName === 'SUMMARY' && el.parentElement === d);
    });
    const first = items[0];
    const last = items[items.length - 1];
    if (!first || !last) return;
    const a = document.activeElement;
    if (e.shiftKey && (a === first || a === e.currentTarget)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && a === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const selectedFile = selectedPath === null ? null : (byPath.get(selectedPath) ?? null);
  // Arcs for the selected file only; none when nothing is selected.
  const arcs = useMemo(() => arcsFor(selectedFile, layout), [selectedFile, layout]);
  const colours = useMemo(() => layout.buildings.map((b) => colourOf(b.path)), [layout, colourOf]);

  const select = useCallback((path: string) => {
    setPreviewPath(null); // a tap fires hover first and nothing clears it
    setSelectedPath(path);
    setSheetOpen(true); // On phones the details live in the sheet; show them.
    city.current?.flyToPath(path);
  }, []);

  const onCitySelect = useCallback((hit: CityHit | null) => {
    if (hit === null) {
      setSelectedPath(null);
      setSheetOpen(false);
    } else if (hit.kind === 'building') {
      setSelectedPath(hit.path);
      setSheetOpen(true);
    }
  }, []);

  const cityTooltip = useCallback(
    (hit: CityHit) => {
      if (hit.kind === 'district') {
        const badge = badgeByPath.get(hit.path);
        return badge ? districtTooltip(badge) : hit.path;
      }
      return hit.path;
    },
    [badgeByPath],
  );

  const treemapText = useCallback(
    (path: string) => treemapTooltip(path, badgeByPath),
    [badgeByPath],
  );

  const day = analysedAt ? analysedAt.slice(0, 10) : formatDay(win.to);
  const effectiveView: View = noWebGL ? '2d' : view;

  return (
    <div className={`${s.shell} fade`}>
      <header className={s.bar}>
        <Link href="/" className={s.brand}>
          Codebase City
        </Link>
        <h1 className={s.repo} title={`${repo.owner}/${repo.name}`}>
          {`${repo.owner}/${repo.name}`}
        </h1>
        <span className={s.analysed}>{`analysed on ${day} at ${shortSha(repo.headSha)}`}</span>
        <CopyLink className={s.copyBar} />
        <span className={s.spacer} />
        <div className={s.toggle} role="group" aria-label="View">
          <button
            type="button"
            aria-pressed={effectiveView === '3d'}
            disabled={noWebGL}
            title={noWebGL ? '3D needs WebGL, which this browser does not support' : undefined}
            onClick={() => setView('3d')}
          >
            3D
          </button>
          <button type="button" aria-pressed={effectiveView === '2d'} onClick={() => setView('2d')}>
            2D
          </button>
        </div>
        <SearchBox paths={paths} onSelect={select} />
      </header>

      {reanalyse ? (
        <ReanalyseStrip
          repo={`${repo.owner}/${repo.name}`}
          analysedAt={analysedAt}
          headSha={repo.headSha}
          onDone={reanalyse.onDone}
          stale={reanalyse.stale}
          onReload={reanalyse.onReload}
        />
      ) : null}

      <p className={st.sr} role="status" aria-live="polite">
        {selectedPath === null ? '' : `Selected ${selectedPath}`}
      </p>

      {/* Phones only (hidden by CSS elsewhere): a tap outside the sheet closes it. Not a control for
          keyboard or screen-reader users; they have Escape and the trigger. */}
      <div
        className={s.scrim}
        data-scrim
        data-open={sheetOpen}
        aria-hidden="true"
        onClick={() => setSheetOpen(false)}
      />
      <div className={s.panels} data-open={sheetOpen}>
        <button
          ref={sheetButton}
          type="button"
          className={s.sheetButton}
          aria-expanded={sheetOpen}
          onClick={() => setSheetOpen((o) => !o)}
        >
          Report card and details
          {/* One fixed label (aria-expanded says open or closed); the arrow is only for sighted users. */}
          <span aria-hidden="true">{sheetOpen ? ' ▾' : ' ▴'}</span>
        </button>
        <div
          ref={sheet}
          className={s.sheet}
          data-sheet
          data-open={sheetOpen}
          tabIndex={-1}
          role={modal ? 'dialog' : undefined}
          aria-modal={modal ? 'true' : undefined}
          aria-label={modal ? 'Report card and details' : undefined}
          // A closed sheet is out of the tab order and the accessibility tree (CSS visibility does the
          // same once its exit transition ends; inert acts at once).
          inert={phone && !sheetOpen}
          onKeyDown={trapTab}
        >
          {modal ? (
            <button
              type="button"
              className={s.sheetClose}
              aria-label="Close report and details"
              onClick={closeSheet}
            >
              Close
            </button>
          ) : null}
          <div className={s.asOf}>
            <span>{`Analysed on ${day} at ${shortSha(repo.headSha)}`}</span>
            <CopyLink />
          </div>
          <ReportCard
            report={report}
            selectedPath={selectedPath}
            onSelect={select}
            onPreview={setPreviewPath}
          >
            <FolderList
              folders={folders}
              chosenPath={chosenFolder}
              onPreview={setPreviewFolder}
              onChoose={chooseFolder}
            />
          </ReportCard>
          <DetailsPanel
            file={selectedFile}
            selectedPath={selectedPath}
            repo={repo}
            headSha={repo.headSha}
            now={win.to}
            onClear={clearSelection}
          />
        </div>
      </div>

      <main id="main" ref={main} tabIndex={-1} className={s.canvas}>
        <div className={s.fill}>
          {effectiveView === '3d' ? (
            <CityCanvas
              ref={city}
              layout={layout}
              colours={colours}
              selectedPath={selectedPath}
              previewPath={previewPath === selectedPath ? null : previewPath}
              arcs={arcs}
              badgedDistricts={badged}
              highlightedDistrict={highlightedFolder}
              onSelect={onCitySelect}
              tooltipText={cityTooltip}
              onError={() => setNoWebGL(true)}
            />
          ) : (
            <TreemapView
              files={files}
              colourOf={colourOf}
              selectedPath={selectedPath}
              previewPath={previewPath === selectedPath ? null : previewPath}
              badgedDistricts={badged}
              districtPaths={districtPaths}
              highlightedDistrict={highlightedFolder}
              tooltipText={treemapText}
              onSelect={(path) => {
                setSelectedPath(path);
                setSheetOpen(path !== null);
              }}
            />
          )}
        </div>
        {noWebGL ? (
          <p className={`${s.notice} appear`} role="status">
            3D needs WebGL, which this browser has turned off or does not support, so the 2D treemap
            is shown instead.
          </p>
        ) : null}
        <div className={s.overlay}>
          <label className={s.picker}>
            Colour by
            <select value={mode} onChange={(e) => setMode(e.target.value as ColourMode)}>
              {COLOUR_MODES.map((m) => (
                <option key={m} value={m}>
                  {MODE_LABEL[m]}
                </option>
              ))}
            </select>
          </label>
          <div className={s.stack}>
            <ThinHistoryNote thin={stats.thinHistory} mode={mode} commits={win.commits} />
            <Legend mode={mode} ctx={ctx} stats={stats} />
          </div>
        </div>
      </main>
    </div>
  );
}
