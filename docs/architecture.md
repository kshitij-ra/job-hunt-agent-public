# Architecture and design

How the whole system is put together and why. Read this first if you want
to understand or change it.

- Step-by-step behaviour of each flow: [flows.md](flows.md)
- Every Sheet column: [sheet-schema.md](sheet-schema.md) (generated)
- How to change the code: [../CONTRIBUTING.md](../CONTRIBUTING.md)

---

## 1. Goals and constraints
In priority order:

1. **Truthful applications.** Tailored resumes never alter employers,
   titles, dates, degrees, certifications or metrics: Indian background
   checks verify them with past employers. Every claim must trace back to
   the candidate's own files. Forms are never filled with invented answers.
2. **One source of truth.** A Google Sheet that every tool reads and
   writes: the pipeline, Gemini Task, Claude in Chrome and the dashboard.
3. **Free, and no API keys.** The AI is Claude, on your existing
   subscription, through the Claude Code CLI.
   Everything else is free: Google, public job boards, and optionally GitHub
   Actions and Vercel. It runs entirely on your PC, or on GitHub's
   servers. Gemini or a paid Anthropic key can replace Claude by setting one
   variable.
4. **Public APIs first, scraping opt-in and polite.** Company boards, APIs and
   feeds do the main work. Sources that scrape a job site (LinkedIn, Naukri,
   Indeed and others) ship switched off. When you switch one on, it reads
   public, logged-out pages only, slowly, and never uses your accounts: a ban
   would cost you the accounts you apply with. Check each site's terms first.
5. **A human gates every outward action.** Nothing is submitted without an
   explicit "yes".

## 2. System context

```mermaid
flowchart LR
  subgraph GH["GitHub (your private copy)"]
    repo["Code + config + profile<br/>rubric.md, search-instructions.md"]
    daily["daily run: your PC's scheduler<br/>or Actions daily.yml, 07:40"]
    ondemand["on-demand run: on your PC<br/>or Actions on-demand.yml"]
  end
  claude["Claude (your subscription)<br/>via the Claude Code CLI"]
  subgraph G["Google"]
    sheet[("Sheet<br/>jobs · jd · skills · exclusions · history · runs")]
    drive[("Drive folder Job Hunt<br/>Instructions · Jobs · Learning plans")]
    gemini["Gemini API (optional)"]
    task["Gemini Task<br/>(scheduled agent)"]
  end
  boards["Job boards<br/>Greenhouse · Lever · Ashby · Workable · SmartRecruiters · Recruitee · Breezy · Adzuna · remote boards · careers pages"]
  vercel["Dashboard<br/>npm run app on your PC,<br/>or Vercel at jobs.yourdomain"]
  you(("You"))
  chrome["Claude in Chrome"]

  daily -->|fetch| boards
  daily -->|score, write| sheet
  daily -->|files| drive
  daily -->|LLM| claude
  ondemand --> sheet & drive & claude
  daily -.->|or| gemini
  task -->|reads instructions| drive
  task -->|appends + scores| sheet
  you -->|Google sign-in| vercel
  vercel -->|read/write| sheet
  vercel -->|preview, re-export| drive
  vercel -->|starts locally, or workflow_dispatch| ondemand
  vercel -->|commit experience-bank.md| repo
  chrome -->|apply queue, status| vercel
  chrome -->|fills forms| boards
  repo -.->|auto-deploy| vercel
```

| Actor | Runs on | Reads | Writes | Defined in |
|---|---|---|---|---|
| **Pipeline** | your PC (`npm run schedule`) or GitHub Actions | job boards, Sheet, profile, config | Sheet rows, Drive files, run log | `src/scripts/`, `src/lib/` |
| **Dashboard** | your PC (`npm run app`, 127.0.0.1) or Vercel | Sheet, Drive | Sheet (status, scores, notes, approvals, exclusions); starts on-demand runs (locally, or GitHub dispatch); experience-bank entries | `src/app/`, `src/auth.ts`, `src/proxy.ts`, `src/lib/runner.ts` |
| **Gemini Task** | Google | Drive "Instructions" docs, the web | a markdown table of jobs (it can't write to the Sheet); the govt prompt may still add `govt_jobs` rows | `prompts/gemini-task-search.md`, `prompts/gemini-task-govt.md` |
| **Gemini import** | GitHub Actions (`on-demand.yml`, from the dashboard's **Add from Gemini** page) or your PC | the pasted table, the real postings on companies' ATS boards, Sheet | verified `jobs` + `jd` rows (`source` = `gemini`), a `runs` row with the leads | `src/scripts/import-gemini.ts`, `src/lib/gemini-import.ts`, `src/lib/gemini-fetch.ts` |
| **Claude in Chrome** | your browser | dashboard queue, Drive docs, application kits | statuses `applying` → `applied` / `needs_me`, application numbers, notes (via the dashboard) | `prompts/claude-chrome-apply.md`, `prompts/claude-chrome-govt-apply.md` |
| **You** | browser | everything | dashboard actions; the Sheet directly if you like | [../README.md](../README.md) |

## 3. Components

### 3.1 Code map
| Area | Files | Responsibility |
|---|---|---|
| Schema | `src/lib/schema.ts` | The single definition of tabs, columns, enums and notes. Everything else imports it. |
| Sheet client | `src/lib/sheets.ts` | Service-account JWT; `read`, `append`, `updateByKey` (finds rows by id at write time), `replaceAll` (skills tab), `deleteByKey` (exclusions only). Writes `RAW`; numeric columns become numbers. |
| Drive client | `src/lib/drive.ts` | User OAuth (`drive.file`); folders, file upserts, Markdown → Google Doc conversion, per-job folders. |
| Config | `src/lib/config.ts`, `config/*.yaml` | zod-validated, `.strict()`: unknown keys fail loudly. |
| Profile | `src/lib/profile.ts`, `src/lib/experience.ts`, `profile/*` | Loads facts (locked), resume, experience bank (entries with stable ids) and answers bank. Computes tenure in code. |
| Sources | `src/lib/sources/{ats,adzuna,careers-page,index}.ts` | Normalise every source into `JobPosting`. Errors are collected per board, never thrown. |
| Keyword sources | `src/lib/sources/{framework,schedule,registry}.ts` | The `Source` interface and runner (counted, block-detecting HTTP; time budget), weekday schedules and monthly quotas from `runs.source_calls` (Actions keeps no disk between runs, so the Sheet holds the count). |
| JobSpy | `src/lib/sources/jobspy.ts`, `scripts/jobspy_run.py`, `scripts/requirements-jobspy.txt` | LinkedIn, Indeed, Naukri, Glassdoor and Google Jobs through a Python subprocess (all off by default); pure parser and query planner. |
| Filters | `src/lib/filters.ts` | Title keywords and excludes, locations, remote regions, age, "N+ years", exclusions tab. No LLM. |
| Discovery tail | `src/lib/discovery.ts` | Filters → dedupe → prerank → new rows, shared by the daily run and `import:gemini`. |
| Source health | `src/lib/source-health.ts` | Reads the `runs.errors` of the last 7 runs and names sources that were blocked, skipped or "layout changed" in 3 or more; one line in `runs.errors`. |
| Dedupe | `src/lib/dedupe.ts` | Stable job id; cross-source, cross-run duplicate detection. |
| Pre-rank | `src/lib/prerank.ts` | IDF-weighted keyword relevance. Decides which jobs get LLM calls first. |
| Liveness | `src/lib/liveness.ts` | Closed-posting detection; fills missing follow-up dates. |
| LLM | `src/lib/llm.ts` | `generateJSON({system, prompt, schema})` for Gemini or Anthropic. Structured output, validation, fallbacks, pacing. `web: true` (the CTC lookup only) adds web tools. |
| CTC | `src/lib/ctc.ts` (pure), `src/lib/ctc-pass.ts`, `src/components/ctc.tsx` | Posted salary text → LPA; the `ctc` tab cache; the web lookup's prompt and the code check of its answer; the dashboard's CTC line. Display only: not in scoring or materials. |
| Scoring | `src/lib/scoring.ts`, `rubric.md` | Rubric prompt; gates; weighted score in code; status rules. |
| Gaps | `src/lib/gaps.ts` | Skills-tab aggregation, ranked by jobs unlocked. |
| Materials | `src/lib/materials/*` | Draft → review → truth check → repair → render → ATS check; cover letter; screening answers; learning plans; storage. |
| Dashboard | `src/app/*`, `src/lib/dashboard/{logic,data}.ts`, `src/lib/ui/`, `src/components/` | Server-rendered pages; server actions for every write; pure logic module (tested). |
| Government jobs | `src/lib/govt/{sources,extract,eligibility,kit,pass,logic,profile}.ts`, `src/app/govt/` | Official-page discovery, notice extraction (LLM), eligibility (code), application kits, dashboard pages. See [§15](#15-government-jobs) |
| GitHub | `src/lib/github.ts` | `workflow_dispatch` for on-demand.yml; contents API to append to `experience-bank.md`. |
| Scripts | `src/scripts/*.ts` | CLI entry points (`npm run …`). |
| Workflows | `.github/workflows/{ci,daily,on-demand}.yml` | CI; scheduled run; dashboard-triggered run. Daily and on-demand share the `pipeline` concurrency group. |

### 3.2 Where each piece runs
| Work | Runs on | Why there |
|---|---|---|
| Discovery, scoring, materials, learning plans | GitHub Actions | No time limits (a run is 5–15 min); free; same code as local. |
| Regenerate / re-score from the dashboard | GitHub Actions (`on-demand.yml`), started by the dashboard | Keeps LLM calls and long work out of Vercel's function time limits. |
| Hand-edit + re-export a resume | Vercel function | No AI involved; Typst compiles in milliseconds, so the user gets the new PDF immediately. |
| Dashboard pages | Vercel | Free Hobby tier, custom domain, auto-deploy from GitHub. |

## 4. Data model

### 4.1 The Sheet (source of truth)
Nine tabs; every column is listed in [sheet-schema.md](sheet-schema.md).

| Tab | Written by | Notes |
|---|---|---|
| `jobs` | everyone | One row per job, keyed by `id`. Rows are never deleted. |
| `jd` | pipeline, Gemini | Full JD text (≤ 45,000 chars; a cell holds 50,000). Kept separate so `jobs` stays fast to read. |
| `skills` | pipeline (rebuilt each run); dashboard (status, evidence) | Your columns survive rebuilds; learned/learning skills are kept even when no job lists them. |
| `exclusions` | dashboard, you | Merged with `config.yaml` exclusions at run time. The only tab rows are deleted from. |
| `history` | pipeline, dashboard | Append-only audit trail; shown on the job page. |
| `runs` | pipeline, Gemini | One row per run: counts per source, new jobs, duplicates, scored, closed, govt new/checked, errors. |
| `govt_jobs` | pipeline, Gemini, dashboard | One row per government notice: official links, eligibility, dates, fee, status, kit link, application number. |
| `govt_docs` | pipeline | The notice text used and the extraction JSON, so eligibility can be re-computed without the LLM. |
| `ctc` | pipeline | CTC estimates from web lookups, keyed by company + role family + city; reused for 90 days and copied into the jobs tab's `ctc_*` columns. |

**Job id.** `j_` + the first 10 hex characters of a SHA-1 of the normalised
`company|title|first specific city`. The same job found on two sources gets
the same id, and the id never changes.

**Writing rules.**
- Rows are found by `id` and columns by header name, at write time. Reordering
  columns or adding new ones never breaks anything.
- `sheet:setup` only appends missing columns.
- Values are written `RAW`, so text stays text (a leading `=` is never
  evaluated). Columns marked `numeric` are written as numbers, so sorting and
  the score colour scale work.

### 4.2 Drive
```
Job Hunt/                                  (created by the app; or GOOGLE_DRIVE_FOLDER_ID)
├── Instructions/                          npm run docs:sync (and after every daily run)
│   ├── Rubric                             rubric.md
│   ├── Search instructions                search-instructions.md
│   ├── Search config                      config/config.yaml
│   ├── Companies                          config/companies.yaml
│   └── Candidate profile                  facts.yaml + resume.md + experience-bank.md + answers-bank.md
├── Jobs/
│   └── <Company> – <Role> (<id>)/
│       ├── Firstname_Lastname_Company_Role.pdf
│       ├── Firstname_Lastname_Company_Role.docx
│       ├── resume.json                    the tailored record: wording, sources, truth + ATS reports, version
│       ├── Cover letter – <Company> – <Role>        (Google Doc)
│       ├── Screening answers – <Company> – <Role>   (Google Doc)
│       └── Prep plan – <Company> – <Role>           (Google Doc, prep_first jobs)
├── Govt/
│   └── <Organization> – <Post> (<id>)/
│       └── Application kit – <Organization>    (Google Doc)
├── Documents/                             your scans (photo, signature, certificates), uploaded by you
└── Learning plans/
    └── Learning plan – <skill>            (Google Doc)
```
Uploads replace the file in place, so Drive links in the Sheet stay valid
after a regeneration.

### 4.3 Files in the repo that act as data
| File | Role | Who edits |
|---|---|---|
| `profile/facts.yaml` | **Locked facts**: name, contact, employment (id, employer, title, type, month range), education, certifications. Rendered verbatim. | You only |
| `profile/experience-bank.md` | Everything you've done, as entries `### <employer-id>.<slug> \| title` with `ownership`, `skills`, `metrics`, `bullets`. The only material tailoring may use. | You; the dashboard appends under `## learned` |
| `profile/resume.md` | Master resume (scoring context, the diff baseline, fallback summary). | You |
| `profile/answers-bank.md` | Standard answers for forms and screening (notice, CTC, relocation, links, EEO). | You |
| `config/config.yaml` | Search filters, thresholds, weights, materials and follow-up settings. | You |
| `config/companies.yaml` | Boards to scan. | You (`npm run companies:resolve`) |
| `profile/govt.yaml` | Government-only facts: date of birth, category, domicile, school marks, exam scores, form details, scan file names. | You only |
| `config/govt-sources.yaml` | Official recruitment pages to watch. | You |
| `rubric.md` | The scoring rubric: the LLM's system prompt **and** the document Gemini follows. | You (bump its Version) |
| `search-instructions.md` | Discovery procedure for agents. | You |

## 5. Lifecycles

### 5.1 Job status
```mermaid
stateDiagram-v2
  [*] --> new: discovered
  new --> shortlisted: score ≥ 60
  new --> prep_first: score ≥ 65 and every important gap is quick_learn
  new --> excluded: not eligible / you exclude
  prep_first --> shortlisted: re-scored after mark learned
  shortlisted --> ready_to_apply: you approve materials
  prep_first --> ready_to_apply: you approve materials
  ready_to_apply --> applying: Claude in Chrome locks it
  applying --> applied: you said yes, submitted
  applying --> needs_me: login / CAPTCHA / unknown question
  needs_me --> applying: after you resolve it
  applying --> ready_to_apply: you said no
  applied --> interview
  applied --> rejected
  interview --> offer
  interview --> rejected
```
- **Who may change what.** The pipeline only changes a status while it is
  `new`, `shortlisted`, `prep_first` or empty (`PIPELINE_OWNED_STATUSES`).
  Everything from `ready_to_apply` on belongs to you or the apply agent.
  `excluded` set by you sticks, and a re-score won't revive it.
- **Side effects, in one place** (`statusChangeValues`):
  - `applied` sets `applied_date` and `follow_up_date = applied_date + follow_up.days`.
  - `interview`, `offer` or `rejected` set `response_date`.
  - Leaving `excluded` clears `excluded_reason`.
  - `needs_me` stores the reason; leaving it clears the reason.

### 5.2 Materials status
```mermaid
stateDiagram-v2
  state "none" as m_none
  [*] --> m_none
  m_none --> generating: daily materials pass (eligible jobs)
  m_none --> queued: dashboard Generate
  queued --> generating: on-demand workflow starts
  generating --> ready: files stored, links written
  generating --> failed: any error (message in runs.errors)
  ready --> approved: you approve (flagged truth check needs a confirm tick)
  ready --> queued: Regenerate with instructions
  approved --> queued: Regenerate
  approved --> ready: hand edit + re-export (re-approve)
  failed --> queued: Generate again
```

## 6. Discovery design
1. **Fetch** every board in `companies.yaml`, 5 at a time, with timeouts and
   one retry. Then the keyword sources registered in
   `src/lib/sources/registry.ts` (Adzuna, the remote boards, Jooble, indianapi.in, JobSpy, the scrapers), 3 at a time, each only if
   `sources.<name>` in `config.yaml` is enabled, scheduled today (IST) and
   under its `monthly_cap` (counted from `runs.source_calls`). Each has a
   time budget and stops for the day on a 403/406/429 or CAPTCHA page.
   A failing board or source is logged and skipped.
   - Greenhouse: `boards-api.greenhouse.io/v1/boards/{token}/jobs?content=true`
     (the HTML is double-encoded).
   - Lever: `api.lever.co/v0/postings/{token}?mode=json`, with the EU host as
     a fallback.
   - Ashby: `api.ashbyhq.com/posting-api/job-board/{token}?includeCompensation=true`.
   - Workable: `www.workable.com/api/accounts/{slug}?details=true` (whole board, one request).
   - SmartRecruiters: `api.smartrecruiters.com/v1/companies/{id}/postings` (paged), plus one
     detail request per India/remote posting (30 a run). Ids are case-sensitive.
   - Recruitee: `{slug}.recruitee.com/api/offers/`.
   - Breezy: `{slug}.breezy.hr/json`, plus the posting page's JSON-LD for India/anywhere
     postings (20 a run).
   - Adzuna: India endpoint (country `in`); snippets only → `jd_quality = snippet`.
   - Remote boards (`remote-boards.ts`): Himalayas, Remotive, Jobicy, Remote OK, We Work
     Remotely (RSS), Working Nomads, NoDesk (HTML). Only jobs open to Worldwide / India /
     APAC / Asia from the last 7 days; `url` is the board's page, for
     attribution.
   - Jooble (key; POST, snippets) and indianapi.in (key; one `GET /jobs?limit=50` per run, capped at
     9 a month; `apply_link` is the id, `job_title` the title): `jooble.ts`, `indianapi.ts`. Both
     shapes are confirmed by real responses.
   - JobSpy (`jobspy.ts`): LinkedIn, Indeed, Naukri,
     Glassdoor and Google Jobs, **off by default**. From GitHub's servers Glassdoor
     answers 403 and Google Jobs returns no data. One Python process
     (`scripts/jobspy_run.py`, `JOBSPY_PYTHON`) per term x query location, last 72 hours,
     `results_wanted` jobs; LinkedIn and Naukri fetch each job's page for its description.
     `url` is the company's own link when the board gives one. Naukri's experience range
     becomes `min_years`, which the years filter uses before the JD text. No Python or no
     jobspy: the source is skipped with a note.
   - Scrapers (`scrapers.ts`), **off by default**; public pages, read from the site's own data: Instahyre and
     Foundit (internal search JSON; Foundit with a browser UA), Arc.dev, Cutshort and
     Wellfound (`__NEXT_DATA__`), YC jobs (Inertia `data-page`), Built In and Internshala
     (HTML cards). A missing structure is a "layout changed" error, not zero jobs; windows are
     7 days for fast sites and 30 for slow ones, whose listings
     stay up for weeks.
   - Careers pages: schema.org `JobPosting` JSON-LD on `careers_url`, if
     robots.txt allows.
2. **Filter** (`applyFilters`), in order:
   - missing title/URL;
   - excluded company;
   - title must match `title_keywords` and must not match `title_exclude`;
   - excluded keywords (title or JD) and locations;
   - location must be accepted, or remote in an accepted region;
   - older than `max_age_days`;
   - the JD asks for more than `max_years_required` years (the minimum "N+
     years … experience" found; a board's own range, Naukri's "5-8 Yrs", wins).
3. **Dedupe** (`dedupe`). The same job means:
   - the same source + `source_job_id`; or
   - the same normalised company, an identical title word set (or Dice
     similarity ≥ 0.96) and an overlapping specific city.

   Seniority words are kept ("Senior Backend" ≠ "Backend"). Generic places
   ("India", "Remote") only count when there's nothing more specific. When two
   new postings collide, the full JD wins over a snippet.
4. **Pre-rank** (`prerank`), 0–1:
   - 45%: title-keyword match;
   - 55%: profile-skill mentions, weighted by IDF across this run's postings
     (so "kafka" counts and "engineer" doesn't);
   - ×0.85 for snippets.

   It's a sorting key only, never shown as fit.
5. **Append** new rows to `jobs` and `jd`.
6. **Liveness** (see [flows.md](flows.md#liveness-check)).

## 7. Scoring design
- **Prompt.** System: the full text of `rubric.md`, plus output rules. User:
  - today's date;
  - the candidate profile, with tenure computed in code;
  - preferences (CTC, work modes, cities);
  - job metadata, and the "N+ years" figure parsed by code;
  - warnings for snippet JDs and any instruction-shaped lines;
  - the JD inside `<job_description>` tags, marked as untrusted.
- **Output** (`ScoreSchema`, enforced by structured output and validated with
  zod):
  - requirements, each with importance, evidence tier, JD quote, match, gap
    type and skill;
  - eligibility verdict and reason;
  - five dimension scores 0–100 with notes;
  - confidence, red flags, salary/location fit, why_apply and reasons.
- **Gates (code).**
  - An `inferred` requirement can't be `critical` or `high`; it's capped at
    `meaningful`.
  - `met` and `near_match` always mean gap `none`.
  - A missing requirement without a gap type becomes `medium`.
- **Score (code).** `ai_score = round(Σ weight × dimension)` with skills 0.35,
  experience 0.25, role_fit 0.20, location_comp 0.10 and growth 0.10. A test
  keeps `rubric.md`'s table equal to `config.yaml`.
- **Status (code, rubric Step 6):**
  1. eligibility `no` → `excluded` (with the reason);
  2. score ≥ apply_threshold − 10 (65), at least one critical/high requirement
     unmet, and all of those `quick_learn` → `prep_first`;
  3. score ≥ shortlist_threshold (60) → `shortlisted`;
  4. otherwise `new`.
- **Budget.** At most `max_llm_jobs_per_run` jobs per run, best pre-rank
  first; jobs below `min_prerank` are never scored. `final_score = my_score ||
  ai_score`.

## 8. Truth-preserving materials design
```mermaid
flowchart LR
  A[JD + profile + experience bank] --> B[Draft LLM<br/>bullets cite source_ids]
  B --> C[Review LLM<br/>hiring manager + fact checker<br/>edits + notes]
  C --> D{Truth check<br/>deterministic}
  D -- pass --> F
  D -- P0 issues --> E[Repair LLM<br/>given the issues]
  E --> D2{Truth check}
  D2 -- pass --> F
  D2 -- still failing --> X[Drop failing bullets<br/>fallback summary/headline]
  X --> F[Build ResumeDoc<br/>facts.yaml fields verbatim]
  F --> G[Typst PDF<br/>trim to page limit]
  G --> H[DOCX + ATS check<br/>on PDF text layer]
  H --> I[Drive + Sheet]
```
- **What the LLM may write** (`TailoredSchema`): JD keywords, headline,
  summary, bullets per employer id and project id (each citing
  `source_ids`), skills groups, and stretch notes. It never outputs
  employers, titles, dates, degrees or certifications. `buildResumeDoc` takes
  those from `facts.yaml`.
- **Truth check** (`truth-check.ts`; P0 blocks, P1 is for review):

  | Check | Severity |
  |---|---|
  | Every bullet cites existing entries under the right employer | P0 |
  | Every number appears in the cited entries | P0 if nowhere in the profile, P1 if elsewhere |
  | Every technology named appears in the cited entries / profile (alias-aware) | P0 if nowhere in the profile |
  | "N years" claims ≤ computed full-time experience (internships excluded) | P0 |
  | Leadership verbs (led, managed, mentored) need support in the entry's `ownership` line | P0 |
  | Ownership verbs (owned, architected, drove) need support | P1 |
  | Headline seniority must exist in a `facts.yaml` title | P0 |
  | Skills section lists only skills found in the profile | P0 |

  The reviewer's notes are capped at P1. Only the deterministic check can
  block.
- **Rendering.**
  - `templates/resume-classic.typ`: single column, standard headings,
    selectable text, Lato (OFL), month-range dates.
  - Compiled by `@myriaddreamin/typst-ts-node-compiler`, an npm package with
    prebuilt native binaries, so there's no system install.
  - If over `max_pages`, `trimOnce` drops the least relevant content (bullets
    come most-relevant-first) and re-renders.
  - DOCX via `docx`, from the same `ResumeDoc`.
- **ATS check** (`ats.ts`) on the PDF's extracted text: 70% JD-keyword
  coverage + 30% structure (page limit, email/phone as text, the 4 standard
  headings, no broken glyphs, name at top, reading order). Missing keywords
  are reported, never stuffed in.
- **Cover letter and screening answers** follow the same framing rules.
  - Screening answers come only from the answers bank and profile. Anything
    else becomes `NEEDS YOU: …`.
  - A cover-letter P0 sets `truth_check = flagged: cover letter`.
- **Learning plans.**
  - Content: why the skill matters, what it builds on, time, steps, resources,
    a mini-project with acceptance criteria, and interview questions.
  - Every resource URL is fetched; dead ones are replaced with labelled
    search links.
- **Versioning.** `resume.json` carries `version`, `instructions` and
  `generated_at`. Regenerate and hand-edit both bump it.

## 9. LLM layer
| | Claude Code (default) | Gemini (optional) | Anthropic API (optional) |
|---|---|---|---|
| Account | Your Claude Pro/Max subscription, logged in to Claude Code; in Actions `CLAUDE_CODE_OAUTH_TOKEN` | `GEMINI_API_KEY` | A paid `ANTHROPIC_API_KEY` |
| Model env | `CLAUDE_CODE_MODEL` (default `sonnet`; a comma list adds fallbacks), `CLAUDE_CODE_EFFORT` (default `medium`) | `GEMINI_MODELS` (default `gemini-flash-latest,gemini-flash-lite-latest`) | `ANTHROPIC_MODEL` (default `claude-opus-5-5`) |
| How | Spawns an isolated `claude -p` per call | `@google/genai` | `@anthropic-ai/sdk` |
| Structured output | `--output-format json --json-schema` → `structured_output` | `responseMimeType: application/json` + `responseJsonSchema` | `output_config.format: json_schema`, `effort: medium` |
| PDFs | Written to the call's temp folder; only the `Read` tool allowed | `inlineData` | `document` block |
| Web (CTC lookup only: it sees the company, title and city, never a JD or the profile) | `claudeCodeWebArgs`: `WebSearch` + `WebFetch` only, `--max-turns 15`, otherwise the same isolation | Google Search grounding (`tools: [{googleSearch}]`) | `web_search_20260209` server tool, `max_uses: 5` |
| Failure handling | Usage limit / not logged in / CLI missing → `LlmUnavailableError`, and the run stops LLM work; other errors and bad JSON → one retry; 10-minute timeout | 3 attempts per model: 429 → 20 s/40 s back-off; 5xx → retry; 400/403/404 → next model; bad JSON twice → next model | 2 attempts; rate limit → 20 s; server-side fallback beta for refusals |
| Output budget | The CLI's | 16,384 tokens (thinking tokens count against it) | 16,000 |

- Gemini and Anthropic calls are paced at least `LLM_MIN_INTERVAL_MS` apart
  (default 6500 ms), to stay under free-tier limits. Claude Code calls are
  sequential and take 10–30 s each, so they need no pacing.
- JSON schemas come from the zod schemas (`z.toJSONSchema`), and responses
  are validated again with zod.
- One call per job for scoring. Materials take about 5 calls per job: draft,
  review, (repair), cover letter, screening. Each learning plan is 1 call.

## 10. Dashboard design
- **Rendering.**
  - Next.js 16 App Router, server components by default. Client components are
    limited to what needs browser state (overlays, selection, palette, theme, toasts, charts).
  - Filters are GET forms and writes are server actions, so pages can still be
    read and forms submitted without JavaScript.
  - Every page streams behind a `loading.tsx` skeleton. The shell
    (`src/components/app-shell/`) never waits for the Sheet: nav counts stream
    in, and are left out if the read fails.
  - Tailwind v4 on semantic tokens (`src/app/tokens.css`); components in
    `src/components/ui/`. `test/ui-guard.test.ts` rejects raw palette classes,
    `dark:` colours, raw enum values and "(s)" plurals.
  - Display logic is pure and tested in `src/lib/ui/`: attention items, next
    step, nav counts, chart data, filters, labels, messages, errors.
- **Data.**
  - `src/lib/dashboard/data.ts` reads whole tabs once per request (React
    `cache`).
  - All computation is in `logic.ts` (pure, unit-tested): stats, funnel,
    calibration by score band, follow-ups due, company overload, filters,
    sorts, apply queue order, status side effects and CSV.
- **Writes** (`src/app/actions.ts`): every action
  1. calls `requireUser()`;
  2. writes by id and column name;
  3. records each changed job field in `history`, with actor `dashboard:<email>`
     (skills and exclusions changes aren't logged there);
  4. redirects back (to the hidden `back` field) with `?msg=`, shown as a toast.
     A validation error adds `field=` and shows under that input. A failed
     write comes back as an error toast, not the error page.
- **Long work** goes through `runOnDemand` (`src/lib/runner.ts`) and sets
  `materials_status = queued` first. With `RUNNER=local` (`npm run app` on
  the PC) it starts the script as a detached local process
  (no shell, so instruction text is never parsed by one); otherwise it calls GitHub
  `workflow_dispatch`. "Mark learned" appends to
  `profile/experience-bank.md`: the local file, or one commit through the
  contents API. Then it starts a re-score of the affected jobs.
- **Bundling** (`next.config.ts`).
  - Google SDKs, Typst, unpdf and the LLM SDKs are `serverExternalPackages`.
  - `config/`, `profile/`, `templates/` and `rubric.md` are traced into the
    function bundle (`outputFileTracingIncludes`).
  - So the dashboard reads the profile and config **as deployed**; a commit
    triggers a Vercel redeploy.

## 11. Security model
| Concern | Control |
|---|---|
| Secrets | Env vars only: `.env` (git-ignored), GitHub Actions secrets, Vercel env. `.env.example` lists all of them (enforced by a test). `.gitignore` also blocks `*service-account*.json`, `credentials*.json` and `token*.json`. |
| Dashboard access | Three layers:<br/>1. `proxy.ts` redirects signed-out requests to `/signin`.<br/>2. Every server action and API route calls `requireUser()`.<br/>3. The Auth.js `signIn` callback admits only verified Google accounts in `ALLOWED_EMAILS`.<br/>`AUTH_DISABLED` is ignored whenever `VERCEL` is set. |
| Google scopes | Sheets: one service account, shared on one Sheet. Drive: `drive.file` (only files the app created). |
| GitHub token | Fine-grained, one repo, Actions + Contents read/write. Workflow inputs reach shell steps only via env vars (no `${{ }}` interpolation in scripts). |
| Prompt injection | `sanitizePosting` strips invisible characters and flags instruction-shaped lines. JDs are wrapped in tags and labelled untrusted in every prompt; agent prompts say page text is data, not instructions. |
| Fabrication | Locked facts + cited sources + deterministic truth check; "NEEDS YOU" instead of guesses; the Chrome prompt's "Never" list. |
| Outward actions | Claude in Chrome must ask "Submit this application? (yes / no)" for each job, and it stops at logins, CAPTCHAs, OTPs, payments and PAN/Aadhaar/bank fields. For government forms you also tick the declaration and pay the fee yourself, because the declaration is legally binding and a wrong entry can cancel a candidature. |
| Automated access | The project's own User-Agent is the default; a source may use a browser one where a site needs it. Only public, logged-out pages, with paced requests and a page cap; a 403/406/429 or CAPTCHA means "blocked today", logged and skipped, never retried in a loop. Scraped job sites are off until you switch them on. |
| Repo privacy | This public repo holds sample data only. A filled-in `profile/` is personal data, so run your own copy in a **private** repo (a fork of a public repo can't be private). The Actions logs and artifacts of a public repo are public too, and the daily run's log names jobs and companies. |
| Claude subscription | Each call is an isolated `claude -p` session: no tools (only `Read` for one PDF), `--safe-mode`, an empty temp folder, nothing saved. That keeps calls small and keeps your own Claude Code setup out of scoring. Data goes to Anthropic under the plan's privacy settings. `ANTHROPIC_API_KEY` is never passed to the CLI. `CLAUDE_CODE_OAUTH_TOKEN` (Actions only) is a secret like a password. |
| Local dashboard | `npm run app` binds to 127.0.0.1, so sign-in can be off. On-demand scripts start without a shell, so instruction text can't inject commands. |
| Gemini free tier (if used) | Google may use free-tier prompts (your resume) to improve its products. A paid key avoids this; check Google's current terms. |

## 12. Deployment topology and configuration
| Setting | Local `.env` | GitHub Actions | Vercel |
|---|---|---|---|
| `GOOGLE_SHEET_ID`, `GOOGLE_SERVICE_ACCOUNT_JSON` | ✓ | secret | ✓ |
| `GOOGLE_OAUTH_CLIENT_ID/SECRET/REFRESH_TOKEN` | ✓ | secret | ✓ (preview + re-export) |
| `GOOGLE_DRIVE_FOLDER_ID` | optional | variable | optional |
| `LLM_PROVIDER` (default `claude-code`) | optional | variable | – |
| `CLAUDE_CODE_MODEL`, `CLAUDE_CODE_EFFORT`, `CLAUDE_BIN`, `CLAUDE_CODE_TIMEOUT_MS` | optional | variables (first two) | – |
| `CLAUDE_CODE_OAUTH_TOKEN` | – (your Claude Code login is used) | secret | – |
| `GEMINI_API_KEY`, `GEMINI_MODELS` | if `gemini` | secret / variable | – |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | optional | secret / variable | – |
| `LLM_MIN_INTERVAL_MS` | optional | variable | – |
| `ADZUNA_APP_ID/KEY` | optional | secret | – |
| `AUTH_SECRET`, `AUTH_GOOGLE_ID/SECRET`, `ALLOWED_EMAILS` | for `npm run dev` | – | ✓ |
| `GITHUB_TOKEN`, `GITHUB_REPO` | optional | – (Actions has its own token) | ✓ |
| `RUNNER`, `PORT` | set by `npm run app` | – | – (unset) |
| `AUTH_DISABLED` | local only | – | ignored |
| `FOUND_BY`, `ACTOR` | optional | set by workflows | – |

Guides: [run-on-your-pc.md](run-on-your-pc.md), [setup-google.md](setup-google.md), [setup-actions.md](setup-actions.md)
and [deploy-dashboard.md](deploy-dashboard.md).

## 13. Quotas and cost (all free tier)
| Resource | Usage | Limit |
|---|---|---|
| Claude subscription | Per run: ≤ `scoring.max_llm_jobs_per_run` scoring calls, ~5 calls per job for ≤ `materials.max_per_run` jobs, ≤ `materials.max_learning_plans_per_run` plans, ≤ `ctc.max_lookups_per_run` CTC lookups and ≤ `govt.max_checks_per_run` government notices; 10–30 s each | The plan's rolling usage limits (shared with your own Claude use); a hit stops LLM work until the next run |
| GitHub Actions (optional) | ~20–40 min per daily run with Claude, plus ~2–5 min per on-demand run | 2,000 min/month on a private repo |
| Gemini API (optional) | The same calls, paced ≥ 6.5 s apart | Free-tier RPM/RPD (check AI Studio) |
| Sheets API | Batched writes (≤ 1,000 cells per batch, 500 rows per append) | ~60 write requests/min per user |
| Drive API | A few dozen calls per materials job | Generous |
| Vercel Hobby | Personal dashboard traffic | Free, non-commercial |

## 14. Failure handling and idempotency
- **One bad item never stops a run.** Board, job, materials and plan errors
  are collected and written to `runs.errors`. The run carries on.
- **Re-runs are safe.**
  - `sheet:setup` only adds what's missing.
  - Discovery skips known jobs.
  - Scoring skips scored jobs (unless `--ids`).
  - Materials skip jobs whose `materials_status` isn't `none`.
  - Drive uploads replace files in place.
- **Progress is saved as it goes.** Scoring flushes every 10 jobs, and each
  materials job is written as soon as it's done.
- **Concurrency.** On Actions, daily and on-demand runs share a concurrency
  group. On one PC, `withPipelineLock` (`src/lib/lock.ts`) does the same:
  `daily`, `materials` and `govt` wait for each other, and a lock left by a
  dead process is taken over. Either way they queue instead of overlapping.
  Dashboard writes address rows by id at write time; a concurrent append
  doesn't misplace them.
- **Usage limits.** Hitting the Claude plan's limit stops LLM work for the
  rest of the run; unscored jobs and unfinished materials wait for the next
  run, and nothing is marked failed.
- **Liveness never guesses.** If a board fetch fails, its jobs keep their
  previous liveness. A URL error other than 404/410 changes nothing.

Known gaps are in [§16](#16-known-limitations).

## 15. Government jobs
Full guide: [govt-jobs.md](govt-jobs.md).

```mermaid
flowchart LR
  P[Official careers pages<br/>config/govt-sources.yaml] --> L[Listings]
  GT[Gemini Task<br/>browses job sites] --> L
  L --> R[govt_jobs row<br/>doc_status pending]
  R --> F{Download the<br/>official notice}
  F -- text --> X[LLM extracts criteria<br/>with verbatim quotes]
  F -- scan --> X
  F -- unreachable --> S[Listing summary<br/>retry next runs]
  S --> X
  X --> E[Eligibility in code<br/>age, relaxation, degree,<br/>exam, domicile + quote check]
  E --> ST[Status: shortlisted / new /<br/>excluded / missed]
  ST --> K[Application kit<br/>Google Doc, no LLM]
  K --> A[Claude in Chrome fills the form<br/>you log in, OTP, CAPTCHA, pay, confirm]
```

- **Separate life cycle:** `GOVT_STATUSES` (`missed`, `exam_scheduled`,
  `selected` …); the pipeline owns only `new` and `shortlisted`.
- **Extraction ≠ judgment:** the LLM returns `NoticeSchema` (per-post
  criteria with quotes). `checkNotice` decides yes / maybe / no per
  criterion and per post. A quote not found in the official text gives
  "maybe".
- **Re-check without the LLM:** the extraction JSON is stored in `govt_docs`,
  so after editing `govt.yaml` eligibility is re-computed in code (dashboard
  or `npm run govt -- --recheck`).
- **Runs:** part of `npm run daily` (skip with `--no-govt`) and `npm run govt`.
  The dashboard's "Read again" dispatches `on-demand.yml` with `action=govt`.
  Kits and re-checks run on Vercel directly.
- **Budget:** ≤ 40 listing pages and ≤ 15 notice reads (one LLM call each)
  per run, configurable in `config.yaml` → `govt`.

## 16. Known limitations
Ordered roughly by how likely they are to matter.

- **Stuck materials states.** The daily pass only picks jobs with
  `materials_status` `none`. If an on-demand run fails before it starts
  (missing secrets, a lost dispatch) the job stays `queued`; if a run is killed
  mid-job it stays `generating`. The Today page lists both. Press **Generate**
  or **Regenerate** again, or set the cell back to `none`.
- **Source coverage.** Employers on Workday, Darwinbox or their own portals
  arrive only through keyword sources, Gemini Task or manual entry. Careers
  pages are read only through JSON-LD on `careers_url` itself.
- **Scrapers break when a site changes.** They read undocumented internal APIs
  and embedded JSON. A "layout changed" error in `runs.errors` is the signal.
  Most scraped jobs are snippets, so their scores are less certain.
- **Truth-check vocabulary.** Technologies are recognised from a curated list
  (`TECH_TERMS` and `ALIASES` in `truth-check.ts`); one missing from it isn't
  verified. Numbers, cited sources, years, verbs and seniority always are. Add
  new terms as your stack grows.
- **ATS keywords come from the LLM.** The draft call extracts `jd_keywords`, so
  the coverage percentage depends on that extraction.
- **Adzuna liveness is weak.** Its redirect URLs usually return 200 after a job
  closes, so those jobs are rarely marked `closed`.
- **Last writer wins.** Rows are addressed by id at write time, so nothing is
  misplaced, but if two writers change the same cell at once (the dashboard, an
  agent, you in the Sheet), only the last value stays.
- **Whole-tab reads.** The dashboard reads entire tabs per request. That's fine
  up to a few thousand jobs; beyond that, archive old rows or add paging.
- **New columns need `sheet:setup`.** `updateByKey` fails loudly on a missing
  column, but `append` silently drops unknown ones. Run `npm run sheet:setup`
  after pulling schema changes.
- **Stored dates are UTC.** For the first 5½ hours of a day in India,
  `date_found` and the dashboard's "today" show the previous date. The 07:40
  IST run is unaffected.
- **History attribution.** Status changes made by Claude in Chrome go through
  the dashboard, so `history.actor` is `dashboard:<email>`. The note it adds
  says "Applied via Claude in Chrome".
- **"Mark learned"** writes `ownership: built alone (self-directed learning
  project)`; edit the entry if that isn't accurate. It re-scores only the jobs
  that listed that skill.
- **Learning plans** cover only the quick-learn skills of `prep_first` jobs.
- **Single candidate.** One profile per deployment. `ALLOWED_EMAILS` can admit
  several people, but they all see the same data.
- **Auth.js is a beta** (pinned in `package.json`). Re-test sign-in when
  upgrading.
- **Government jobs.** Many official sites refuse cloud servers or need
  JavaScript, and extraction can misread a number next to a real quote. See
  [govt-jobs.md](govt-jobs.md#limits-and-known-issues).
- **Usage limits.** LLM calls share your Claude plan with your own use, so a
  heavy day can push scoring to the next run.
- **With the PC setup, the PC must be on.** The next log-on catches up once,
  and a dashboard on Vercel can't start runs on the PC.
