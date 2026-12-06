# UI motion, states and feedback pass: design and plan

Date: 2026-12-06. Tier: Standard (UI only, no logic or API change). Source: Markus's request ("sections pop up out of nowhere", the search-hover bug) plus a code-only audit of 43 findings (numbers below, written `#n`, refer to that audit; it is kept outside the repo and the findings are restated here where they matter).

Scope: CSS modules and small component changes. The 3D scene is out of scope except pointer and keyboard parity (#22, #24). No animation library.

## Consistency audit result

- Dark only, 8 colour tokens in `app/globals.css`; `--accent` orange is the only highlight. No new colours.
- Radii: 6 px controls, 8 px panels, 10 px cards. Buttons: `.button` (solid) and `.secondaryButton` (outline), both 44 px high.
- No CSS file has a `transition`; the only keyframe is the `pulse` opacity animation. `app/globals.css` already zeroes animation and transition durations under `prefers-reduced-motion`.
- Status text reaches screen readers through live regions; they stay intact.
- Platform research (Linear, GitHub, Vercel dashboard, from general knowledge, not fresh lookups; ui-ux-pro-max rules agree): about 150 to 200 ms fade or short slide on enter, shorter on exit, skeleton or spinner past 300 ms, hover and focus states quiet, only `opacity` and `transform` animated.

## Motion tokens

Defined once in `app/globals.css`:

| Token | Value | Use |
|---|---|---|
| `--dur-fast` | 120ms | hover, press |
| `--dur-base` | 200ms | appear, swap |
| `--dur-exit` | 140ms | exit |
| `--ease-out` | cubic-bezier(.2,.8,.2,1) | enter |

Rules: animate `opacity` and `transform` only; never animate height or width of anything that sits above the WebGL canvas; every motion rule must be neutralised by the existing reduced-motion block (add `transition-delay: 0s !important` there, audit #35); animations are interruptible and never block input.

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
| Q1 how a section appears | A: reserve the space, fade in with a 6 px rise | The WebGL canvas never resizes mid-animation (#2) | Some empty reserved space before content |
| Q2 scope | 1: motion, hover/active/focus, loading feedback, plus the three phone fixes (touch size, bottom-sheet slide, tap-outside close) | Covers the request, the search-hover bug (#13), dead-click feel (#26) and the phone sheet (#6, #20, #37) | Items below stay for later |
| Q3 busy button | A: "Analysing..." label with a spinner, then the phase list fades in | Visible feedback within 100 ms; matches the existing button style | A small spinner element to add |
| Q4 delivery | B: two PRs | The phone-sheet work is the riskiest and reviews better alone | Two review cycles |

Rejected and kept visible: Q1 B (height expand: smooth but resizes the canvas), Q2 option 2 (leaves the phone problems) and option 3 (all 43 findings: scope creep, budget), Q3 B (indeterminate bar: more new UI), Q4 A (one large PR).

Deferred (not in this pass): #9 details animation, #21 hover previews in the report card, #25 gallery card lift, #33/#34 copy-link and toasts (#12), #36 camera flight check, #40 to #43 minor polish. Item #24 (Escape and a Clear button for deselect) is deferred unless it falls out of the phone work.

## PR 1: motion, states, loading feedback (branch `feat/ui-motion`)

Every UI task must invoke the `frontend-design` skill before writing components. Tests: Vitest for logic and DOM behaviour; motion itself is verified by reading CSS and by the reduced-motion rule, since the 3D canvas cannot be drawn in the test browser.

1. Tokens and the shared `.appear` class (fade plus rise, `--dur-base`) in `app/globals.css`; add `transition-delay: 0s !important` to the reduced-motion block. Test: a CSS-text test that every `transition` or `animation` in the CSS modules uses a token duration and only `opacity` or `transform` (guards the rule).
2. Reserve the ReanalyseStrip row and fade its parts: strip, cost box, password field, error, stale notice (#2, #3). Test: the strip's row renders while the session is unknown.
3. AnalyseGate: placeholder of the same height while the session is `unknown`; fade the panel and form swap (#5, #32).
4. AnalyseForm and AnalyseProgress: "Analysing..." with spinner while `starting` and `running` (#26); phase list fades in; step glyph and weight transition `color` (#4); `aria-live="polite"` on "N analyses left" (#31); `cursor: not-allowed` when disabled only because the field is empty (#18). Existing live-region text unchanged.
5. UnlockPanel "Checking..." label (#27); ReanalyseStrip busy label and spinner, auto-clearing success line (#28).
6. SearchBox: `onMouseMove` sets the active row, highlight rule, list `max-height: 50dvh`, `scrollIntoView({ block: 'nearest' })` on the active row, list fade (#1, #13, #14); persistent live region announcing the result count (#30). Tests: mouse move changes the active option; arrow keys still work; the count is announced.
7. Shared interaction states: hover and `:active` for `.button`, `.secondaryButton`, `.lockButton`, `.linkButton`, `.toggle button`, `.entry`, `.folderRow`, `.foldersSummary`, `.link`, `.brand`; `:disabled` style and `title` on the 3D toggle; focus ring no longer clipped by `.toggle` (#15, #16, #17, #19).
8. Thin-history note, `noWebGL` notice and legend: fade in, reserved space (#10); skeleton geometry matches the viewer shell and the viewer fades in (#11); details content crossfades on selection change (#8); `.repo` gets `min-width: 0` and ellipsis with a `title` (#42).

## PR 2: phone bottom sheet and touch targets (branch `feat/ui-phone-sheet`)

1. Touch targets: `min-height: 44px` for `.entry`, `.folderRow`, the toggle, select, search, `.link` and `.foldersSummary` inside the `max-width: 760px` block (#20).
2. Bottom sheet: replace `display: none` with `transform: translateY` plus `visibility`, so it slides in `--dur-base` and out in `--dur-exit` (#6); one scroller and `env(safe-area-inset-bottom)` padding (#38).
3. Tap-outside close with a scrim (40 to 60 percent black), close on deselect, `role="dialog"` with focus moved in and restored on close; Escape in the search box no longer closes the sheet while the result list is open (#37, #40). Test: open, scrim click and deselect close the sheet; focus returns to the trigger.

## Review, lanes and verification

- This docs PR: Light lane, one fresh Sonnet review, merged by Markus before PR 1 starts.
- PRs 1 and 2: Standard tier, Full lane (two fresh rounds, findings re-checked by the resumed original reviewer). No auth, session or API change, so no security review is required; the unlock and password UI text changes are cosmetic.
- Hand checks owed by Markus after merge: keyboard, screen reader, a real phone, reduced-motion setting on, and frame rate with the 3D scene running. My browser pane cannot draw WebGL, so none of the motion over the canvas is verified by me.
