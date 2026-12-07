# Codebase City: Interview Guide

**Last updated:** 2026-12-07
**Last plan covered:** `docs/superpowers/plans/2026-11-13-codebase-city.md`, Tasks 0 to 16, all merged (viewer PR 19 and PR 20, gallery and packaging PR 21), plus every post-launch PR through PR 45 (project-end capture, 2026-12-02): PR 26 (height scale), PR 27 (layout cell), PRs 29 to 33 (home gallery, per-IP limits, district labels, refresh, unlock-first password), PR 35 (lifted ramp), PRs 37, 39 and 40 (curated re-analyse, versioned reload, home groups) and PRs 42 to 44 (`builtAt`); then the 2026-12-04 to 2026-12-07 stretch, PRs 46 to 72: the cache windows (PRs 56, 63), the UI motion, states and phone-sheet pass (PRs 57 to 62) with its four follow-up PRs of deferred items (PRs 69 to 72), the Sandbox 5.1.0 upgrade (PR 55), the Dependabot and formatter-hook audit fixes (PRs 53, 54) and the svelte-for-preact swap (PRs 67, 68). The rest of PRs 28 to 72 are docs, deps or snapshot chores. Production runs commit f92a1e9 (PR 72, deployed 2026-12-07) at <https://codebase-city-spike.vercel.app>; main is the same commit. Sections 1 to 6 below were first written on 2026-11-18; entries 7 to 12 and the process and bug sections were added on 2026-11-25; entries 13 to 19 and the 2026-12-02 updates come from the retro, the executor notes and the PR reports; entries 20 to 22 and the 2026-12-07 updates come from the PR descriptions and the motion spec (`docs/superpowers/specs/2026-12-06-ui-motion-design.md`).

Everything here is drawn from the project's own artifacts: `docs/requirements-seed.md`, `docs/adr/ADR-001-host-on-vercel.md`, `docs/retros/2026-12-02-codebase-city-build.md`, the executor's per-task reports, and the 2026-11-13 design conversation. Claims from web sources are marked **verified** (read on the vendor's own page or measured by us), **secondary** (a blog or aggregator) or **unverified**. Re-check any of them before quoting a number in an interview.

---

## 1. What We Built

Paste a public GitHub repo URL and get a 3D city plus a 2D treemap of its files, coloured by hotspot, churn, age, bug-fix density, language and ownership, with co-change arcs for the selected file and a report card of files to read first. The honest value statement from the seed: real but modest, mainly for unfamiliar repos. It is a portfolio showcase.

**Built and measured (figures dated 2026-11-18 unless stated):**

* Live in production since 2026-11-19 on Vercel Hobby (see concept 7). Markus's live check afterwards: everything works; after PR 27 he said the city "looks much better" (executor notes).
* Seven gallery repos, pre-analysed to static JSON: express, vite, preact, django, cargo, vue core and the-fourth-official (preact replaced svelte when PR 67 merged on 2026-12-07; svelte had grown past the 10,000-file cap). `facebook/react` was chosen too but now redirects to `react/react` (the GitHub API answers 301, which the build treats as not found) and is about 1.15 GB (1,151,225 KB) on GitHub, over the 1,048,576 KB cap, so it was dropped, not substituted.
* Analysis size: the largest gallery file is `django/django` at 1,833,562 bytes (1.75 MiB, about 22% of the 8 MiB bound; the bound was owed a re-measure in Task 9). Others: cargo 0.89 MB, vite 0.86 MB, vue core 0.22 MB, preact 0.10 MB, express 0.06 MB, the-fourth-official 0.04 MB. So real repos near the 10,000-file cap stay well under the bound; only a dense synthetic case approaches it. Update 2026-12-02: svelte is now over the 10,000-file cap (the committed snapshot has 9,900 files; a rebuild fails `too_many_files`), so it is the one gallery snapshot without `builtAt` and `npm run build:gallery` fails on it until a decision (drop, swap or raise the cap); Markus chose to leave it unstamped. Resolved 2026-12-07 (PR 67 merge; the spec rows say 2026-12-06): svelte was swapped for preact. The other six snapshots were rebuilt with `builtAt` (PR 43), which `liveIsNewer` compares a live row's `analysedAt` against (PR 42, falling back to `window.to`); the home Featured card uses the same rule (PR 44), a curated card dated by the UTC day of `builtAt`.
* Rendering: 60 fps measured on a typical laptop with hardware acceleration (600 frames, p99 17 ms), auto-orbit, 5,000 buildings, hotspot colouring (Markus, one run, 2026-11-17).
* Load: on a local dev server, the former svelte analysis (2.68 MB, uncompressed, since removed from the gallery) is fetched in about 0.15 s and the viewer page is interactive in about 2 s from a cold navigation (software-rendered browser pane, dev mode); both 2D and 3D views load. Production load figures are not measured.
* Gate: with no cookie the gallery, viewer page and `/api/analysis/...` return 200; `POST /api/analyze` and `GET /api/jobs/...` return 401 (checked locally with fake secrets).
* Tests: 43 files, 824 tests as of 2026-11-18; 1,060 passing at PR 44 and PR 55, 1,134 at PR 72 per its report and 1,135 in 57 files recounted on 2026-12-07; a test fails if a gallery file has an out-of-date `schemaVersion`.
* Odd result worth knowing: the vite card shows "Image" as its top language (by bytes), a side effect of language-by-extension.

## Spec deviations (decided during the build)

| Spec said | Built | Why |
| --- | --- | --- |
| Luminance test: minimum adjacent gap 0.1 | 0.03 from 2026-11-17, plus a monotonic cold-to-hot check; 0.05 from 2026-11-26, plus a check that the dimmest stop of each ramp is at least 2:1 against the floor plate | The approved Night Ember ramp had adjacent gaps from 0.031 to 0.363; the lifted ramp (PR 35) has gaps from 0.059 to 0.241 |
| `ArcLayer.tsx` overlay for co-change arcs | Arcs drawn inside the Three.js scene (`lib/render/arcs.ts`) | An overlay needs per-frame projection of 3D points while orbiting; in-scene arcs follow the camera for free |
| Ownership mode ranks the top 8 authors by file-touches | Ranks by files an author mainly owns | Accepted by Markus on 2026-11-18 |
| A re-analyse option behind the password | Deferred for v1, then built in PR 33 as "Check for new commits" (live analyses, unlocked visitors), and extended to curated repos in PR 37 | When first deferred, a cached POST for a gallery repo or an unchanged head could not refresh anyway; Markus decided on it after first-use feedback |
| 2D district hover tooltip | Landed in PR 20 | Task 15a had documented it as a decision to skip; reversed as a small follow-up |

## Future improvements and known limits

Markus's first-use feedback on the PR 19 preview (2026-11-18, "works well, likes it") produced three of the items below (home gallery, district labels, password flow); as of 2026-11-26 all three are built and merged (PRs 29, 31 and 33). Re-analyse was a separate decision, deferred by Markus on 2026-11-18 and built in PR 33.

* Built since this list was written: re-analyse a cached repo ("Check for new commits", PR 33), live analyses in the home gallery (PR 29), district labels (PR 31), unlock-first password flow (PR 33), and per-IP limits on `POST /api/analyze` (PR 30; 20 lookups an hour, 5 new analyses a day per IP), which closed the old "GitHub calls happen before the quota check" gap. Since 2026-12-01: "Check for new commits" on curated repos with a newer live row overriding the snapshot (PR 37, concept 13), versioned reload `?v=<job id>` (PR 39, concept 14), home Featured and Recently analysed groups (PR 40, concept 16) and `builtAt` (PRs 42 to 44, concept 13). Since 2026-12-06: shorter cache windows (PR 56) and a client refresh after a finished job (PR 63, concept 21); the motion, states and phone-sheet pass with its follow-ups (PRs 58, 59, 62, 69 to 72, concept 20); Sandbox 5.1.0 (PR 55, concept 22).
* Owed to Markus and never verified by a session: live test pass on production, demo GIF, keyboard, screen reader, real phone and frame rate on other hardware, real CDN behaviour of `?v=`, and a real end-to-end re-analysis. No browser pane in any session could draw WebGL, so PRs 26, 27 and 31 were verified by numbers and DOM only (retro). Markus saw PRs 26 and 27 on the live site ("still flat", then "looks much better"); the 3D look of the PR 31 labels and the PR 35 lifted ramp is unseen by anyone and owed to him. The same holds for the 2026-12-06 and 2026-12-07 UI work: the phone sheet, its Close button, the notched-phone side padding, the motion feel, the preact city and the report-card hover outline (PR 72) were verified by tests and DOM only, and each PR says what its author could not verify (the canvas, a real phone, how a transition feels).
* svelte was over the 10,000-file cap and unstamped, so `npm run build:gallery` failed on it; Markus chose to swap it (PR 67 dates the choice 2026-12-07) for `preactjs/preact` (309 files) rather than raise the cap, and the svelte snapshot was removed.
* Probe that a spoofed `x-vercel-forwarded-for` header cannot defeat the login limit; the README still lists this as unverified after the deploy.
* Sandbox network policy was checked with `curl` only; a clone under the policy, and that other hosts are blocked, were not separately proven (README, executor notes). Sandbox CPU time per job is not measured, so the quota caps are estimates.
* Colour and accessibility: legend covers about 45% of a phone screen; two greys look alike under achromatopsia; the lifted cold end is still only 2.1:1 against the floor (concept 11). Hand checks still owed: real phone touch, screen reader, true OS reduced-motion, forced-colours.
* Heuristics, not truth: rename history splits (rename detection is off), bug-fix density is a regex over commit subjects, a 24-month window (README, known limitations).
* The `@types/node` major-version ignore rule is merged (PR 53). TypeScript 7 (Dependabot PR 9) is held open: `eslint-config-next` 16.5.0 declares `typescript` below 6.1.0 as a peer range. ESLint stays on 9.x while 10.x exists; the upgrade has not been tried.

## 2. Tech stack

| Layer | Choice | Status |
| ----- | ------ | ------ |
| Hosting | Vercel (ADR-001) | Decided 2026-11-13; production deployed 2026-11-19 on Hobby |
| Git analysis | Plain TypeScript module, run inside a Vercel Sandbox | Built (Tasks 3 to 9); Sandbox spike passed 2026-11-14 |
| Database / cache | Postgres via a Vercel Marketplace partner; Neon (see the note below the table) | Neon chosen as lowest-effort option, 2026-11-17 |
| Front end | Next.js with Three.js and a 2D treemap | Built (Tasks 13 to 15b, PR 19 and PR 20) |
| Access model | Public gallery of cached cities; adding a new repo is password-protected | Decided 2026-11-13 (Markus: "make it public, while the adding of repos password protected"); tier is Standard (confirmed by Markus 2026-11-13), with a security review on the ingestion boundary and the gate |

Neon: Postgres was the requirement; Neon was the lowest-effort Vercel Marketplace option and, being plain Postgres, is portable by changing DATABASE_URL; no written comparison against other providers.

---

## 3. Hosting: Vercel vs Railway

### Which build approach is Vercel? (A, B or C from the design discussion)

* **A:** web app plus a separate always-on worker with a queue (BullMQ, Redis).
* **B:** one deployable app that does the git work itself, no queue or separate worker.
* **C:** client-only, GitHub API from the browser (rejected: rate limits make per-file history impossible).

The Vercel design is **B-shaped (ADR-001 calls it B3)**: one Next.js app, no queue, no Redis, no standing worker service. The difference from plain B is where git runs: in a disposable Sandbox microVM created per job, instead of a child process in the web server. A Sandbox does play the role of a worker, but it lives only for one job, so there is nothing to keep running or to put a queue in front of. It is not C, because git runs server-side.

### Side by side

| | Vercel | Railway |
| - | ------ | ------- |
| Model | Serverless: short-lived functions, no permanent disk | PaaS running containers that stay up |
| Best for | Next.js, static and cached front ends, preview deploys | Long-running workers, queues, WebSockets, non-JavaScript stacks (for example Spring Boot) |
| Databases | Partner Postgres via Marketplace (no Postgres of its own) | Postgres and Redis as services beside your app, private network |
| Running git on untrusted repos | Needs Vercel Sandbox (disposable microVM per job) | Plain container, or Railway Sandboxes (reported opt-in beta, unverified) |
| Idle cost | $0 | Uses resources while running; Serverless setting can sleep a service after about 10 minutes idle |
| Pricing (verified from Vercel's pricing page) | Hobby $0. Pro $20 a month per developer seat, with a $20 usage credit | Markus pays $5 a month (Railway Hobby plan). Credit and per-resource rates not re-checked |
| Over the limit | Hobby: hard cap, feature pauses, no bill. Pro: pay-as-you-go, uncapped | Billed by usage |
| Function limits | Hobby 300 s default and max; Pro 800 s max (a beta 1800 s exists) (secondary) | None for a container beyond your own timeout |
| MCP server | Yes, official remote server at `mcp.vercel.com`, OAuth (secondary) | Yes, the Railway MCP (used in other projects) |
| Security incident | April 2026: third-party AI tool compromise led to access to non-"sensitive" environment variables; closed 2026-10-16 per Vercel | October 20 to 22, 2026: attacker reached internal systems, may have decrypted some stored secrets; all users told to rotate |

### How a live analysis flows

```mermaid
flowchart LR
    V[Visitor] --> W[Next.js on Vercel]
    W -->|cached?| DB[(Postgres cache)]
    W -->|miss| S[Vercel Sandbox: git clone and git log]
    S -->|JSON| W
    W --> DB
    G[Gallery: static JSON files] --> V
```

On Railway the Sandbox box would simply be the web process (plain B) or a second secret-free service.

### Why people pick Railway over Vercel
Long-running processes, non-JavaScript stacks, databases in the same project, cost that follows a container's resources, no function time limit, and a mental model that matches running a server locally. This is my reading of how the platforms work, not a survey.

### Why we picked Vercel for this project
$0 idle, strongest isolation for untrusted repos, static gallery fits well, and an explicit goal of exploring a platform not used before. Not because Railway can't do it: Railway can run the same disposable-box design, and plain Railway is less to build.

### Could Railway run the same design? (yes)

The Vercel design (approach B with a per-job Sandbox) maps onto Railway almost one to one:

| Piece | On Vercel | On Railway |
| ----- | --------- | ---------- |
| Web app and gallery | Next.js, gallery as static files | Next.js service; gallery served by it |
| Per-job disposable box | Vercel Sandbox (microVM) | Railway Sandbox: isolated, short-lived Linux VM; create, exec, destroy (reported opt-in beta in July 2026, unverified) |
| Cache | Marketplace Postgres (for example Neon) | Postgres service in the same project |
| Idle cost | $0 | Web service uses credit while running; the Serverless setting can sleep it after about 10 minutes idle, with a slow first request (some users report failures; unverified) |
| Network for the box | Policy can be restricted | Outbound-only by default; can join the private network, which Railway advises against for untrusted code |
| Fallback without sandboxes | None needed | Plain B (git as a child process), or a second secret-free service (always on, shared disk across jobs, so weaker isolation) |

A Railway caveat: the older Serverless reference says private networking does not work with sleeping, which matters if the web service calls a separate ingest service. Check before relying on that combination.

### How to justify the choice in an interview

An honest, defensible answer, in order of weight:

1. **The technical fit was equal.** Both platforms can run a disposable box per job. I did not choose Vercel because Railway couldn't do it.
2. **Cost shape.** Vercel Hobby is $0 idle with a hard cap; at 3 to 5 demos a month I'd use a small share of every allowance. Railway would use credit for an always-on web service.
3. **Consolidation.** The Fourth Official, a Next.js app, is the only Railway service known to be live (chat-app's worker and Redis have an unknown running state; see the workspace deployed-services file), and wedding-invitation is already documented on Vercel. Moving it could end the $5 plan. Not done yet.
4. **Learning goal.** I chose a platform I hadn't used for this workload, to broaden what I can talk about.
5. **Trade-off I accepted.** More code (create, wait, collect, clean up) and a newer product; a spike gated the dependency and passed (2026-11-14), with Railway as the fallback if that ever changes.
6. **What would have made me pick Railway.** If chat-app or FrontRow came back (workers, Redis, Spring Boot), or if the spike had failed, or if I wanted the least code to ship in a week.

**Interview talking point:** "Either platform could run the design, so I decided on cost shape, consolidation and what I wanted to learn, not on capability. I kept the git logic a plain module, so if Sandbox ever stopped fitting (the spike passed on 2026-11-14), moving to Railway would be a small change."

---

## 4. Technical concepts

### 1. Serverless vs a container platform

**Simple version:** Railway is like renting a small computer that stays on. Vercel is like a pop-up kitchen that appears when an order comes in and disappears after.

**The longer version:** Vercel runs your code as short-lived functions that start per request, with no permanent disk and a maximum duration. That is cheap and scales to zero but is a poor fit for a long `git clone`, and whether the function runtime even has the `git` binary is something I did not verify. Railway runs a container that stays up (optionally sleeping when idle), so a child-process `git clone` just works. Vercel's answer for that case is Sandbox: a separate, disposable microVM you create from your code for one job.

**Interview talking point:** "Vercel is serverless, so each request is a short-lived function with no disk. Cloning a repo doesn't fit that, so I run the git work in a Vercel Sandbox, a disposable microVM, and cache the result. Railway would let me run it as a child process in a long-lived container, which is simpler, but I chose Vercel for the isolation and the idle cost, and to learn it."

### 2. Why untrusted git work needs isolation

**Simple version:** you're opening a stranger's package. You do it in a room with no valuables.

**The longer version:** the tool clones user-supplied repositories. The design never checks out files or executes repo content, uses a URL allowlist (`https://github.com/...` only), size checks, timeouts and per-job cleanup. A Sandbox adds a second layer: the job runs in a fresh microVM with a restricted network policy (to be verified in the spike), so even if something went wrong it holds no database credentials. On a single Railway service, git would run next to the web service's secrets, so we would rely on our own safeguards, or add a second secret-free service.

**Interview talking point:** "The risky part of the product is cloning repos I didn't write. Defence in depth: never check files out or run anything, validate the URL and size up front, time-box the job, and run it somewhere that holds no secrets. A disposable VM per job gives that last layer by default."

### 3. The blobless clone trap (measured)

**Simple version:** asking git for a list is quick. Asking it for sizes makes it download every file one at a time.

**The longer version:** the seed suggested a blobless clone (history, no file contents). We tested it on express (6,186 commits): `git log --name-only` took 40 seconds and `git ls-tree -r -l` (file sizes) took 125 seconds, because both lazily fetch file contents one by one. `git log --numstat` was stopped after about 3 minutes. `git log --no-renames --name-only` took **0.23 seconds**, and `git ls-tree -r HEAD` without `-l` took 0.06 seconds. The cost: with rename detection off, a renamed file's history splits at the rename. File sizes need another source, such as the GitHub trees API (one call; unauthenticated limit 60 requests an hour) or one batched fetch.

**Interview talking point:** "I didn't trust the blobless-clone idea, so I measured it. The default log command took 40 seconds on a 6,000-commit repo because rename detection fetches file contents one at a time. With rename detection off it took a quarter of a second. I accepted the trade-off that renames split a file's history, and I'd document that as a known limitation."

### 4. Cost model and what a hard cap means

**Simple version:** Hobby is a free meal with a fixed plate: when it's empty you stop eating, you don't get a bill. Pro is a tab that keeps running.

**The longer version:** Vercel Hobby (verified, Vercel pricing page): $0, 100 GB bandwidth, 1M function invocations, 4 hours Active CPU, 360 GB-hours memory a month, and no way to buy more. Pro: $20 a month per seat with a $20 credit and pay-as-you-go overage, uncapped. Sandbox on Hobby gives 5 Active CPU hours a month (Vercel docs, checked in the 2026-11 spike). Our estimate for 3 to 5 demos a month at 5 uncached repos each: about 50 minutes of Sandbox time against the 5 CPU hours (300 CPU-minutes). The caps allow up to 60 jobs a month at about 2 minutes each, which is 120 minutes of wall time. Whether that fits 5 CPU hours (300 CPU-minutes) depends on CPU time, which the spike did not measure (it timed one clone and log at about 1 s, not a full job); on 2 vCPUs the worst case is 240 CPU-minutes, on 4 vCPUs 480, so Task 9 must measure it. That is the worst case, when every job is a cache miss. Bandwidth is a few percent, and negligible function memory for the Fourth Official. These are estimates, not measurements. The real risk is bots or an exposed link, which is why live analysis could sit behind a password with a public static gallery.

**Interview talking point:** "I sized the free tier before choosing it. At a few demos a month I'd use about a sixth of the Sandbox allowance (about 50 of 300 CPU-minutes, assuming jobs run on 1 vCPU, which the spike did not record), the worst case the caps allow (60 uncached jobs, about 120 minutes of wall time) could use 40% of it or, on 4 vCPUs with busy jobs, exceed it, which I would measure before relying on it, and the free plan's hard cap means the failure mode is a paused feature, not a surprise bill. The one thing that could change that is abuse of a public endpoint, so I'd gate the expensive path."

### 5. Platform reputation and incidents

**Simple version:** both providers had a serious security incident in 2026; neither is a risk-free choice.

**The longer version:** Vercel is the larger and more widely recognised, as the maker of Next.js. In April 2026 attackers compromised a third-party AI tool's OAuth app, took over a Vercel employee account and read customer environment variables not marked "sensitive". Vercel's bulletin says remediation completed and the incident closed on 2026-10-16. Railway disclosed an incident on 2026-10-21: an attacker reached internal systems and may have decrypted some customers' stored secrets, and users were told to rotate everything stored before that date. Details of the dollar or workspace impact in blogs are unverified. The lesson that applies to this project: mark secrets as sensitive, keep few of them, and keep a record of where each lives (the workspace already does this in `docs/deployed-services.md`).

**Interview talking point:** "I don't treat either provider as safe by default. Both had incidents this year, so I minimise the secrets each holds, mark them sensitive, and know where every secret lives so rotation is a checklist, not a hunt."

### 6. Public gallery plus a password gate on adding repos (decided)

**Simple version:** a museum with two doors. One is open and shows finished cities. The other, to analyse a new repo, needs a password.

**The longer version:** the gallery is static JSON built ahead of time, so a view is about 1 to 3 MB of transfer (estimate) and no server work; 100 GB of Hobby bandwidth is about 30,000 views. The password gate protects the costly path from bots and strangers and could reuse the `DEMO_PASSWORD` and `SESSION_SECRET` pattern from the Fourth Official. It raises a tier question: the global tiering lists auth as Mandatory, so the design should decide whether a shared demo password counts.

**Privacy note:** author keys in the data are pseudonymous: an unsalted 12-character hash of an email can be matched against a known address, so never describe them as anonymised or as "no personal data". Display names containing `@` are cut at the `@`, and visitor IPs are kept only as keyed hashes: for the login limit and the GitHub lookup counters up to an hour, and for the per-IP daily analysis counter up to a UTC day (Markus accepted a day on 2026-11-25, because a daily limit needs a daily window).

**Interview talking point:** "Anyone can fly through pre-analysed cities for free. Pasting a new repo, the expensive and riskier part, is behind a shared password, which keeps costs and exposure bounded."

### 7. Production deploy: one shared database, existing secrets

**Simple version:** for a demo, I moved into the house with the furniture I already had instead of buying a second set for the guest room.

**The longer version:** Production went live on 2026-11-19 at `codebase-city-spike.vercel.app` on Vercel Hobby. Production and Preview share the same Neon database and reuse the existing secrets. Markus decided this on 2026-11-19, the day of the first production deploy, as the simplest route for a demo; a separate database for Production was the cleaner alternative he declined (executor session confirmation, 2026-11-25). Preview and Production use the same `DATABASE_URL` (`vercel env ls` shows it set for Development, Preview and Production), so a Preview deploy can read and write production cache, jobs and quota rows, and a bad preview build can affect the live site. `docs/deployed-services.md` in the workspace was updated at deploy time.

**Interview talking point:** "I shared one Neon database and the existing secrets between Production and Preview because it was the simplest route for a demo. I know the clean answer is a separate database for Production, and I'd do that before real users: a preview should not be able to touch production rows."

### 8. Scaling height: the 98th percentile, not the maximum (PR 26)

**Simple version:** if one skyscraper is 500 times taller than everything else, a city drawn to fit it makes every other building a paving stone.

**The longer version:** building height was `sqrt(size / largest file)`. On cargo the largest file is 2,449,408 B, the 98th percentile is 50,759 B and the median is 673 B, so the median building was 0.41 cells tall and the city looked flat. The fix uses the 98th-percentile size as the reference, caps the share at 1 and raises the minimum height from 0.25 to 0.4. Cargo's median went from 0.41 to 1.51 cells; about 2% of buildings share the maximum height by design (cargo at PR 26: 62 of 3,092 files; the PR 43 rebuild has 3,100). For 50 files or fewer the percentile equals the maximum, so small repos behave as before. Not tuned beyond cargo, django, express, svelte, vite and vue core. Evidence: PR 26 and `height-scaling-report.md` in the executor notes.

**Interview talking point:** "A single outlier file was setting the scale for the whole city. I switched the reference to the 98th percentile and clamped, so the biggest few percent of files tie at the top and everything else uses the range. It's a judgment call I validated on six repos, not a tuned constant."

### 9. The layout cell collapse (PR 27): a bug the tests were blind to

**Simple version:** the fix for "buildings are too short" didn't work, because the real problem was the plot size they stood on, and my tests measured everything in plot units.

**The longer version:** after PR 26 cargo still rendered flat. The city layout shrinks one shared building cell by a factor of 0.9 until every district's grid fits. Cargo has `tests/build-std`, a one-file district squeezed beside the huge `tests/testsuite` into a sliver about 79.6 x 0.006 world units. It could never fit, so the loop ran 31 times and the cell ended at 0.038 on a 110.6-unit floor: buildings about 1/3,000 of the floor width, tallest 0.38 where 10 was intended. Other repos shrank 1 to 8 steps for the same reason (1 to 2 file districts such as `.github/actions`), so they were dim copies of the same bug. The loop's 200-step guard was never reached, so nothing flagged it. Fix: floor the shared cell at 0.6, and give a district that still cannot fit at the floor double treemap weight and re-run the layout (at most 12 passes), with a last-resort per-district cell that fuzzing of 3,600 cities never reached. Cargo's cell went from 0.038 to 1.00 and its tallest building from 0.38 to 10.0; django and express were byte-identical before and after.

**Lesson:** the PR 26 tests asserted heights in cell units, so they passed while the world-unit result was wrong. Assert on the quantity a viewer sees (size relative to the floor), not only on the intermediate. Second lesson: PR 26 was expected to fix cargo and did not; the executor notes record telling Markus so.

**Interview talking point:** "My first fix passed its tests and didn't fix the picture. The tests were in cell units and the defect was in world units: one 0.006-wide sliver district made a shrink loop run 31 times. I reproduced it on the real repo, floored the cell and gave districts that can't fit more area, and compared before and after numbers across all seven gallery repos."

### 10. Quota refunds: refund only before the Sandbox exists

**Simple version:** if the restaurant never cooked your meal you get your token back; if the kitchen cooked it and you dropped it, the token is spent.

**The longer version:** live analyses reserve one unit of a shared quota that protects the Hobby Sandbox allowance. The first design refunded the unit on any late failure. The security reviewer on the DB layer flagged that this lets a password holder burn Sandbox CPU with deliberately failing runs while the counters stay at zero. Markus decided on 2026-11-16 (binding, spec section 6 and section 15): refund only when the run fails before the Sandbox is created; every failure after that keeps the unit, and a `timeout` always keeps it. A `sandbox_started` flag on the job row is written when `create()` returns, and `failJob` releases in one row-locked statement, so a release happens exactly once. Known accepted gap: if the database is down for both the flag write and the failing write, the stale-job sweep later refunds that one unit.

**Interview talking point:** "A refund rule is a security decision. Refunding every failure meant failing runs were free, so I refunded only what never reached the Sandbox. I put the rule in one row-locked statement so it can't double-refund, and wrote down the one edge case I accepted."

### 11. Night Ember palette and accessibility choices

**Simple version:** heat colours that go from cold purple to hot yellow, with a text legend, because colour alone is not enough.

**The longer version:** the sequential modes (hotspot, churn, age, bug-fix) use the Night Ember ramp `#8c2367 #b83854 #dc5537 #f57c16 #f9ad22 #fbd956 #fcffa3`, an inferno-style ramp chosen on 2026-11-17 for legibility on a dark background and lifted at the cold end on 2026-11-26 (PR 35; the first version, `#280b54 #65156e #9f2a63 #d44842 #f57d15 #fac127 #fcffa4`, had a darkest stop of 1.04:1 against the floor `#131a2e`); language and ownership use the colour-blind-safe Okabe-Ito categorical palette. The spec's luminance test (minimum adjacent gap 0.1) was changed to 0.03 plus a monotonic cold-to-hot check, because the original ramp's adjacent gaps ran from 0.031 to 0.363; after the lift it is 0.05 (the new gaps run from 0.059 to 0.241), plus a check that the dimmest stop of each ramp is at least 2:1 against the floor. A later pass (`pr19-verify-report.md`) found a keyboard-only pass and a reduced-motion pass (using a `matchMedia` override, not the OS setting) both passing, and found real defects: Escape did not close the phone sheet after tapping the canvas, and the "no activity" grey is hard to tell from the 0.50 hotspot colour under achromatopsia (dE2000 about 3). The darkest ramp colour had about 1.05:1 contrast with the page background (`task-14-report.md`), so low-activity buildings nearly vanished (the second stop was 1.55:1); the 2026-11-26 lift (PR 35) raised the darkest stop to 2.10:1 and the second to 3.07:1 along the same hue path, and the "others" grey in the categorical palette went from `#999999` to `#bdbdbd` because the old grey was about 1.9 from the pink `#CC79A7` under deuteranopia (now 11.8). The no-activity grey is unchanged, and the test that keeps it at least 6 away from every ramp stop covers protanopia, deuteranopia and tritanopia but not achromatopsia (the grey has no hue to separate), so the achromatopsia weakness above is not fixed by the lift and the lifted stops were not re-measured for it. Legends and tooltips carry the meaning in text, so colour is never the only channel.

**Interview talking point:** "I treated accessibility as testable: a luminance-gap test on the ramp, colour-blind-safe categorical colours, and a text legend. I also lowered the test threshold on purpose and recorded why, and when a contrast check showed the darkest stop was 1.04:1 against the floor, I lifted the ramp and added a 2:1 floor test. Verification found a real keyboard bug and a grey that collapses under achromatopsia, which is on the improvements list rather than hidden."

### 12. Gallery selection

**Simple version:** the gallery is a curated set; a repo that can't pass the same limits as a live analysis doesn't get in.

**The longer version:** eight repos were chosen and seven shipped (express, vite, svelte, django, cargo, vue core, the-fourth-official; svelte was swapped for preact (PR 67, merged 2026-12-07) once it grew past the file cap). `facebook/react` was dropped, not substituted, for the two reasons in section 1: it redirects to `react/react`, and at about 1.15 GB it is over the 1 GB cap, so it would fail the live path too. The build uses unauthenticated GitHub (about 29 s for all eight). Until PR 37 a gallery repo was served as a cache hit with no GitHub call, no quota use and no re-analysis; since PR 37 an unlocked visitor can press "Check for new commits" on a curated repo (a lookup, and an analysis only if the head moved), and a newer live row overrides the snapshot (concept 13). The vite card shows "Image" as its top language, a known side effect of language-by-extension.

**Interview talking point:** "I dropped React from the gallery instead of swapping in something similar, because it was over my own size cap. A showcase that breaks its own limits is a worse story than seven repos that all pass."

### 13. A newer live analysis can override a curated snapshot (PRs 37, 42, 43, 44)

**Simple version:** the gallery is a set of photographs taken on one day. If someone takes a newer photo of the same building, we show the newer one, but only when it really is newer and not just taken a bit earlier on the same day.

**The longer version:** curated repos used to be a free cache hit with no re-analyse button. On 2026-12-01 Markus asked for "Check for new commits" on curated repos too (PR 37). The snapshot already stores `repo.headSha`, so the first check on a curated repo is recognised as unchanged exactly like a live repo: one lookup (three GitHub API calls) and no analysis unit. A live row overrides the snapshot only if `liveIsNewer` holds, all three required: its head SHA differs from the snapshot's; its `analysedAt` is after the snapshot's build time; and its own `window.to` is not earlier than the snapshot's. The first version compared against `window.to`, which is the latest human commit time (merge and bot commits excluded), not a build time. Review caught this: round 1 flagged it, and a round 2 Opus reviewer measured a real race on django and cargo (a row analysed with an older head after `window.to` but before a rebuild could shadow the rebuilt snapshot), fixed by the third condition. A residual survived (a rebuild that adds only bot or merge commits), so PR 42 added an optional `builtAt` stamped by `scripts/build-gallery.ts`, with the old rule as a fallback and no schema version bump. PR 43 rebuilt six of seven snapshots with `builtAt`; svelte was over the 10,000-file cap (9,900 files committed, a rebuild failed `too_many_files`) and stayed unstamped by Markus's choice, so for it the old edge case remained until it was swapped for preact (PR 67, 2026-12-07), after which every snapshot carries `builtAt`. PR 44 fixed a leftover disagreement: the home Featured card compared by day while the viewer used `liveIsNewer`, so the card and the page could disagree; the card now uses the same rule and a curated card is dated by the UTC day of `builtAt`. A database error, an invalid row or a read over 1.5 s serves the snapshot. Not verified: a real re-analysis of a curated repo on production (it uses quota), and the Sandbox and GitHub path with a moved head (tests use fakes).

```mermaid
flowchart TD
    A[Live row for a curated repo] --> B{Head differs from snapshot?}
    B -->|no| S[Serve snapshot]
    B -->|yes| C{analysedAt after builtAt? falls back to window.to}
    C -->|no| S
    C -->|yes| D{Row window.to not earlier than snapshot?}
    D -->|no| S
    D -->|yes| L[Serve live row]
```

**Interview talking point:** "I let a newer live analysis override a curated snapshot, and the hard part was defining 'newer'. My first rule compared against the last human commit time, which isn't a build time; a reviewer measured a real race on django and cargo, and a residual with bot-only rebuilds survived, so I added a build timestamp to the snapshot and used the same rule for the home card and the viewer. One repo, svelte, was over my own file cap and stayed on the old rule, which I documented instead of hiding it, until I swapped it for preact."

### 14. Versioned reload: bypassing a CDN cache without opening a hole (PR 39)

**Simple version:** after you re-analyse, the page asked for the same web address and the CDN handed back the old copy. We give the new copy its own address, but only addresses we can prove are real.

**The longer version:** `GET /api/analysis/...` was cached for five minutes (`s-maxage=300`, cut to one minute in PR 56) to protect Postgres, so after a job finished the page could show the previous analysis ("page may show previous one for up to a minute" now). The job-status route returns no `analysedAt` or head SHA; the page knows only the job id it polled, so the job id is the version. The catch: before this PR any query string was answered with a 308 redirect before any read, so a free-form `?v=` would have let anyone create unlimited distinct cacheable URLs. The route accepts exactly `?v=<lower-case UUID>` and serves only if a read-only indexed lookup finds a `done` job of that repo; otherwise it redirects (junk for a day, a well-formed but unverified id for 60 s). The body does not depend on `v`; only the CDN key changes. The server stores the row and revalidates `/` before it marks the job `done`, so a verified id always has its row. The stale note with a Reload button that keeps the same `?v` remains as the fallback. Residual cost: a random well-formed UUID costs one function call, one indexed read and a cached 308 per distinct URL, never an analysis read. A reviewer also caught that a code comment claimed the same cost as the session-gated jobs route, which is wrong for a public route; the comment was corrected. Not verified: that the real Vercel CDN treats `?v=` as a distinct key and still caches it, and a real re-analysis end to end.

**Interview talking point:** "A cache-busting parameter is an attack surface. I used the job id as the version, accepted only a well-formed id that a database lookup confirms belongs to a finished job of that repo, and redirected everything else, so the number of cacheable URLs stays bounded by real, quota-limited analyses. I couldn't verify the CDN behaviour from a test, so I wrote it down as unverified."

### 15. Limits keyed on the client IP, with global backstops (PR 30)

**Simple version:** a shared password means anyone who has it can mint a new session, so a "per session" limit is a turnstile with a hole in it. We count per visitor address instead, and keep one overall cap.

**The longer version:** before PR 30 the login was limited (5 a minute per IP) and analyses were capped globally (10 a day, 60 a month), but nothing limited GitHub lookups (three API calls per request, before any quota check) and nothing was per client. The session cookie is `<timestamp>.<HMAC>` with no identity claim, so a per-session limit is bypassable; the limits key on a keyed HMAC of the IP. Numbers: 20 GitHub lookups an hour per IP, 400 an hour globally (1,200 of the 5,000 token calls an hour, leaving 75% headroom), and 5 new analyses a day per IP. State lives in the existing `usage_counters` table via one atomic conditional upsert, so no new table. The global lookup unit is taken first so no per-IP row exists once the global ceiling is full. `jobs.ip_key` lets the one `failJob` statement refund the per-IP unit with the global one, only when the run fails before the Sandbox exists (concept 10). It fails closed: a limiter database error returns `db_unavailable` before GitHub, and a missing column makes live analysis fail while gallery reads keep working. Review: five rounds, a security-reviewer and `/security-review`; an Opus pass in round 3 found a BLOCKER the earlier rounds had not (`ip_key` kept forever, against the spec's "IP hashes up to an hour"). Markus accepted a day of retention on 2026-11-25 because a daily limit needs a daily window; the spec and the privacy note in section 4, concept 6 were amended. Accepted residuals: two IPs can use all 10 daily analyses, about 20 IPs can exhaust the hourly lookup ceiling, fixed windows allow up to 2x across a boundary. Not verified: the real `x-vercel-forwarded-for` behaviour for these limits and real Neon concurrency (tests use PGlite).

**Interview talking point:** "I couldn't key a limit on the session because the cookie carries no identity, so I keyed on a hashed client IP and kept global caps as a backstop. A reviewer found that my own retention contradicted the spec, so I made the decision explicit, got it accepted, and amended the spec instead of quietly shipping a mismatch."

### 16. Home gallery: from curated-only to Featured and Recently analysed (PRs 29, 32, 40)

**Simple version:** the home page first showed only our hand-picked cities; then it showed visitor-added ones in the same list, which got cluttered, so it became two shelves.

**The longer version:** Markus's first-use feedback on 2026-11-18 was that analysed repos never appeared on the home page. PR 29 listed live analyses after the curated ones, up to 24 cards with a "Live" pill; the home page reads a small `analyses.card` jsonb column (under 20 KB, at most 300 thumbnail rectangles) rather than whole analyses, and `/` uses `revalidate = 60`. Round 2 found that a card with more than 300 rectangles failed its own schema, so a repo with many folders never listed. A new analysis took a minute or two to show, so PR 32 revalidates `/` as soon as the row is stored. On 2026-12-01 Markus chose to remove the pill and use two headings (PR 40): "Featured repos" (curated, newest data each) and "Recently analysed" (visitor-added, newest first, capped at 12, three whole rows of the four-column grid), with the analysed date on every card. If there are no visitor analyses or the database fails, the Recently section is omitted and Featured shows the snapshots. Not verified on production: the live path with real rows and the ISR plus `revalidatePath` behaviour; whether `revalidatePath` inside `after()` takes effect on Vercel was not verified (spec).

**Interview talking point:** "The home page grew from user feedback in two steps, and both times I kept the cheap path: it reads a tiny precomputed card column, never a full analysis, and falls back to the static gallery if the database is down. The first design leaked a limit of its own, a card schema that rejected big repos, and a second fresh reviewer caught it."

### 17. Unlock first: the password flow and "Check for new commits" (PR 33)

**Simple version:** the password prompt used to appear after you typed a repo, which felt backwards. Now you unlock first, then ask.

**The longer version:** Markus's 2026-11-18 feedback was that a password field appearing after entering a repo felt wrong. The design (Option 2 in `docs/superpowers/specs/mockups/2026-11-25-password-reanalyse-mockup.md`) is unlock first: a locked visitor sees the gallery and one "Analyse your own repo" button that opens the password panel in place; an unlocked visitor sees the repo form, the unlock expiry and a Lock button; a not-yet-analysed repo page shows the password and one "Unlock and analyse" button. `GET /api/session` returns `{unlocked, expiresAt}` for the caller's own cookie (public, `no-store`); `DELETE /api/session` clears the `__Host-` cookie. Lock is not revocation: the cookie is stateless, so rotating `SESSION_SECRET` is how a leaked password is handled. "Check for new commits" reuses the unchanged `POST /api/analyze`: "Up to date" and free when the head has not moved, a job otherwise, with a cost note shown first. Because limits are per IP (concept 15), there is no per-session counter, so "N analyses left today" appears from the new-job response. Mandatory tier, Full lane: `/security-review` with no findings, Round 1 fresh and resumed (5 SUGGESTIONs fixed), Round 2 fresh and resumed by the `security-reviewer`, which ran on Opus because its agent file pins the model. The first CI run failed on a test that asserted the password field before the status answer arrived; it passed locally and failed on slower CI. Not verified: the real unlock and a real re-analysis on production, and keyboard-only, screen reader and phone passes by a human.

**Interview talking point:** "The best usability fix came from watching someone use it: ask for the password up front. I kept the security model honest while doing it: the cookie stays HttpOnly and stateless, so I documented that Lock isn't revocation and that rotating the secret is the real response to a leak."

### 18. District labels (PR 31)

**Simple version:** a city with no street names is hard to read, so the big blocks get name tags.

**The longer version:** feedback on 2026-11-18 was that district groupings were unclear. Markus chose option C on 2026-11-25: name labels for big districts in 3D and 2D, plus a collapsed Folders list in the report card that doubles as the text alternative. The label rule is a pure, tested function (`lib/render/labels.ts`): leaf districts only, at least 60 x 16 px on screen, at most 12, largest first, overlapping labels dropped, fading in from 60 to 96 px wide. In 3D it is a pool of 12 DOM elements moved after each frame, so the single instanced mesh is untouched; in 2D it is canvas text. Simulated label counts at desktop size were 12 in 3D on cargo, django and express, and in 2D 12 on cargo and django but 4 on express; the simulation matched the browser for express in 3D. Two fresh rounds, both 0 BLOCKERs; real findings fixed included an untested projection and 2D labels drawn before the font loaded. Not verified: cargo and django in a browser (the pane could not render a frame, so only express was seen), label legibility, the phone layout, frame time and touch.

**Interview talking point:** "I put the label rule in a pure function with tests and kept the 3D scene untouched by using DOM labels. I'm candid that I only saw it live on one repo; the browser pane I had can't draw WebGL, so the visual pass is a hand check I handed to the owner."

### 19. What the review process taught (PRs 26 to 45)

**Simple version:** a second pair of fresh eyes found problems the first pair and the author's own checks did not, and the cheapest checks still missed the one thing the user could see.

**The longer version:** the observed facts, from the PR reports: a second fresh reviewer found a BLOCKER in PR 29 that round 1 and two resumed checks missed; one Opus pass found a BLOCKER in PR 30 that the earlier rounds did not; PR 37's Opus round measured a real race. The Light lane (one fresh round) fit docs-only PRs (28, 34, 36, 41, 45) and a snapshot-only rebuild (43). Where a finding was acted on, the original reviewer re-checked it (resumed round), which on PR 33 and elsewhere confirmed fixes rather than trusting a re-run of tests. The failures: PR 26's tests were in cell units while the defect was in world units, so a passing PR left the picture wrong (concept 9); sessions ended turns "waiting on the reviewer" with nothing running on three PRs; parallel PRs that both appended to `db/schema.sql` conflicted; a stuck "CodeQL" status stayed QUEUED about 45 minutes on PRs 43 and 44 while the real jobs passed, and the merges needed an explicit go-ahead. Details and the open action items are in `docs/retros/2026-12-02-codebase-city-build.md`.

**Interview talking point:** "My review setup has a lane per risk level, a fresh reviewer each round and a resumed check by the same reviewer on every fix. The evidence it works is concrete: two blockers that earlier rounds missed. The evidence of where it fails is just as concrete: my tests measured the wrong unit and passed, and only running the real repo showed the picture was wrong."

### 20. A motion pass with a rule that tests can enforce (PRs 57 to 62, 69 to 72)

**Simple version:** things on the page used to pop in from nowhere. We made them fade in, but with strict house rules so the page barely jumps while it moves (PR 58 calls the gate placeholder heights estimates: the shift is small, not zero), and a test that fails if someone breaks the rules.

**The longer version:** the spec (`docs/superpowers/specs/2026-12-06-ui-motion-design.md`) fixes four tokens (`--dur-fast` 120 ms, `--dur-base` 200 ms, `--dur-exit` 140 ms, `--ease-out`) and one rule: no layout-affecting property (width, height, margin, top, left) is ever animated, only `opacity`, `transform` and paint-only colour changes. The canvas never resizes during an animation because the row is reserved and the content fades in with a 6 px rise. `tests/styles/motion.test.ts` reads the CSS and fails on a stray `@keyframes`, a transition or animation duration that is not a token (`pulse` and `spin` are exempt), or a layout property listed in a `transition` (it does not inspect properties inside keyframes); the only keyframes allowed are `pulse`, `appear`, `fade` and `spin` (the spec first said only `pulse`; PR 58 records the deviation for `appear` and `spin`, and `fade` was added in a later PR that this guide does not trace). `app/globals.css` already zeroes animation and transition durations under `prefers-reduced-motion`. `.appear` uses `animation-fill-mode: backwards` so no transform lingers on the viewer shell, because a leftover transform would re-anchor the phone sheet\'s `position: fixed`. The phone sheet (PR 59) slides with `translateY`, is `role="dialog"` with `aria-modal` only on phones while open, traps Tab, returns focus to its trigger and is `inert` when closed; PR 62 adds a Close button, `viewport-fit=cover` with safe-area padding, and closes the sheet when the window crosses the breakpoint. PRs 69 to 71 worked through the deferred list in three batches, ending, in PR 72, with a hover preview: hovering or focusing a report-card entry draws an accent outline on the building (30% larger than the white selection outline, which is 15%) and a stroke on the treemap rectangle. Not verified by anyone: how any of it looks or feels in a real browser or on a phone.

**Interview talking point:** "I turned a design rule into a test. The rule was never animate layout, so the canvas can't jump, and a CSS guard test fails the build if a keyframe or a duration breaks it. That let me ship a long list of small UI changes in a few PRs without re-arguing taste each time. What I can't claim is that it feels right; I couldn't draw WebGL or hold a phone, so those checks are listed as owed."

### 21. Layered caches: finding why a fresh result looked stale (PRs 56, 63, 66)

**Simple version:** after a re-analysis, Home still showed the old card, because three different caches each held a copy for different lengths of time, and fixing one left the others.

**The longer version:** read from production on 2026-12-06: the viewer API (`/api/analysis/...`) was cached by the CDN for `s-maxage=300`, the Next client router cache reused a prefetched page for 300 s (`X-Nextjs-Stale-Time`), and the home page has `revalidate = 60`. PR 56 cut the API to 60 s and `staleTimes.static` to 30 (Next\'s schema rejects anything lower), leaving the 8 MB jsonb read collapsed by the CDN to about one read a minute per region. A second gap remained: a route handler\'s `revalidatePath` reaches the server cache but not the browser, so PR 63 calls `router.refresh()` when a job finishes (not on failure or a "cached" answer). The review caught that with a 30 s client window a prefetch taken at page load is already stale by job end, so whether the refresh alone cures the symptom is confirmed only by a live check. Docs that still said five minutes (spec, plan, a mockup, a code comment) were fixed in PR 66, because a spec revision needs its own docs branch.

**Interview talking point:** "A stale-data bug is usually several caches. I read the real response headers instead of guessing, found three layers with three lifetimes, shortened two and added a client refresh for the third. I also wrote down that the refresh was reasoned from the framework source, not reproduced, and left the issue open until someone checks it live."

### 22. Dependency upgrades and an audit that one bump did not clear (PRs 53, 54, 55, 49, 51, 64, 65)

**Simple version:** upgrading the library that runs untrusted code did not make the security warning go away, because the warning came from a library underneath it.

**The longer version:** PR 55 moved `@vercel/sandbox` from 3.9.1 to 5.1.0 (exact pin, chosen by Markus on 2026-12-06, superseding Dependabot PR 52 for 5.0.0). `npm audit --omit=dev` still reported a `cross-spawn` advisory (GHSA-w3gc-668g-rf8f, versions 7.0.0 to 7.1.0) through `@vercel/oidc`, `@vercel/cli-exec` and `execa`; our earlier override from PR 38 pinned 7.1.0, which the advisory hits, so the override moved to 7.1.2 and the audit reached 0. The upgrade was judged safe by reading the 5.1.0 types: `lib/sandbox/run.ts` was unchanged, `persistent` stays `false`, and the egress `NetworkPolicy` type is byte-identical between versions, with an existing test asserting the allow list is exactly `github.com`. Smaller audit fixes: Dependabot now ignores `@types/node` majors (PR 53), because they track the oldest supported Node runtime; and the formatter hook reads its input from stdin (PR 54). Minor and patch bumps (PRs 49, 51, 64, 65) merged after CI; Dependabot PRs 50 and 52 were closed, superseded by PR 65 and PR 55; TypeScript 7 is held.

**Interview talking point:** "When an audit stays red after the obvious upgrade, I trace the dependency path instead of ignoring it. Here the fix was an override, but I also read the new SDK's types to prove the security-relevant options hadn't changed, and a test already pinned the network allow list, so the upgrade couldn't silently widen egress."

---

## 5. Engineering process

* Standard-tier project. The brief is one week of Claude Code time; FrontRow's overrun came from backend depth and review ceremony, so scope is the main risk.
* The first branch is `docs/requirements-seed`, not `main`; implementation starts only after the design doc is approved.
* Decisions are recorded as ADRs before moving on (ADR-001: hosting).
* Research before committing: the blobless clone, hosting limits and incident history were looked up and measured, with unverified claims labelled.
* **Review lanes.** Full lane (Standard and Mandatory work): fresh review rounds until the last two each leave 0 open blockers, every fix verified. Light lane (docs, small changes): one fresh round, every fix verified, no second blocker event. PR 26 and PR 27 ran Full: PR 27 had a fresh round 1, a resumed re-check, and an independent fresh round 2 that fuzzed 3,600 cities and left 0 blockers.
* **Why the original reviewer re-checks.** A fixer's own re-run proves the tests pass, not that the finding is closed. Where it ran as designed it paid off: on the DB layer the resumed security check found a new issue introduced by a fix (a release that could fire twice on a lost response), fixed in 8246b98. Honest gaps: for Task 10 the notes say a blocker fix got no resumed check and had to be verified at whole-branch review; for Tasks 15b and 16 the "resumed check" was the author re-running lint, typecheck and tests, which is weaker than a re-check by the reviewer.
* **What review missed and later work found.** The viewer passed review, and a later verification pass found the Escape bug and the achromatopsia grey (concept 11). The height fix passed two review rounds and still left cargo flat (concept 9). Review reads the diff; only running the real repo showed the picture was wrong.
* **Reviewers' parked findings are recorded, not hidden.** Examples: no test reaches the layout fallback branch (PR 27); the spec's "square-root scale" and count-weighted treemap wording was a parked finding that the spec-sync docs PR 34 later corrected (a spec revision needs its own docs branch).
* **What the Full lane caught that one round would not (PRs 29, 30, 37).** A second fresh reviewer found the home-card BLOCKER (more than 300 rectangles failed its own schema) that round 1 and two resumed checks missed; an Opus pass found the `ip_key` retention BLOCKER that the earlier rounds missed (the PR 30 report gives no pass count, and its security-reviewer's model is not recorded); an Opus round measured the older-head race on django and cargo. Docs PRs (28, 34, 36, 41, 45) and a snapshot-only rebuild (43) ran Light. Concept 19 and the retro have the detail.
* **Process failures, stated plainly.** Tests in the wrong unit (PR 26); sessions idle "waiting on the reviewer" with nothing running (three PRs); parallel PRs that both appended to `db/schema.sql` conflicted; a "CodeQL" status stuck QUEUED about 45 minutes on PRs 43 and 44 while the real jobs passed; PR 44 merged before its session reported. Retro action items track what is still open.
* **Scope.** The design set about one week; v1 was live on 2026-11-19, 20 further PRs (26 to 45) merged by 2026-12-02 and 27 more (46 to 72) by 2026-12-07, so the elapsed time since launch is 18 days. No decision was recorded that post-v1 work was outside the budget (retro), and Claude time was not tallied. State that plainly if asked; it is a scope-discipline lesson, not a defence.
* **The "not verified by me" habit (PRs 58 to 72).** Every UI PR from the motion pass onward states what its author could not see (WebGL, a real phone, how a transition feels) and lists it as owed to Markus rather than claiming it. That kept the report honest but means the visual layer rests on hand checks that are still open.

## 6. Bugs and lessons

* **Cargo renders flat (PR 26 then PR 27).** Symptom: tiny buildings. Investigation: reproduced the height scale on real percentiles, shipped the 98th-percentile fix, found cargo still flat. Root cause: a layout shrink loop driven by a 0.006-wide sliver district. Fix: cell floor plus extra weight for districts that cannot fit. Prevention: compare before and after in world units on every gallery repo (concepts 8 and 9).
* **Refund loophole (DB layer review).** Symptom: none in production; a reviewer saw that failing runs were free. Fix and rule: concept 10.
* **Home card with more than 300 rectangles (PR 29 round 2).** Symptom: none live; a second fresh reviewer saw that a many-folder repo's card failed its own schema so it never listed. Fix: commit d2cb351 (the card design keeps at most 300 rectangles, the largest by area). Prevention: a largest-rectangle test added in round 3 (concept 16).
* **Per-IP hash kept forever (PR 30 round 3, Opus).** Symptom: none; a reviewer saw `jobs.ip_key` contradicted the spec's one-hour retention. Fix: clear it on done or failed, and Markus accepted one UTC day for the daily counter (concept 15).
* **Older head shadowing a rebuilt snapshot (PR 37 round 2, then PRs 42 to 44).** Symptom: measured on django and cargo, not seen by users. Root cause: `window.to` is the latest human commit time, not a build time. Fix: a third condition, then a `builtAt` stamp, then the same rule for the home card (concept 13).
* **CI-only test failure (PR 33).** A test asserted the password field before the status answer arrived; it passed locally and failed on slower CI. Fix: await the field (`findBy`).
* **Stale home card after a re-analysis (PRs 56, 63).** Symptom: Markus clicked Home after a `vuejs/core` re-analysis and still saw the 2026-12-02 snapshot card. Investigation: read the production headers on 2026-12-06; the viewer API answered `HIT` at age 247 s, the Next client cache reported `X-Nextjs-Stale-Time: 300`, the home page revalidates every 60 s. Root cause: three layered caches, not one (concept 21). Fix: viewer `s-maxage` 300 to 60, `staleTimes.static` to 30 (Next rejects lower), and `router.refresh()` when a job finishes. Prevention: a test pins the cache value. Honest gap: PR 63's cause is reasoned from the Next source, not reproduced, and its issue stays open until a live check passes.
* **Two blockers in the tooltip and sheet button (PR 71, round 1).** Symptom: none live; the reviewer found that the new edge-aware tooltip was measured while squeezed by its container, so the flip decision used the wrong width, and that the phone sheet button's `aria-label` replaced its visible text (a Label-in-Name accessibility failure). Fix: `width: max-content` before measuring, and a constant visible label with the arrow hidden from assistive technology. Both re-checked by the same reviewer.
* **Early lesson:** an assumption about which projects are deployed where was wrong until the deployed-services file was read. Check the record before reasoning from memory.

---

## 7. Likely interview questions and where the answer lives

| Question | Where |
| -------- | ----- |
| Why Vercel, not Railway? | Section 3 and concept 1; ADR-001 |
| Isn't cloning untrusted repos dangerous? | Concept 2 |
| How did you decide how to read git history? | Concept 3 |
| What does this cost to run, and what happens if it gets popular? | Concept 4 and concept 6 |
| What would make you switch? | ADR-001, "What would change this decision" |
| Why share one database between Production and Preview? | Concept 7 |
| Cargo looked flat; what happened? | Concepts 8 and 9, section 6 |
| Can someone with the password burn your quota? | Concept 10 |
| How accessible is it, honestly? | Concept 11, "Future improvements and known limits" |
| How do you review, and what did review miss? | Section 5 |
| How does a curated repo get refreshed, and how do you decide which copy is newer? | Concept 13 |
| How do you bust a CDN cache safely? | Concept 14 |
| How do you rate-limit when the session carries no identity? | Concept 15 |
| How did the home page evolve? | Concept 16 |
| Why unlock before entering a repo? | Concept 17 |
| How do you make a 3D scene readable? | Concept 18 |
| What did review catch, and what did it miss? What would you change? | Concept 19, section 5 and the retro |
| How did you add animation without breaking the layout? | Concept 20 |
| A user saw stale data after an update; how do you debug it? | Concept 21, section 6 |
| An upgrade did not clear a security advisory; what next? | Concept 22 |
| What's still unproven? | The hand checks and `?v=`/re-analysis items in "Future improvements and known limits"; production load figures, Sandbox CPU time per job, and untested corners of the spike (Fluid compute off, the 300 s limit itself, git clone under the network policy). Settled by the 2026-11 spike: start-up 0.52 s, limits, a continuation to 270 s, egress policy, Hobby terms (personal or non-commercial). Settled: the tier is Standard, confirmed by Markus on 2026-11-13, with a security review on the gate |

## 8. Sources

* Vercel pricing: <https://vercel.com/pricing> (verified)
* Vercel Sandbox pricing and limits: <https://vercel.com/docs/vercel-sandbox/pricing> (secondary for the Hobby figures)
* Vercel Functions limits: <https://vercel.com/docs/functions/limitations> (secondary)
* Vercel MCP: <https://vercel.com/docs/agent-resources/vercel-mcp> (secondary)
* Vercel April 2026 incident: <https://vercel.com/kb/bulletin/vercel-april-2026-security-incident> (summary read via search)
* Railway Serverless: <https://docs.railway.com/deployments/serverless> (summary read via search)
* Railway Sandboxes: <https://docs.railway.com/guides/code-execution-sandboxes> (summary read via search; beta status secondary)
* Railway October 2026 incident: <https://blog.railway.com/p/preliminary-report-october-security-incident> (summary read via search)

## 9. Revision notes

* **2026-12-02, project-end capture** (covers PRs 26 to 45; see the banner). Added entries 13 to 19, the 2026-12-02 bullets in sections 1, 5 and 6, and new rows in section 7. Corrected stale text: the re-analyse deviation row and concept 12 (curated repos now have "Check for new commits"), the parked spec-wording finding (fixed by PR 34), and the cargo size and file-count figures.
* **Accuracy-drift check, same date:** a fresh read-only agent ran both checks. New content: 4 overstatements or imprecisions found and fixed (2D label counts on express, who saw the 3D results, one lookup versus three API calls, the unsupported "five Sonnet passes" count), plus the PR 38 placement in the banner. Existing entries: 3 stale items found and fixed (re-analyse row, cargo 0.88 MB to 0.89 MB, cargo file count after the PR 43 rebuild). No wrong PR numbers or dates, no ASCII art. Not checked by it: the test count (no dependencies installed) and Vercel's live state.
* **2026-12-07, interview-guide capture** (covers PRs 46 to 72; see the banner). Added entries 20 to 22, two bugs in section 6, two process bullets in section 5 and three rows in section 7. Updated stale text: the banner and production commit, the test count, the dependency and ESLint bullet, the owed-checks bullet and the scope bullet. Accuracy-drift check: see the next bullet.
* **Accuracy-drift check, 2026-12-07:** a fresh read-only agent ran both checks. New content: 8 items found and fixed (the count of follow-up PRs, what the motion guard test actually inspects, an over-strong "never jumps", an untraced `fade` attribution, "not verified for the canvas" on PRs that said otherwise, PR 50 listed as merged, the test count, and the svelte swap date, where PR 67 says 2026-12-07 and the spec says 2026-12-06; the guide now cites the merge date). Existing entries: 1 stale item (the concept 13 talking point still said svelte stays on the old rule). No wrong PR numbers beyond those, no ASCII art. Not checked: that the production deployment runs commit f92a1e9 (the deploy list does not show commits; the timing matches).
