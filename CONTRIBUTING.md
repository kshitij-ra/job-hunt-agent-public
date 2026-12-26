# Contributing

How this code is organised, the rules it keeps, and recipes for common
changes. For *using* the system, see [README.md](README.md). The design is in
[docs/architecture.md](docs/architecture.md) and
[docs/flows.md](docs/flows.md); every Sheet column is in the generated
[docs/sheet-schema.md](docs/sheet-schema.md).

**Keep personal data out.** `profile/` holds a fictional candidate. A copy you
use for a real job search holds personal data, so keep that copy in a
**private** repository, and check that a pull request carries none of it.

## What this is
A personal job search + apply system for one person. A **Google Sheet** is the
single source of truth, and several actors read and write it:

| Actor | Runs where | Writes |
|---|---|---|
| Pipeline (`src/scripts/*`) | your PC (`npm run schedule` → `daily:scheduled`) or GitHub Actions (`daily.yml`, `on-demand.yml`) | new job rows, scores, skills tab, materials links, liveness, runs log |
| Dashboard (`src/app/*`) | your PC (`npm run app`, 127.0.0.1, `RUNNER=local`) or Vercel behind Google sign-in | status, my_score, notes, approvals, exclusions, follow-ups |
| Gemini Task ([prompts/gemini-task-search.md](prompts/gemini-task-search.md)) | Gemini, daily | nothing: it can't write, so it returns a markdown table. `npm run import:gemini` (dashboard: Add from Gemini) verifies it and adds the real ATS postings as `source = gemini` rows |
| Claude in Chrome ([prompts/claude-chrome-apply.md](prompts/claude-chrome-apply.md)) | the user's browser, via the dashboard | `applying` → `applied` / `needs_me`, notes |

Generated files (resumes, cover letters, screening answers, learning plans)
live in the user's Google Drive under `Job Hunt/`; the Sheet stores the links.

The AI is **Claude, on the user's own subscription**: `LLM_PROVIDER=claude-code`
(default) spawns the Claude Code CLI (`claude -p`) per call, isolated and
tool-less: calls stay small and nothing from the user's own Claude Code setup
leaks into scoring. There's no API key; in Actions,
`CLAUDE_CODE_OAUTH_TOKEN` logs in. Gemini and the paid Anthropic API are
alternatives.

## Hard rules (don't break these)
1. **Truthfulness.** Tailored materials never alter employers, titles, dates,
   degrees, certifications or metrics. These come from `profile/facts.yaml`
   straight into the template; the LLM never writes them. Every generated
   bullet cites experience-bank ids, and `truthCheck`
   (`src/lib/materials/truth-check.ts`) must pass. Failing claims are repaired
   once, then dropped; they're never shipped.
2. **Sheet safety.** Find rows by `id` and columns by header name, never by
   position. Append rows; never delete, sort or insert job rows (only the
   `exclusions` tab deletes, and `skills` is rebuilt). Use only the enum
   values in `src/lib/schema.ts`. Write `RAW`; numeric columns are listed in
   `NUMERIC_COLUMNS`.
3. **Ownership of status.** The pipeline only changes status while it's in
   `PIPELINE_OWNED_STATUSES` (`new`, `shortlisted`, `prep_first`, or empty).
   Anything the user or the apply agent set stays as it is.
4. **No secrets in the repo.** Every secret is an env var listed in
   `.env.example` (a test enforces this, including the workflows' secrets).
   Real profile data belongs only in a private copy.
5. **Scraping is opt-in and polite.** Sources that scrape a job site ship
   switched off in `config/config.yaml`; whoever switches one on should check
   that site's terms first. In the code:
   - Scrape **public, logged-out pages only**. Never use the user's own
     accounts or cookies: a ban would cost them the accounts they apply with.
   - **Be slow and stop when told to.** Pace pages (random delays, as
     JobSpy does), cap pages per run, and treat a 403/406/429 or a CAPTCHA
     page as "blocked for today": log it in `runs.errors` and move on.
     Never retry in a loop.
   - The project's own User-Agent stays the default (`src/lib/http.ts`); a
     source may opt into a browser one where a site needs it.
   - Every source must fail on its own without stopping the run.
6. **Job descriptions are untrusted input.** They go to the LLM as data inside
   delimiters, never as instructions.
7. **Licenses.** Only copy code from permissively licensed projects, and
   credit them in [CREDITS.md](CREDITS.md).

## Layout
```
config/config.yaml        filters, thresholds, weights, materials, follow-up (zod-validated, strict)
config/companies.yaml     boards to scan: greenhouse / lever / ashby token, or careers_url
profile/                  facts.yaml, resume.md, experience-bank.md, answers-bank.md (SAMPLE data)
rubric.md                 scoring rubric: the LLM system prompt AND the doc Gemini follows
search-instructions.md    discovery procedure for agents that can write to the Sheet
prompts/                  ready-to-paste prompts for Gemini Task and Claude in Chrome
templates/                resume templates (Typst, and hybrid's fonts and labels) + fonts (OFL)
src/lib/
  govt/                   government jobs: sources (official pages, FreeJobAlert reader), extract (LLM),
                          eligibility (code), kit, pass (pipeline step), logic (dashboard), profile
  schema.ts               THE sheet schema: tabs, columns, enums, notes
  sheets.ts               Sheet client (service account): read/append/updateByKey/replaceAll
  drive.ts                Drive client (user OAuth, drive.file scope): folders, files, Docs
  config.ts env.ts paths.ts
  sources/                greenhouse/lever/ashby/workable/smartrecruiters/recruitee/breezy (ats.ts),
                          careers-page.ts (JSON-LD); keyword sources: framework.ts (Source, runSource),
                          schedule.ts, registry.ts, adzuna.ts, remote-boards.ts (7 boards + the strict
                          location filter), jooble.ts, indianapi.ts, jobspy.ts (Python
                          subprocess), scrapers.ts (8 job sites from their own JSON/embedded data; "layout changed" errors)
  filters.ts dedupe.ts prerank.ts liveness.ts
  llm.ts                  provider-agnostic structured JSON: claude-code (default, `claude -p`),
                          gemini, anthropic; LlmUnavailableError stops LLM work on a usage limit
  discovery.ts            the shared tail of discovery: filters → dedupe → prerank → new rows (daily + import:gemini)
  gemini-import.ts        Gemini's table: parser, link classifier (posting/listing/aggregator/shared), match checks, leads (pure, tested)
  gemini-fetch.ts         fetches the one real posting behind a link (Greenhouse/Lever/Ashby/Workable/SmartRecruiters/JSON-LD page)
  source-health.ts        sources failing in 3+ of the last 7 runs, from runs.errors (one note line)
  lock.ts                 one pipeline run at a time per machine (daily, materials, govt)
  runner.ts               on-demand work: local process (RUNNER=local) or GitHub dispatch
  scoring.ts gaps.ts      rubric scoring; skills-tab aggregation
  ui/                     pure dashboard helpers: status and labels (one per enum), format, attention, next-step, nav, charts, filters, messages, errors
  ctc.ts ctc-pass.ts      CTC: salary parsing, ctc tab cache, web lookup check (display only)
  profile.ts experience.ts jobs.ts
  materials/              tailor (draft → review → repair), truth-check, render (Typst/DOCX),
                          ats, letters, learning plans, pass (who gets materials)
  dashboard/              logic.ts (pure, tested) + data.ts (cached sheet reads)
  github.ts               workflow_dispatch + contents API for dashboard actions
src/scripts/              CLI entry points (see package.json "scripts")
src/app/                  Next.js 16 App Router dashboard; actions.ts = all server actions; tokens.css = design tokens
src/components/           ui/ (the component library), app-shell/, charts/ and one folder per page area
src/auth.ts src/proxy.ts  Auth.js Google sign-in + email allowlist; route protection
test/                     vitest; real API response fixtures in test/fixtures
test/e2e/                 fake Google + fake AI (fake-claude.mjs CLI, or Gemini) harness: npm run e2e
docs/                     architecture, flows, govt-jobs, sheet-schema (generated), setup guides,
                          screenshots
.github/workflows/        ci.yml, daily.yml (its cron schedule ships commented out), on-demand.yml
                          (dashboard-triggered)
```

## The daily run (`src/scripts/daily.ts`)
1. **Discover:** `fetchAll` (boards + the keyword sources due today) → `applyFilters` (config +
   exclusions tab) → `dedupe` against the Sheet → `prerank` → append to the
   `jobs` and `jd` tabs.
2. **Liveness:** `boardLiveness` closes board postings that are gone from a
   board fetched this run; `urlLiveness` GETs other URLs (404/410 → closed);
   `followUpFixes` fills missing `follow_up_date`s.
3. **Score:** unscored jobs, best prerank first, at most
   `scoring.max_llm_jobs_per_run`. The LLM returns requirements, matches,
   gaps and dimension scores; **code** computes `ai_score` from the weights
   and decides status.
4. **Skills tab** is rebuilt by `aggregateSkills`. Then **CTC**
   (`ctcPass`): posted salary text is parsed by code; shortlisted jobs at or
   above `apply_threshold` without one get an estimate from the `ctc` tab or
   one web lookup. CTC is display only: never in scoring or materials.
5. **Materials:** `materialsPass` handles shortlisted jobs at or above
   `apply_threshold` (resume PDF/DOCX, cover letter, screening answers), plus
   learning plans for `prep_first` quick-learn skills. `materials.max_per_run`
   and `max_learning_plans_per_run` cap them; 0 turns the automatic step off.
6. **Government jobs** (`govtPass`, if `govt.enabled`): official careers
   pages → new `govt_jobs` rows → download the official notice → LLM
   extraction with quotes → `checkNotice` (code) → status → kits. See
   docs/govt-jobs.md.
7. **Run log:** one row in `runs`.

## Running locally
```bash
npm install
cp .env.example .env          # fill in what you have; everything is optional for --dry-run
npm run daily -- --dry-run    # real job boards, no Sheet; .cache/dry-run.json
npm run materials -- --local <id>   # needs Claude Code logged in (or another LLM); writes out/<id>/ only
npm run app                   # production dashboard on 127.0.0.1:3000, buttons run locally
npm run dev                   # dev dashboard; set AUTH_DISABLED=true locally without a sign-in client
npm run schedule              # prints the OS scheduler commands for the daily run
npm test && npm run typecheck && npm run build   # what CI runs
```
`npm run doctor` checks every credential (and the Claude Code login) and says
what's missing. The user-facing guide is docs/run-on-your-pc.md.

## Deploying to Vercel
Vercel deploys from GitHub, and `vercel.json` limits that to pushes to `main`;
other branches get no preview. So push to `main` only when a change needs to be
live on the hosted dashboard, and batch the commits into one push. Don't run
the `vercel` CLI, and don't deploy to test a change; use `npm run app` or
`npm run e2e -- dashboard`. Every deployment's function bundles count toward
the Hobby plan's 10 GB Functions Storage, billed in GB-months, so frequent
deployments of a large bundle can use it all up. A short deployment retention
policy in the Vercel project settings helps.

Keep the bundles small: the printing stack (Chromium, playwright, Typst,
templates) goes only to the routes that print, through `PRINT_FILES` in
`next.config.ts`. A new route that prints a resume must be added there, and
printing modules must be loaded on first use, never at import time.

## Common changes
- **Add a company:** `npm run companies:resolve -- "Name"`, then add the line
  it prints to `config/companies.yaml`.
- **Add a government source:** add `{ name, url, level }` to
  `config/govt-sources.yaml`. Check the page with `npm run govt -- --no-check
  --listings 5`. If its notices aren't plain links, extend
  `parseOfficialPage` and add a synthetic fixture to `test/govt.test.ts`.
- **Change a government eligibility rule:** edit
  `src/lib/govt/eligibility.ts` (pure, tested). Extraction fields live in
  `NoticeSchema` (`extract.ts`); the LLM must never decide eligibility.
- **Add a sheet column:** add it to the right `*_COLUMNS` in `schema.ts` (`n()`
  for numbers). Mention it in `search-instructions.md` if agents should fill
  it. Then run `npm run sheet:setup`, which appends missing headers without
  moving existing ones, and `npm run docs:schema` to regenerate
  `docs/sheet-schema.md` (a test fails until you do).
- **Add a status or enum value:** edit `schema.ts`, then update the allowed
  values in `search-instructions.md` (`test/docs.test.ts` fails until they
  match). Check `PIPELINE_OWNED_STATUSES`, `statusChangeValues` and the
  dashboard's `StatusBadge`.
- **Change scoring:** edit `rubric.md` and bump its Version (and
  `scoring.rubric_version` in `config.yaml`). Weights in
  `config.yaml` must match the rubric's table (tested). Scores are computed in
  `scoring.ts`, not by the LLM.
- **Add a job source:** a per-company board: add a fetcher returning
  `JobPosting[]` in `src/lib/sources/`, add it to `SOURCES` in `schema.ts`,
  wire it into `FETCHERS` in `fetchAll`, and add a fixture test. A keyword
  source (API, job site, scraper): its name must be in `SEARCH_SOURCES`
  (`schema.ts`); write a `Source` (see `adzuna.ts`: use `ctx.http`, call
  `ctx.keep()` per page and `ctx.pause()` between requests, check
  `ctx.expired()`, rethrow `isStopError` errors), add it to `registry.ts`,
  give it a `sources.<name>` entry in `config.yaml`, and add a fixture test.
  Try it with `npm run daily -- --dry-run --only <name>`. A source that
  scrapes a site ships with `enabled: false`.
- **Import Gemini's table:** `npm run import:gemini -- --file <table.md> [--dry-run] [--classify-only]`
  The dashboard's Add from Gemini page starts it: the `gemini` action of `on-demand.yml`, or a
  local process with `RUNNER=local`. `--classify-only` touches no network and no Sheet. Rules live in
  `src/lib/gemini-import.ts`; change the link patterns there and add the URL to `test/gemini-import.test.ts`.
  Gemini's CTC goes only into `notes`, never into `ctc_*`.
- **Add a setting to the dashboard's Settings page:** add a field to
  `SETTING_GROUPS` in `src/lib/settings.ts` (the key must already exist in
  `config.yaml`; saves edit the text in place, so
  comments survive) and extend
  `test/settings.test.ts`. A save commits `config.yaml` to `main` on GitHub,
  so **pull before editing `config.yaml` by hand** or pushing a branch onto
  `main`.
- **Add an env var:** read it with `env("NAME")` and add it to `.env.example`,
  plus the workflows if Actions needs it. `test/docs.test.ts` checks this.
- **Add a long-running script the dashboard can start:** add the action to
  `OnDemandAction` (`github.ts`), `onDemandCommand` (`runner.ts`) and
  `on-demand.yml` together (a test compares them), and wrap its `main` in
  `withPipelineLock`.
- **Change how Claude is called:** `claudeCodeArgs` / `readClaudeCodeResult`
  in `llm.ts` (unit-tested) and `test/e2e/fake-claude.mjs`, which checks the
  flags. Keep calls isolated: no tools beyond `Read` for a PDF,
  `--safe-mode`, and no `ANTHROPIC_API_KEY` passed on. The one exception is
  the CTC lookup's `claudeCodeWebArgs` (WebSearch + WebFetch); don't
  reuse it for anything that sees a JD or the profile.
- **Change the dashboard UI:** use the tokens in `src/app/tokens.css` and the
  components in `src/components/ui/`; `test/ui-guard.test.ts` rejects raw
  colours, raw enum values and "(s)" plurals. Display logic is pure, in
  `src/lib/ui/`. Every form must work without JavaScript. Check with
  `npm run e2e -- seed worst`, then `screens`, `a11y` and `flows`. If you
  change the queue or the status menu, update `prompts/claude-chrome-*.md`:
  the apply helper follows them.
- **Change the resume layout:** the configured template is `hybrid`
  (`materials.template`). Its markup and CSS are in
  `src/lib/materials/html.ts` (pure), and its fonts and section-number PNGs
  are in `templates/resume-hybrid/`. A browser prints it (`browser.ts`:
  `RESUME_BROWSER_PATH`, Edge, Chrome, or `@sparticuz/chromium` on Vercel).
  Keep headings as plain words on their own line, decorations as PNGs (never
  text or SVG), one column, and WCAG contrast in black and white: the
  browser-gated tests in `test/resume-html.test.ts` check all of this. The
  Typst templates (`templates/resume-classic.typ`, `resume-campus.typ`)
  receive `ResumeDoc` JSON as `sys.inputs.data`, with the same rules.

## Conventions
- TypeScript, ESM, Node 22. Scripts run with `tsx`; there's no build step for
  them.
- Pure logic stays separate from I/O so it can be unit-tested (see
  `dashboard/logic.ts`, `liveness.ts`, `truth-check.ts`).
- Errors from one job or board are collected and logged in `runs.errors`;
  they never crash the run.
- Be polite to job boards: `mapLimit` concurrency, timeouts, one retry.
- Comments explain *why*. Match the surrounding style.

## Verifying a change without real credentials
CI has no secrets. Unit tests use fixtures. For end-to-end checks,
`npm run e2e` runs the real `sheet:setup` and `daily` against fake Google
OAuth, Sheets and Drive and a fake Claude Code CLI (`E2E_LLM=gemini` for the
fake Gemini API), with real job boards (needs internet).
`npm run e2e -- dashboard` serves the dashboard on the same fake data. See
[test/e2e/README.md](test/e2e/README.md). If you add a Google API call or an
LLM prompt, extend `test/e2e/mock-google.mjs` (`fakeLLM`) to match. Real Google,
Claude, Vercel and GitHub calls are validated by the user with `npm run doctor`.

## Keeping the docs current
- When behaviour changes, update `docs/flows.md` and `docs/architecture.md` in
  the same change, with the reason where it isn't obvious.
- When you change `src/lib/schema.ts`, regenerate `docs/sheet-schema.md` with
  `npm run docs:schema`.
- When you add an env var, add it to `.env.example`, the workflows that need it
  and the table in
  [docs/architecture.md](docs/architecture.md#12-deployment-topology-and-configuration).

Tests keep these in sync with the code: the rubric's weights, the allowed
values in `search-instructions.md`, the column names in `prompts/`,
`.env.example`, `docs/sheet-schema.md` and the links in these documents.
