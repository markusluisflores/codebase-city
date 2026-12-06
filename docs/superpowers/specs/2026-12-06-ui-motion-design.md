# UI motion, states and feedback pass: design and plan

Date: 2026-12-06. Tier: Standard (UI only, no logic or API change). Source: Markus's request ("sections pop up out of nowhere", the search-hover bug) plus a code-only audit of 43 findings (numbers below, written `#n`, refer to that audit; it is kept outside the repo and the findings are restated here where they matter).

Scope: CSS modules and small component changes. The 3D scene is out of scope except pointer and keyboard parity (#22, #24). No animation library.

## Consistency audit result

- Dark only, 8 colour tokens in `app/globals.css`; `--accent` orange is the only highlight. No new colours.
- Radii: 6 px controls, 8 px panels, 10 px cards. Buttons: `.button` (solid) and `.secondaryButton` (outline), both `min-height: 44px`.
- No CSS file has a `transition`; the only keyframe is the `pulse` opacity animation. `app/globals.css` already zeroes animation and transition durations under `prefers-reduced-motion`.
- Status text reaches screen readers through live regions; they stay intact.
- Platform research (Linear, GitHub, Vercel dashboard, from general knowledge, not fresh lookups; ui-ux-pro-max rules agree): about 150 to 200 ms fade or short slide on enter, shorter on exit, skeleton or spinner past 300 ms, hover and focus states quiet, no layout-affecting property animated (see the motion rules below).

## Motion tokens

Defined once in `app/globals.css`:

| Token | Value | Use |
|---|---|---|
| `--dur-fast` | 120ms | hover, press |
| `--dur-base` | 200ms | appear, swap |
| `--dur-exit` | 140ms | exit |
| `--ease-out` | cubic-bezier(.2,.8,.2,1) | enter |

Rules: layout-affecting properties (width, height, margin, top/left) are never animated; transitions may use `opacity` and `transform`, plus the paint-only `color`, `background-color` and `border-color` for hover and state changes; the existing `pulse` loading keyframe (1.4 s, opacity only) is exempt from the token-duration rule by name; nothing above the WebGL canvas changes height during an animation; every motion rule must be neutralised by the existing reduced-motion block (add `transition-delay: 0s !important` there, audit #35); animations are interruptible and never block input. Exit motion only exists for elements that stay mounted (the phone sheet); a conditionally unmounted element gets an enter animation only, because an exit would need unmount-delay state this pass does not add.

## Mockups

Appear pattern (Q1 A): the row is reserved, the content fades in and rises 6 px.

```
before:  [Analyse field]            after:  [Analyse field]
         (nothing, then a jump)             ░░░░ reserved row ░░░░   -> content fades in (200ms, 6px rise)
         [canvas resizes]                   [canvas never resizes]
```

Analyse button while starting (Q3 A):

```
[ owner/repo________ ]  [ (spinner) Analysing... ]      then the phase list fades in below
```

Search list (#1, #13, #14):

```
[ search files...      ]
 +-----------------------+
 | src/a.ts              |   <- row under the mouse takes the highlight (onMouseMove sets active)
 | src/b.ts  <- active   |   <- active row scrolls into view; list max-height 50dvh, scrolls
 +-----------------------+
```

## Decisions

| Question | Chosen | Why | Tradeoff accepted |
|---|---|---|---|
| Q1 how a section appears | A: reserve the space, fade in with a 6 px rise | The canvas never resizes during an animation (#2). For a locked visitor the strip row is reserved only while the session is `unknown`, then collapses once, unanimated, when it resolves to locked: one resize, as today | Some empty reserved space before content; one un-animated canvas resize for locked visitors |
| Q2 scope | 1: motion, hover/active/focus, loading feedback, plus the three phone fixes (touch size, bottom-sheet slide, tap-outside close) | Covers the request, the search-hover bug (#13), dead-click feel (#26) and the phone sheet (#6, #20, #37) | Items below stay for later |
| Q3 busy button | A: "Analysing..." label with a spinner, then the phase list fades in | Visible feedback within 100 ms; matches the existing button style | A small spinner element to add |
| Q4 delivery | B: two PRs | The phone-sheet work is the riskiest and reviews better alone | Two review cycles |

Rejected and kept visible: Q1 B (height expand: smooth but resizes the canvas), Q2 option 2 (leaves the phone problems) and option 3 (all 43 findings: scope creep, budget), Q3 B (indeterminate bar: more new UI), Q4 A (one large PR).

Deferred (not in this pass): #7 tooltip fade, #9 details animation, #21 hover previews in the report card, #22 and #23 canvas cursor and tooltip clamping, #25 gallery card lift, #29 empty-gallery wording, #33/#34 copy-link and toasts (#12), #36 camera flight check, #39 focus after retry, #41 report-card scroll, #43 truncated-text title. Pulled in because they sit in files this pass already touches: #40 (PR 2 task 3) and #42 (PR 1 task 8). Item #24 (Escape and a Clear button for deselect) is deferred unless it falls out of the phone work.

## PR 1: motion, states, loading feedback (branch `feat/ui-motion`)

Every UI task must invoke the `frontend-design` skill before writing components. Tests: Vitest for logic and DOM behaviour; motion itself is verified by reading CSS and by the reduced-motion rule, since the 3D canvas cannot be drawn in the test browser.

1. Tokens and the shared `.appear` class (fade plus rise, `--dur-base`) in `app/globals.css`; add `transition-delay: 0s !important` to the reduced-motion block. Test: a CSS-text test that every `transition` in the CSS modules uses a token duration, never lists a layout-affecting property, and that the only `@keyframes` is `pulse` (guards the rule).
2. Reserve the ReanalyseStrip row while the session is `unknown` and fade its parts in: strip, cost box, password field, error, stale notice (#2, #3). Unlocked visitors keep the row; locked visitors lose it once, unanimated, when the session resolves (the strip returns null for them). Test: the row renders while the session is unknown, and for an unlocked session after it resolves.
3. AnalyseGate: placeholder of the same height while the session is `unknown`; fade the panel and form swap (#5, #32). Test: the placeholder renders while `unknown`, and the locked button and form never both render.
4. AnalyseForm and AnalyseProgress: "Analysing..." with spinner while `starting` and `running` (#26); phase list fades in; step glyph and weight transition `color` (#4); `aria-live="polite"` on "N analyses left" (#31); `cursor: not-allowed` when disabled only because the field is empty (#18). Existing live-region text unchanged; the spinner is `aria-hidden`. Tests: the busy label and `aria-hidden` spinner render in `starting`; the phase list renders in `running`.
5. UnlockPanel "Checking..." label (#27); ReanalyseStrip busy label and spinner, auto-clearing success line (#28). Tests: the busy label while the request is pending; the success line clears after its timeout (fake timers).
6. SearchBox: `onMouseMove` sets the active row, highlight rule, list `max-height: 50dvh`, `scrollIntoView({ block: 'nearest' })` on the active row, list fade (#1, #13, #14); one persistent live region that replaces the existing "No files match" `role="status"` and announces the result count or "No files match" (#30). Tests: mouse move changes the active option; arrow keys still work; the live region text; `scrollIntoView` is stubbed in jsdom (it does not implement it).
7. Shared interaction states (CSS only; verified by the guard test and by reading the diff): hover and `:active` for `.button`, `.secondaryButton`, `.lockButton`, `.linkButton`, `.toggle button`, `.entry`, `.folderRow`, `.foldersSummary`, `.link`, `.brand`; `:disabled` style and `title` on the 3D toggle; focus ring no longer clipped by `.toggle` (#15, #16, #17, #19).
8. Thin-history note, `noWebGL` notice and legend: fade in, reserved space (#10); skeleton geometry matches the viewer shell and the viewer fades in (#11); details content crossfades on selection change (#8); `.repo` gets `min-width: 0` and ellipsis with a `title` (#42). Tests: the class names that carry the motion are present on the entering elements; the `title` on `.repo`.

## PR 2: phone bottom sheet and touch targets (branch `feat/ui-phone-sheet`)

1. Touch targets: `min-height: 44px` for `.entry`, `.folderRow`, the toggle, select, search, `.link` and `.foldersSummary` inside the `max-width: 760px` block (#20).
2. Bottom sheet: the trigger button (`.sheetButton`) is currently a child of `.panels` (`Viewer.tsx`), so translating `.panels` would move it; the report card and details are wrapped in a new inner sheet element and the button stays outside it. That inner element gets `transform: translateY(100%)` plus `visibility: hidden` when closed, and `translateY(0)` when open, replacing `display: none`; it slides in `--dur-base` and out in `--dur-exit`, with `visibility` switched after the exit transition ends (`transition: visibility 0s linear var(--dur-exit)` on close, no delay on open) (#6). The two nested 30dvh scrollers become one scroller, with `env(safe-area-inset-bottom)` padding (#38). Test: the closed sheet has `visibility: hidden` semantics (not focusable) and the trigger stays visible.
3. Tap-outside close with a scrim (40 to 60 percent black), close on deselect, `role="dialog"` with `aria-modal="true"`, focus moved in on open, trapped while open and restored to the trigger on close; the window-level Escape handler ignores Escape that comes from the search input, and the search box handles its own Escape (closes the list only) (#37, #40). Test: open, scrim click and deselect close the sheet; focus returns to the trigger; Escape in the search box with the list open leaves the sheet open.

## Review, lanes and verification

- This docs PR (Routine, Light lane): one fresh Sonnet round, each fix re-checked by the resumed reviewer, 0 open BLOCKERs; merged by Markus before PR 1 starts.
- PRs 1 and 2 (Standard tier, Full lane): two fresh rounds, findings re-checked by the resumed original reviewer. No auth, session or API change, so no security review is required; the unlock and password UI text changes are cosmetic.
- Hand checks owed by Markus after merge: keyboard, screen reader, a real phone, reduced-motion setting on, and frame rate with the 3D scene running. My browser pane cannot draw WebGL, so none of the motion over the canvas is verified by me.

## PR 3: sheet follow-ups (branch `feat/ui-sheet-polish`)

Three items the PR 2 reviewers deferred. All are phone-only; wide screens stay unchanged. Standard tier, Full lane, one implementation PR after this docs PR merges.

1. Close button. A visible button inside the open dialog sheet (`components/Viewer.tsx`, `components/viewer.module.css`) with `aria-label="Close report and details"`, a target of at least 44 px, and the first focusable element in the dialog. It closes the sheet and restores focus to the trigger `.sheetButton` exactly as the existing close paths do. It is rendered only while the sheet is modal (`phone && sheetOpen`), so it is absent on a wide layout. It stays in view while the sheet scrolls (`position: sticky` at the top of the sheet scroller, or outside the scroller). Styling goes through the `frontend-design` skill; no new keyframes.
2. `viewport-fit=cover`. `app/layout.tsx` exports `viewport = { viewportFit: 'cover' }` (default width and initial scale kept; zoom stays enabled), so `env(safe-area-inset-bottom)` returns a real value on iOS. Because content can then run under the notch in landscape, `app/globals.css` adds `padding-left: env(safe-area-inset-left)` and `padding-right: env(safe-area-inset-right)` on `body`. The phone `.panels` bar is `position: fixed; left: 0; right: 0`, so body padding does not move it; it gets the same two `env()` paddings in the phone block.
3. Breakpoint crossing. When the layout crosses the 760 px breakpoint while the sheet is open, the sheet closes (phone to wide) and `sheetOpen` is reset, instead of leaving it to reopen when the user returns. The trigger `.sheetButton` is `display: none` on a wide layout and cannot take focus, so focus goes to `<main>` (it has `tabIndex={-1}`) when it would otherwise be lost (on `body` or inside the sheet). The existing modal-exit effect in `Viewer.tsx`, which focuses the trigger, is changed to fall back to `<main>` when the trigger is not visible. The detection uses the matchMedia subscription the sheet already uses. Out of scope: a selection made on a wide layout still sets `sheetOpen`, so shrinking to a phone can open the sheet; item 3 clears `sheetOpen` on phone to wide, and that covers the case where the sheet was open when the user left the phone layout.

### Decisions (PR 3)

| Question | Chosen | Why | Tradeoff accepted |
|---|---|---|---|
| Q5 how a touch screen-reader user leaves the sheet | A visible Close button inside the dialog | Scrim tap and Escape are not reachable for touch screen-reader users; the dialog needs an in-dialog exit | One more control in the sheet; its 44 px height takes a little room |
| Q6 bottom padding on iOS | `viewport-fit=cover` plus side safe-area padding on `body` | `env(safe-area-inset-bottom)` is 0 without `cover`, so the PR 2 bottom padding does nothing on iOS | A site-wide change, but visible only in landscape on notched phones |
| Q7 sheet open while the breakpoint is crossed | Close the sheet, reset `sheetOpen` and focus `<main>` (the trigger is hidden on wide) | Focus never sits on `body`, and the sheet does not reopen by surprise on return | The sheet closes if the user rotates; the alternative, preserving the open state, was rejected |

### Tests (PR 3)

- Close button: renders inside the open dialog as the first focusable element with the `aria-label`; a click closes the sheet and focus returns to `.sheetButton`; it is absent or hidden on a wide layout; a CSS-text test that its rule has `min-height` of at least 44 px.
- Viewport: a test for the exported `viewport` object (`viewportFit: 'cover'`, no `userScalable` or `maximumScale`), importing `app/layout.tsx` with `next/font/google` mocked (Vitest runs in `node`, where the font import throws), or, if that proves awkward, exporting `viewport` from a font-free module and re-exporting it from the layout; a CSS-text test for the `env(safe-area-inset-left/right)` padding on `body`.
- Breakpoint: with `matchMedia` mocked (jsdom has none), firing a change to wide while the sheet is open closes it, clears `sheetOpen` and focuses `<main>` (jsdom does not apply CSS modules, so the test asserts the target, and the hidden-trigger reason is covered by a CSS-text test that `.sheetButton` is `display: none` outside the phone block); a change while closed leaves focus alone; the listener is removed on unmount. Existing sheet, live-region and motion guard tests keep passing.

### Review (PR 3)

- This docs PR (Routine, Light lane): one fresh Sonnet round, each fix re-checked by the resumed reviewer.
- The implementation PR: Standard tier, Full lane, two fresh Sonnet rounds. No auth, session or API change.
- Hand checks owed by Markus: a real phone (sheet and Close button), landscape on a notched iPhone (side padding on every page), VoiceOver and TalkBack closing the sheet.
