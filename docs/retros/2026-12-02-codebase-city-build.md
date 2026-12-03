# Retro: Codebase City build, v1 and post-v1 (PRs 1 to 45)

**Date:** 2026-12-02  
**Type:** feature  
**Status:** pending

Sources: `docs/adr/`, `docs/spikes/2026-11-sandbox-spike.md`, the design spec and plan, `docs/project-reviewer.md`, `gh pr list --state merged`, the executor's notes folder (`executor-tracker.md` and the per-task `*-report.md` files, read as data) and the Codebase City entries in the workspace observation log. Where a number comes from a task report it is the report's, not re-measured here. No token or usage figures were recorded for the project, so none are given.

---

## What Went Right

- **The riskiest dependency was gated by a spike.** The Sandbox spike (Task 0) passed on 2026-11-14, before any ingestion code, and its results are in `docs/spikes/2026-11-sandbox-spike.md`. The same session measured the blobless-clone idea instead of trusting it: `git log --name-only` took 40 s on express, the `--no-renames` form 0.23 s. The hosting choice was written down as ADR-001 before moving on.
- **Review found real defects, and a second fresh reviewer found what the first and its re-checks missed.** PR 29 round 2 (a different fresh reviewer) raised a BLOCKER that round 1 and two resumed checks had missed: a home card with more than 300 rectangles failed its own schema, so a repo with many folders never listed. PR 30's one Opus pass raised a BLOCKER that the earlier rounds and the security-reviewer pass had not: `jobs.ip_key` was kept forever against the spec's one-hour retention. PR 37 round 2 (Opus) measured an older-head race on django and cargo. On the DB layer the resumed security check found a new issue introduced by a fix (a release that could fire twice).
- **The resumed re-check by the original reviewer worked as designed from PR 26 on.** Wherever a finding was acted on, the reports show a `resumed` marker from the same reviewer (PR 43 and PR 45 acted on none, so have a single fresh round), and the guard-readable marker format (`Round N - fresh|resumed - lane - model - BLOCKER new, open`) was in use throughout. The PR 33 Opus marker that had lost its `model:` field was corrected in place so the Opus-pass count stayed true.
- **Security-relevant decisions were made by the person who owns them and recorded.** The refund rule (refund only before the Sandbox exists; Markus, 2026-11-16), the one-day retention of per-IP hashes (2026-11-25), sharing one Neon database between Production and Preview (2026-11-19) and leaving svelte unstamped (2026-12-02) are each dated in the spec, the guide or the tracker, with the declined alternative.
- **The checks outside the review loop paid off.** The executor re-running the gates after Task 9 found `npm audit` failing on a nested zod that no review had flagged. The gitleaks regex written through a heredoc lost its backslashes and was caught only because it was tested with real staged files. The cross-spawn advisory that turned PR 37's CI red was traced to a new advisory, not to the PR, and fixed in its own PR 38 before PR 37 merged.
- **Spec and plan were synced to the shipped code in batches.** PRs 14, 34, 36, 41 and 45 are docs-only syncs on their own branches, so the design and plan describe what was built, including the deviations (luminance gap, in-scene arcs, ownership ranking).
- **The product shipped and held up.** Production was live on 2026-11-19 (PR 21); Markus's first-use feedback ("works well, likes it") produced the home gallery, district labels and unlock-first password flow (PRs 29, 31, 33), and after PR 27 he said the city "looks much better".

## What Went Wrong

- **Tests in the wrong unit hid the flat-cargo defect for two PRs (PR 26, PR 27).** PR 26 changed the height reference to the 98th percentile and its tests asserted heights in cell units. The layout's shared cell had collapsed to about 0.038 on a 110.6-unit floor (cause: a one-file district `tests/build-std` squeezed into a sliver about 79.6 x 0.006), so cargo stayed flat. The executor had told Markus the redeploy would fix it; Markus saw it unchanged on the live site. It was found only when the executor measured the layout output in world units. Root cause: the gate that was missed is "assert on the quantity the viewer sees"; the contributing factor is that no automated check or browser pane could draw the scene (below). The 200-step shrink guard was never reached, so nothing flagged the 31-step loop.
- **The Light lane would have missed what the Full lane caught.** The two BLOCKERs above (PR 29 round 2, PR 30 round 3) were found by a second fresh reviewer and by one Opus pass. In the other direction, PR 28 and the docs PRs met the Light rule with one fresh round, which fit docs. Cost followed: PR 29 took four fresh or resumed rounds plus three fixer subagents, PR 30 five rounds plus a security-reviewer and `/security-review`.
- **Parallel PRs briefed with "disjoint files" still conflicted.** PR 29 and PR 30 both appended to `db/schema.sql`, and PR 30 edited `lib/api/analyze.ts`; after PR 29 merged, PR 30 showed CONFLICTING. It was resolved by merging main in and having the same reviewer re-check the resolution (Round 5 resumed). PR 29's `revalidatePath('/')` follow-up had to wait for PR 30 for the same reason and became PR 32.
- **The executor wrote the wrong session id into five briefs.** The id given in the executor's own start prompt was the session that started it (Task 0), not its own. The design options and blockers sent there reached a finished session; the two design sessions asked Markus directly in their own panes instead, so he answered in two places.
- **Sessions ended turns "waiting on the reviewer" with nothing running.** Seen on the height-scaling session (a classifier delay left the dispatch undone: no markers, no report), on PR 39 and on PR 45. Each time a `SendMessage` to run the round in the foreground fixed it, and it was found only by checking session state, PR comments and the notes folder. Related: every task session produced 2 to 5 "finished a turn" notes before its real DONE, and late notes from merged sessions (PR 43, 44) looked like open work.
- **Two process slips with a stated gate.** Task 10 fixed a BLOCKER with no resumed check (the tracker left it to the whole-branch review to verify); Tasks 15b and 16 describe the author re-running lint and tests as the "resumed check", which is weaker. PR 44 was merged on Markus's word before its session sent DONE or wrote a report; the late DONE agreed, but the merge rested on less evidence than usual.
- **A stuck status check made merges unstable.** A status named "CodeQL" sat QUEUED for about 45 minutes on PRs 43 and 44 (`mergeStateStatus` UNSTABLE) while the CodeQL analysis job and the CI job had passed. The cause was not found; the merges needed Markus's explicit word.
- **Svelte outgrew the gallery cap and stayed unstamped.** The committed snapshot has 9,900 files and a rebuild fails `too_many_files` (cap 10,000), so PR 43 stamped six of seven snapshots and `npm run build:gallery` now fails on svelte until a decision (drop, swap or raise the cap). Markus chose to leave it. It is a permanent failure in a script, recorded so it is not rediscovered as a bug.
- **Nothing but the user could look at the picture.** No session's browser pane could render WebGL (software-rendered or hidden). PRs 26, 27 and 31 were verified by numbers and DOM only; district labels were checked on express alone, not cargo or django. The hand checks (keyboard, screen reader, real phone, frame rate on other hardware) and the demo GIF remain with Markus, and `?v=` CDN behaviour and an end-to-end real re-analysis were never run.
- **Scope outran the one-week budget.** The seed and design set "about one week of Claude Code time" as a hard limit, with v1 estimated at 5 to 6 days and FrontRow's overrun named as the thing to avoid. v1 was live on 2026-11-19, six days after the design on 2026-11-13. A further 20 PRs (26 to 45) merged between 2026-11-25 and 2026-12-02. Each was a user decision or a fix to something shipped, but there was no recorded decision that post-v1 work was outside the budget, so the week stopped being a limit without anyone saying so. Elapsed days are all the artifacts show; Claude time was not tallied.
- **Small recurring frictions.** `gh pr merge --delete-branch` fails to delete the local branch because a child's worktree holds it, so stale worktrees pile up; a stale `.next/types/validator.ts` made `npm run typecheck` look red after merging main; a Sonnet reviewer's claim that a commit was on main's history was false (a local-only branch) and had already reached a PR body.

## What We Can Improve

- **Assert on the viewer-visible quantity.** For layout, scale or colour changes, state the check in the unit a viewer sees (size against the floor, contrast against the page) and run it on real gallery repos before telling the user a visual fix works. Fixture-level tests in intermediate units are not evidence.
- **Give task sessions an executor-brief template** that fills "your executor id is X" from the executor's own id, says to run the reviewer round in the foreground and not to end a turn while one runs, says schema changes are append-only one line per change, and fixes the merge order of any PRs that share a file up front.
- **Choose the lane by tier before the first round, not after.** Full lane for Standard and Mandatory code (it caught the BLOCKERs), Light lane for docs; and a resumed re-check by the original reviewer for every acted-on finding, never the author's own re-run.
- **Fix or explain the stuck CodeQL status** (look for a default-setup against advanced-setup mismatch in the repo settings) so merges stop depending on an explicit override.
- **Decide svelte** so `npm run build:gallery` passes again: drop it, swap it, or raise the cap with a measured size check.
- **State at v1 ship whether post-v1 work is inside the budget.** If it is not, either name the extra time or stop; do not let a hard limit lapse silently.
- **Plan for visual verification a session cannot do.** List the views only a person can judge, ask for them in one batch, and keep them visible in the tracker until done.

## Action Items

| Item | Status |
|---|---|
| Fix cargo flat city: shared cell floor and extra weight for districts that cannot fit (PR 27) | Done |
| Pin cross-spawn to clear GHSA-ghv9-86vm-4v8m (PR 38) | Done |
| Sync spec and plan to shipped PRs 26 to 45 (PRs 34, 36, 41, 45) | Done |
| Update the interview guide with the retro and the PRs since 2026-11-25 (this PR) | Done |
| For visual changes, assert in the viewer-visible unit on real repos before promising a result | Pending |
| Executor brief template: own session id, foreground reviewer, append-only schema, merge order for shared files | Pending |
| Investigate and fix the stuck "CodeQL" status check (settings mismatch) | Pending |
| Decide svelte (drop, swap or raise the 10,000-file cap) so `npm run build:gallery` passes | Pending |
| Markus's owed checks: live test pass on production, demo GIF, Mermaid look in `docs/architecture.md`, keyboard, screen reader, phone, frame rate; also `?v=` CDN behaviour and one real re-analysis | Pending |
| At v1 ship, record whether post-v1 work is inside the time budget | Pending |
