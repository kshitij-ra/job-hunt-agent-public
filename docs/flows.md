# Flows

Every end-to-end flow, step by step, with the code that does each step. The
design behind them is in [architecture.md](architecture.md).

- [Daily run](#daily-run)
- [Liveness check](#liveness-check)
- [Scoring one job](#scoring-one-job)
- [Materials for one job](#materials-for-one-job)
- [Learning plans](#learning-plans)
- [Review and approve](#review-and-approve)
- [Regenerate with instructions](#regenerate-with-instructions)
- [Hand-edit and re-export](#hand-edit-and-re-export)
- [Apply with Claude in Chrome](#apply-with-claude-in-chrome)
- [Mark a skill learned](#mark-a-skill-learned)
- [Follow-ups](#follow-ups)
- [Exclusions feedback loop](#exclusions-feedback-loop)
- [Gemini Task run](#gemini-task-run)
- [Gemini import](#gemini-import)
- [Government jobs: daily step](#government-jobs-daily-step)
- [Government jobs: apply](#government-jobs-apply)
- [Sign-in](#sign-in)
- [Changing the profile or config](#changing-the-profile-or-config)

---

## Daily run
Triggers:
- **on your PC:** the scheduler set up by `npm run schedule` runs `npm run
  daily:scheduled` at 07:40 and at log-on. It skips the run if today's has
  already succeeded and logs to `.cache/logs/`
  ([run-on-your-pc.md](run-on-your-pc.md));
- **on GitHub:** `.github/workflows/daily.yml`, by hand (Actions → daily → Run
  workflow, with optional flags), or on a schedule once you turn it on in your
  private copy ([setup-actions.md §4](setup-actions.md#4-turning-on-and-changing-the-schedule)):
  02:10 UTC (07:40 IST), with backups at 10:13 and 12:47 IST that skip if a run
  already succeeded that day;
- **by hand:** `npm run daily`.

Entry point: `src/scripts/daily.ts`. It waits for any other pipeline run on
the same machine first (`withPipelineLock`).

Every AI step uses `getLLM()`, which is Claude Code (`claude -p`) on your
subscription by default. If the plan's usage limit is reached, scoring,
materials and government checks stop calling it, and the rest waits for the
next run.

```mermaid
sequenceDiagram
  autonumber
  participant A as GitHub Actions
  participant D as daily.ts
  participant B as Job boards
  participant S as Sheet
  participant L as LLM
  participant G as Drive
  A->>D: npm run daily
  D->>S: read jobs, jd, exclusions, runs
  D->>B: fetchAll: boards (5 at a time), then keyword sources due today (3 at a time, each time-boxed, quota from runs.source_calls; jobspy_* spawn scripts/jobspy_run.py once per term x place)
  D->>D: applyFilters → dedupe → prerank
  D->>S: append new rows to jobs + jd
  D->>S: liveness + follow-up fixes (updateByKey)
  loop up to max_llm_jobs_per_run unscored jobs, best prerank first
    D->>L: scoreJob (rubric.md + profile + JD)
    D->>D: gates, weighted score, status
    D->>S: write scores (every 10 jobs) + history
  end
  D->>S: rebuild skills tab
  D->>S: CTC: parse posted salary text (code) into ctc_* columns
  loop up to 5 shortlisted jobs ≥ apply_threshold with no posted CTC (ctcPass)
    D->>S: ctc tab entry < 90 days old? copy it
    D->>L: else one web lookup (company + title + city only; WebSearch/WebFetch)
    D->>D: checkEstimate: 1–200 LPA, min ≤ max, a source URL
    D->>S: ctc tab row + job's ctc_* (estimate, or none if rejected)
  end
  loop up to materials.max_per_run eligible jobs (materials pass)
    D->>L: draft, review, (repair), cover letter, screening
    D->>G: PDF, DOCX, resume.json, Docs
    D->>S: links, ATS score, truth_check, materials_status=ready
  end
  D->>L: learning plans (≤ max_learning_plans_per_run new skills)
  D->>G: Learning plan + Prep plan Docs
  D->>S: append runs row
  A->>G: npm run docs:sync (Instructions folder)
```

Flags: `--dry-run`, `--limit N`, `--ids a,b`, `--no-discover`, `--no-score`,
`--no-materials`, `--no-liveness` and `--only <source>` (one keyword source,
a board type, or `boards`; it skips liveness and government jobs, and
overrides the source's `enabled` and `days` but not its monthly cap). The
runs row records `source_calls`, and is written even if a later step fails.
Keyword sources are job APIs, remote boards and scrapers (JobSpy and
`scrapers.ts`, off by default: check a site's terms before you switch it on);
a scraped page whose data structure is gone logs "layout changed: ..." for that
page and the source carries on with its other pages.
On a dry run, sources with a `monthly_cap` are skipped (their calls couldn't
be recorded).

**Source health.** When the runs row is written, `source-health.ts` looks at the
last 7 discovery runs (this one included) in the `runs` tab. A source with the same
problem (blocked, layout changed, skipped, stopped at its time budget, or another
error) in 3 or more of them adds one line to `runs.errors`: `source health:
jobspy_naukri blocked in 4 of the last 7 runs`. Monthly-cap skips don't count. No
schema change; a source that stopped working shows up there. `npm run discover` is `--no-score` and
`npm run score` is `--no-discover`.

**CTC step** (`src/lib/ctc-pass.ts`, after the skills tab). Code parses the
`salary` text of every job without a CTC (`parseSalary`). Shortlisted and
ready-to-apply jobs at or above `apply_threshold` with no posted figure get
an estimate: from the `ctc` tab when its entry (company + role family +
city) is under `ctc.cache_days` old, else one web lookup, at most
`ctc.max_lookups_per_run`. A rejected answer
sets `ctc_basis = none` (not retried; clear the cell to retry); an error
leaves the job for the next run; a usage limit stops the lookups. Lookups
are skipped with `--no-score` and `--only`. CTC never changes the score or
the materials.

## Liveness check
Runs inside discovery (`src/lib/liveness.ts`). It checks jobs you could still
apply to: `new`, `shortlisted`, `prep_first`, `ready_to_apply` and `needs_me`.

1. **Board jobs** (Greenhouse, Lever, Ashby, Workable, SmartRecruiters, Recruitee,
   Breezy). The run has already fetched the whole board.
   - Posting id missing from a board fetched successfully → `closed`.
   - Back on the board → `live`.
   - The board fetch failed → no change.
2. **Other sources**, at most 30 URLs per run: a GET of `url` (skipped if
   robots.txt disallows; Adzuna excepted).
   - 404/410 → `closed`;
   - 200 → `live`;
   - anything else → no change.
3. **Follow-up fixes.** An `applied` job with an `applied_date`, but no
   `follow_up_date` or `response_date`, gets `follow_up_date = applied_date +
   follow_up.days`.

Effects:
- closed jobs get no new materials (`eligibleForMaterials`);
- the job page and the apply queue show "Posting appears closed";
- the run's count goes in `runs.closed`.

## Scoring one job
`scoreJob` in `src/lib/scoring.ts`.

1. `sanitizePosting(jd)`: strip invisible characters; collect
   instruction-shaped lines.
2. `yearsRequired(jd)`: parse "N+ years … experience".
3. Build the prompt.
   - System: `rubric.md` + output rules + thresholds.
   - User: today's date, the profile with computed tenure, preferences, job
     metadata, notes (snippet, years asked, injection warning) and the JD in
     `<job_description>`.
4. `llm.generateJSON(ScoreSchema)`.
5. `enforceGates`: inferred ≤ meaningful; met/near_match ⇒ no gap; a missing
   gap type ⇒ medium.
6. `computeScore`: the weighted sum of the five dimensions.
7. `decideStatus`: excluded / prep_first / shortlisted / new.
8. `toSheetValues`: `ai_score`, `score_breakdown`, `confidence`,
   `eligibility`, `reasons`, `why_apply`, `matched_skills`, `missing_skills`
   (`skill (gap_type); …`), `quick_learn_skills`, `near_matches`, `red_flags`,
   `salary_location_fit`, `prep_needed`, `status`, `excluded_reason`,
   `scored_by`, `rubric_version` and `last_updated`.
9. In `daily.ts`:
   - `final_score = my_score || ai_score`;
   - status fields are dropped if the current status isn't pipeline-owned;
   - a status change appends a `history` row.

## Materials for one job
`produceMaterials` in `src/lib/materials/index.ts`.

1. Find or create the Drive folder `Job Hunt/Jobs/<Company> – <Role> (<id>)`.
   Load any previous `resume.json`, for its version number.
2. `generateResume` (`resume.ts`):
   1. `draftResume`: the LLM selects and rewrites bullets from the experience
      bank. Each bullet cites `source_ids`.
   2. `reviewResume`: a second call (hiring manager + fact checker) returns
      edits + notes. `applyEdits` applies them.
   3. `truthCheck`: deterministic. If there are P0 issues, `repairResume`
      gets them, then it's checked again.
   4. Still failing → `dropFailing` removes the offending bullets, falling
      back to the master summary/headline.
   5. `renderFitted`: `buildResumeDoc` (facts from `facts.yaml`) → PDF, then
      `trimOnce` until it fits `max_pages`. The PDF comes from Typst for
      `classic`/`campus`. For `hybrid` it's
      `renderHybridHtml` printed by a browser (Edge/Chrome, or
      `@sparticuz/chromium` on Vercel), one browser per pass, at
      most 12 renders per resume.
   6. `renderDocx`, `pdfText` → `atsCheck`.
3. `storeResume`: upload `Firstname_Lastname_Company_Role.pdf/.docx` and
   `resume.json`, plus local copies in `out/<id>/`.
4. `writeCoverLetter` → a Google Doc; its own claim check, where a P0 flags it.
5. `writeScreeningAnswers` → a Google Doc. Unknown answers become `NEEDS YOU`.
6. Return the Sheet values:
   - links, `resume_ats_score`, `ats_missing_keywords` and `truth_check`;
   - `drive_folder_link` and `materials_status = ready`.

`materialsPass` (`pass.ts`) picks which jobs get this treatment.
- Daily: up to `materials.max_per_run` (0 = off) jobs that are `shortlisted`, not
  closed, eligibility ≠ no, `final_score ≥ apply_threshold` and
  `materials_status` none. Best first.
- With `--ids`: exactly those jobs.

It sets `generating` before starting and `failed` on error, and appends
`history`.

## Learning plans
Also in `materialsPass`; skipped for `--ids` and `--render-only` runs.

1. Collect `quick_learn_skills` from `prep_first` jobs that have no plan yet.
2. Rank the skills by how many such jobs need them, and take the top
   `materials.max_learning_plans_per_run` (0 = no detailed plans).
3. `writeLearningPlan` → check every resource URL live → a Doc in `Job
   Hunt/Learning plans/`. Write `learning_plan_link` to the skills tab.
4. For each `prep_first` job without one, create a **Prep plan** Doc linking
   its skills' plans, and write `learning_plan_link` to the job.

## Review and approve
On the dashboard, at `/jobs/<id>` (`src/app/jobs/[id]/page.tsx`).

The card at the top says what to do next (`nextStep`). The status button beside
the title changes the status; excluding and "Needs you" ask for a reason.

1. **Overview** tab: score breakdown, requirements by gap type, near-matches,
   red flags, your own score.
2. **Materials** tab:
   - PDF preview (a Drive embed);
   - ATS score and missing keywords;
   - truth-check issues, each with severity;
   - stretch notes;
   - a diff of the tailored resume text against `profile/resume.md`.
3. **Approve** (`approveMaterials`):
   - needs `materials_status` ready or approved;
   - if `truth_check` is flagged, needs the "I reviewed the flagged claims"
     tick;
   - sets `materials_status = approved` and, from shortlisted, prep_first or
     new, `status = ready_to_apply`;
   - the job appears in `/queue`.

## Regenerate with instructions
1. On the job page, type instructions ("emphasize backend work") →
   **Regenerate** (`regenerate`).
2. The dashboard sets `materials_status = queued`, then `runOnDemand`
   (`src/lib/runner.ts`) starts the run:
   - **dashboard on your PC** (`npm run app`, `RUNNER=local`): it starts
     `src/scripts/materials.ts --ids <id> --instructions "…"` as a background
     process (Node + tsx, no shell), logging to `.cache/logs/`;
   - **dashboard on Vercel:** it calls `workflow_dispatch` for
     `on-demand.yml` with `action=materials`, `ids=<id>` and
     `instructions=…`. The workflow runs the same command.
3. The instructions go to the draft prompt.
4. A new `resume.json` version is created and the files are replaced in place
   (same links). `materials_status = ready`; approve again.

With neither `RUNNER=local` nor `GITHUB_TOKEN`, the dashboard shows the
equivalent command instead.

## Hand-edit and re-export
1. On the job page, edit the headline, summary, bullets and skills, then
   **Save & re-export** (`saveResumeEdits`).
2. On Vercel, with no AI:
   - load `resume.json` and apply the edits; bump `version`; append "hand-edited";
   - `rerenderResume` re-runs the truth check, the render (trimming to fit;
     on Vercel the hybrid template uses `@sparticuz/chromium`), DOCX and the
     ATS check, and re-uploads.
3. `materials_status = ready`, so re-approve. The edits are truth-checked
   like generated text.

`npm run materials -- --ids <id> --render-only` does the same from the
stored `resume.json`. The on-demand `render` action runs that command.

## Apply with Claude in Chrome
Prompt: [`prompts/claude-chrome-apply.md`](../prompts/claude-chrome-apply.md).

```mermaid
sequenceDiagram
  autonumber
  participant Y as You
  participant C as Claude in Chrome
  participant Q as Dashboard /queue
  participant P as Job page
  participant F as Application form
  C->>Q: first card (skip "materials not approved")
  C->>P: status = applying (lock)
  C->>C: download THIS job's resume PDF, open cover letter + screening Docs
  C->>F: open apply_url
  alt login / CAPTCHA / OTP / payment / PAN-Aadhaar / closed / unknown required question
    C->>P: status = needs_me + reason
  else
    C->>F: fill from profile, answers bank, screening answers
    C->>Y: summary of every field + "Submit this application? (yes / no)"
    alt yes
      C->>F: submit, confirm success
      C->>P: status = applied (+ applied_date, follow_up_date), note with confirmation
    else no
      C->>P: status = ready_to_apply, note with reason
    end
  end
```
At most 5 jobs per session. Knock-out questions are answered truthfully,
even when the answer disqualifies you. Internships never count as full-time
experience.

## Mark a skill learned
1. On `/skills`, **Mark learned** asks what you built (and a link).
2. `markSkillLearned`:
   - updates the `skills` row (`status = learned`, `evidence`,
     `date_learned`);
   - appends `### learned.<slug> | <Skill>` to `profile/experience-bank.md`.
     On your PC, it writes the local file (commit it if you also use
     Actions). On Vercel, it makes one commit via the GitHub contents API;
   - starts a `rescore` of the skill's `job_ids` (locally, or by dispatching
     `on-demand.yml`).
3. The re-score runs `npm run score -- --ids …` with the updated bank.
   The bank now contains the skill, so affected `prep_first` jobs usually
   become `shortlisted`.
   - In the same run, the materials pass generates materials for any that
     reach the apply threshold.
4. Vercel redeploys on the commit, so the dashboard sees the new bank.

Without GitHub configured, the dashboard tells you to add the entry yourself
and gives the score command.

## Follow-ups
- `applied` sets `follow_up_date = applied_date + follow_up.days` (7).
  The daily liveness step fills it in if the status was typed into the Sheet
  directly.
- `/followups` lists applied jobs that have no `response_date`, are under
  `max_follow_ups` (2) and are past their date (`followUpsDue`).
- **Followed up** (`markFollowedUp`): `follow_up_count + 1`, the next date =
  today + 7, and a note.
- **Got interview** or **Rejected** sets `response_date`; the job leaves the list.
- The Overview shows the response rate and calibration (response rate per
  score band).

## Exclusions feedback loop
1. Settings → add `{type: company|keyword|title|location, value, reason}`.
   Alternatively, bulk "Exclude company" on `/jobs` adds the company and sets
   its non-applied jobs to `excluded`.
2. The `exclusions` tab is merged with `config.yaml` excludes in every
   `applyFilters` call. Gemini Task reads the same tab.
3. Removing an exclusion deletes its row (the only tab rows are deleted
   from). Jobs already excluded stay excluded until you change them.

## Gemini Task run
Prompt: [`prompts/gemini-task-search.md`](../prompts/gemini-task-search.md).
Gemini can't make POST requests, so it **cannot write to the Sheet**.
It returns one markdown table, and the [import below](#gemini-import) turns the
good rows into jobs.

1. Read the Drive `Job Hunt/Instructions` docs: Search config, Companies,
   Candidate profile. These are refreshed by every daily run.
2. Search where the pipeline can't: companies' own careers sites, LinkedIn
   posts, new companies on public job boards, and government boards that block
   servers. Skip the boards and job sites the daily run already covers.
3. Return one table (`Source | Role | Company | Location | Exp Level | CTC /
   Estimate | Link`), one direct posting link per row, at most 25 rows. A row
   with no direct link has an empty Link cell.

## Gemini import
`src/scripts/import-gemini.ts` (`npm run import:gemini -- --file <table>
[--dry-run] [--classify-only]`), parsing and rules in `src/lib/gemini-import.ts`,
fetching in `src/lib/gemini-fetch.ts`. You paste the table into the dashboard's
**Add from Gemini** page, which starts the `gemini` action of `on-demand.yml`
(or a local process with `RUNNER=local`).

```mermaid
flowchart TD
  T[Gemini's table] --> P[parseGeminiTable: markdown, CSV or TSV]
  P --> C[classifyLink per row]
  C -->|none, listing, aggregator| R1[rejected, reason shown]
  C --> S{same link on 2+ rows<br/>with different jobs?}
  S -->|yes| R2[all of them rejected: shared]
  S -->|no| K{ATS posting the importer can read?}
  K -->|no: LinkedIn, Naukri, YC, ...| R3[rejected: unsupported]
  K -->|yes| F[fetch the one real posting]
  F -->|404, no JD| R4[rejected: fetch_failed]
  F --> M{company and title<br/>match the row?}
  M -->|no| R5[rejected: mismatch]
  M -->|yes| D[filters, dedupe against the Sheet, prerank]
  D --> A[new jobs and jd rows, source = gemini, found_by = gemini]
  C --> L[leads: ATS boards not in companies.yaml]
```

1. **Parse.** Pipe tables with bold/italics, text before and after, several
   tables; or CSV/TSV. Links as `[text](url)`, `<url>` or bare.
2. **Classify each link.** Posting (a specific job on Greenhouse, Lever, Ashby,
   Workable, SmartRecruiters, Recruitee, Breezy, Work at a Startup, LinkedIn,
   Indeed, Naukri, Instahyre, Cutshort, Wellfound, Foundit, Internshala, or a
   company page with a job id), listing (search or list pages), aggregator
   (nexisgrow, jobfound, hiredoor, ansly and similar reposting sites) or none.
   Any link used by two or more rows for different jobs is **shared** and
   rejects all of them: it can be right for at most one.
3. **Fetch.** Only Greenhouse, Lever, Ashby, Workable, SmartRecruiters and
   company pages with schema.org JobPosting data are read (same parsers as the
   daily run; Ashby and Workable fetch the board once). Other postings are
   `unsupported`: those sites are already searched by the daily run. A posting
   that 404s or has no description is `fetch_failed`; no JD text is invented.
4. **Verify.** The fetched company (API name or board id) and title must
   roughly match the row, else `mismatch`.
5. **Discovery tail.** Same filters, exclusions, dedupe and prerank as the daily
   run (`filterDedupeRank`), then rows are appended with `source = gemini` and
   `found_by = gemini`. A posting already in the Sheet from its own board is a
   duplicate. Gemini's CTC goes only into `notes`, marked unverified, never into
   the `ctc_*` columns.
6. **Leads.** Companies whose link is on an ATS board not in
   `config/companies.yaml` are printed as ready-to-paste lines, with the
   companies that had no usable link; both also go into the run's `runs.errors`
   as `gemini leads: ...`.
7. **Log.** One `runs` row (`import:gemini <file> | rejected: ... | gemini
   leads: ...`). Scoring happens in the next daily run.

The pasted table travels as a workflow input: GitHub allows 65,535 characters
for all inputs together, so the page refuses more than 60,000 (about 150 rows).

## Government jobs: daily step
`govtPass` in `src/lib/govt/pass.ts`. It runs inside `npm run daily` (after
materials) and in `npm run govt`. Design: [govt-jobs.md](govt-jobs.md).

```mermaid
sequenceDiagram
  autonumber
  participant D as govtPass
  participant O as Official sites
  participant F as FreeJobAlert (if on)
  participant S as Sheet
  participant L as LLM
  participant G as Drive
  D->>O: careers pages in govt-sources.yaml (robots.txt, own User-Agent)
  D->>F: list pages in govt.freejobalert_pages (a page with `states` keeps only those states' rows), browser UA
  D->>D: pre-filter (expired, results/admit cards, 10th/ITI-only; logged), rank by keywords
  D->>D: drop rows already in govt_jobs (FJA link, or advt no + organisation)
  loop up to 40 new rows, 2-4 s apart
    D->>F: detail page → official notice PDF, website, apply link only (its text is not kept)
  end
  D->>S: append new govt_jobs rows (doc_status pending)
  loop up to 15 notices, best rank first
    D->>O: download the official notice (PDF or page); if it won't connect, the PDF mirrored on FreeJobAlert/a CDN (doc_status mirror, "verify on ...")
    alt downloaded
      D->>L: extract criteria with quotes (PDF attached if scanned)
    else unreachable
      D->>L: extract from the listing summary once (retry later)
    end
    D->>D: checkNotice: age, relaxation, degree, exam, domicile, quote check
    D->>S: eligibility, dates, fee, status + govt_docs (text, extraction)
  end
  D->>S: deadline passed: new/shortlisted become missed
  D->>G: application kits for shortlisted notices (no LLM)
```

1. **Discover** (`fetchOfficialPages` → `parseOfficialPage`):
   - link texts, or the surrounding row or card header, become titles;
   - a notice's PDF and "Apply online" links are grouped;
   - results, schedules, cancellations and notices whose dates are all > 45
     days old are skipped;
   - `rankListing` orders the rest by keywords;
   - already known URLs or headlines are skipped.
2. **Check** (`fetchOfficialDoc`, `extractNotice`, `checkNotice`). An HTML
   notice page that links its advertisement PDF is followed to the PDF. Then:
   - `doc_status`: `fetched`, `scanned`, `unreachable` or `no_link`;
     `doc_attempts` counts retries (≤ `max_doc_attempts`);
   - `noticeValues` writes the columns. Status changes only from `new` or
     `shortlisted`: excluded organization → `excluded`; closed → `missed`;
     not eligible → `excluded`; eligible and relevant → `shortlisted`;
   - a duplicate (same organization + advertisement number) → `excluded`,
     "duplicate of g_…".
3. **Deadlines:** open notices past `application_end` become `missed`.
4. **Kits** (`writeKit`) for `shortlisted` / `ready_to_apply` notices
   without one, ≤ `kits_per_run`.

Dashboard counterparts:
- **Build application kit** and **Re-check eligibility** run on Vercel, with no LLM.
- **Read the notice again** starts `npm run govt -- --ids <id>`, locally or by
  dispatching `on-demand.yml` with `action=govt`.
- The bulk actions on `/govt` cover the same.

## Government jobs: apply
Prompt: [`prompts/claude-chrome-govt-apply.md`](../prompts/claude-chrome-govt-apply.md).

```mermaid
sequenceDiagram
  autonumber
  participant Y as You
  participant C as Claude in Chrome
  participant P as Govt notice page
  participant F as Official portal
  C->>P: check deadline + eligibility (asks you about each maybe)
  C->>P: status = applying
  C->>Y: please register / log in
  Y->>F: login, OTP, CAPTCHA
  C->>F: fill fields from the kit, upload scans from Drive Documents
  C->>Y: OTP, CAPTCHA, Aadhaar/PAN, declaration: you do these
  C->>Y: summary + Submit this application? (yes / no)
  Y->>F: confirm, pay the fee
  C->>P: status = applied + application number + note
```
- Stops and marks `needs_me` on an unknown required field, a scan that
  doesn't meet the specs, a portal error or a closed notice.
- At most 3 notices per session.

## Sign-in
1. Any request → `src/proxy.ts`. With no session, it redirects to `/signin`.
2. **Sign in with Google** → Auth.js → Google.
3. The `signIn` callback allows the account only if it's `email_verified` and
   in `ALLOWED_EMAILS`. Otherwise `/signin?error=AccessDenied`.
4. Every server action and `/api/export` calls `requireUser()` again.

`AUTH_DISABLED=true` skips this locally only, and is ignored on Vercel.

## Changing the profile or config
| You change | Then |
|---|---|
| `profile/*` | Commit. The next daily run uses it and refreshes Gemini's copy. Vercel redeploys. Re-score specific jobs with `npm run score -- --ids …` or the dashboard's bulk **Re-score**. |
| `config/config.yaml` | The dashboard's Settings page edits the common values and commits them to `main`. By hand: pull first (a Settings save may have moved `main`), then commit. Validated on the next run (bad keys fail loudly). Try changes first with `npm run daily -- --dry-run`. |
| `config/companies.yaml` | `npm run companies:resolve -- "Name"`, paste the line, commit. |
| `rubric.md` | Bump its Version and `scoring.rubric_version`, keep the weights table equal to `config.yaml`, commit, re-score. |
| `profile/govt.yaml` | Use **Re-check eligibility** on `/govt` (bulk) or `npm run govt -- --recheck`. No downloads or AI. Then rebuild any kits you use. |
| `config/govt-sources.yaml` | Commit. New pages are read on the next run (robots.txt permitting). |
| `src/lib/schema.ts` | `npm run sheet:setup` (adds columns) and `npm run docs:schema`; update `search-instructions.md` if agents should fill it. |
