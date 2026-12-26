# End-to-end smoke test (no accounts needed)

Runs the **real** scripts and the **real** dashboard against **fake** Google
Sheets and Drive and a fake AI (the Claude Code CLI or the Gemini API), while
fetching jobs from the **real** public job boards. Use it to check a change
end to end before pushing, or to look at the dashboard with data before you
have any credentials.

```bash
npm run demo                 # everything: pipeline (first time) + demo states + dashboard
npm run e2e                  # sheet:setup + daily run (discover → score → materials)
E2E_LLM=gemini npm run e2e   # the same through the fake Gemini API
npm run e2e -- pipeline 12   # same, scoring up to 12 jobs
npm run e2e -- seed          # move a few rows through the life cycle (applied, interview, ...)
npm run e2e -- report        # summary of the fake Sheet and Drive
npm run e2e -- dashboard     # dashboard at http://localhost:3100 (sign-in off), same data
npm run e2e -- reset         # start over
npm run e2e -- seed worst    # offline: replace the fake data with ~150 worst-case jobs, 20 notices, 30 runs
npm run e2e -- seed scale    # the same plus 1,284 synthetic jobs (performance checks)
npm run e2e -- materials [id]   # offline: worst-case data + the real materials script for one job (configured template, e.g. hybrid via Edge/Chrome); fails if no PDF reaches the fake Drive
npm run e2e -- screens [label]   # screenshots of every page (needs a browser)
npm run e2e -- a11y [--strict]   # axe-core on every page, light and dark
npm run e2e -- flows             # click through the main flows (status, bulk exclude, palette, phone nav); replaces the fake data with a fresh `seed worst`
```

It needs internet access for the job boards. It isn't run in CI, because
live boards change.

## UI checks (screenshots and accessibility)
These drive a real browser against the dashboard on the fake data. They
start (and stop) their own `next start` on port 3100, or reuse one that is
already running there. Run `npm run e2e -- seed worst` first for an offline,
worst-case dataset, or use the demo data.

- **`npm run e2e -- screens [label]`** writes PNGs to
  `.cache/screens/<label>/` (default label `latest`): every route (the job
  and notice detail pages use the first id found on the list pages) at
  1440×900 and 390×844, light and dark, viewport and full-page
  (`<route>-<desktop|mobile>-<light|dark>[-full].png`), plus an `index.html`
  contact sheet that flags pages with sideways scroll. Options:
  `--only=jobs,queue`, `--full=0`.
- **`npm run e2e -- a11y`** runs axe-core (WCAG 2.0/2.1 A and AA plus
  best-practice) on the same routes in both themes and prints violations
  grouped by rule. Without a flag it compares with
  `test/e2e/a11y-baseline.json` and fails only on **new** violations (route,
  theme, rule and selector). `--strict` fails on any violation; `--update`
  rewrites the baseline; `--only=jobs` limits the routes. The baseline was
  taken on `seed worst`, so use that data when comparing.
- **Browser:** `playwright-core` (a dev dependency) uses its own Chromium if
  installed (`npx playwright-core install chromium`), else an installed
  Chrome or Edge, else a Chromium from Playwright's browser cache.
- **`/dev/ui`** (the component catalogue) is one of the routes: `/dev/ui?dev=1&data=worst`. It is open here because the harness runs with sign-in off.
- **Worst-case data** comes from `test/fixtures/ui-worst-case.ts` (pure,
  deterministic, fake names and `example.com` only). `seed worst|scale`
  replaces `.cache/e2e/state.json` and needs no network.

## How it works
- `mock-google.mjs` is loaded with `NODE_OPTIONS=--import`. It replaces
  `fetch` for `*.googleapis.com` and keeps state in `.cache/e2e/state.json`
  (git-ignored):
  - **OAuth:** any token request succeeds.
  - **Sheets:** an in-memory spreadsheet that supports what `src/lib/sheets.ts`
    uses: metadata, `values` get/put/append/clear, `values:batchUpdate`, and
    `batchUpdate` add/delete sheet and delete rows.
  - **Drive:** files and folders with names, parents and content, covering
    list/get/create/update and multipart or media uploads.
  - **The AI:** `fake-claude.mjs` stands in for the Claude Code CLI (the
    default provider; `run.mjs` points `CLAUDE_BIN` at it) and checks the
    flags it gets. `E2E_LLM=gemini` uses the fake Gemini API instead. Either
    way, each prompt is recognised by a phrase in its system instruction, and
    a fixed JSON answer is returned.
    - Scores cycle through 88 / 72 / 55 / 40, so one run produces
      `shortlisted`, `prep_first`, `new` and `excluded` jobs.
    - The fake tailored resume uses the first bullet of each entry in
      **your** `profile/experience-bank.md`, verbatim, so it passes the truth
      check with any profile.
    - Government notices: the official pages and notices are **real**; the
      fake extraction copies quotes from the real notice text, with made-up
      criteria sized to the sample profile (every third notice has an age
      limit you fail). The pipeline mode keeps the government step small
      (`--govt-listings 6 --govt-limit 3`).
- `seed` (part of `demo`) edits the fake Sheet so every page has data:
  - jobs: ready_to_apply (approved), applied with a follow-up due,
    interview, rejected, needs_me;
  - govt: ready_to_apply, applied;
  - one skill: learning.

  Rows it touches get the note `[demo data]`.
- The dashboard is rebuilt automatically when files in `src/`, `config/`,
  `profile/` or `templates/` are newer than the last build.
- It works on Windows, macOS and Linux (`--import` takes a `file://` URL, and
  `npx` runs through a shell on Windows).
- `run.mjs` sets fake credentials (a throwaway RSA key is generated each run,
  so nothing secret is stored), then runs the normal commands.
- In dashboard mode, `MOCK_WINDOW=0` patches gaxios' fetch adapter instead of
  defining a global `window` (which would break React rendering), and
  `AUTH_DISABLED=true` skips sign-in. That only works off Vercel.
  `RUNNER=local` makes the dashboard's Generate / Regenerate / Re-score /
  Read again buttons start the scripts on your computer (logs in
  `.cache/logs/`), as `npm run app` does.

Generated files are also written locally to `out/<job id>/` (git-ignored), so
you can open the PDFs.

## When you change the code
- **A new Sheets or Drive call** that the fake doesn't handle throws
  `unhandled …`. Add it to `mock-google.mjs`.
- **A new LLM prompt:** add a branch to `fakeGemini()` that matches a phrase
  from its system instruction and returns JSON for its schema.
