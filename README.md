# job-hunt-agent

A personal job-search assistant: an AI pipeline, a Google Sheet and a
Next.js dashboard, in TypeScript. The AI steps run on Claude, Gemini or the
Anthropic API.

**[Try the demo](#try-the-dashboard-first-5-minutes-no-accounts)** (no accounts
needed) · [Architecture](docs/architecture.md) · [How it flows](docs/flows.md)

![The Today page, with demo data](docs/screenshots/overview-desktop-light.png)

**Worth a look in the code:**
- **Fact-checked resumes.** Every AI-written bullet cites an entry in your
  experience bank, and [plain code](src/lib/materials/truth-check.ts) checks its
  numbers, technologies and ownership verbs. Claims that fail are repaired once,
  then dropped.
- **The AI judges, code decides.** The AI scores dimensions with a written
  [rubric](rubric.md); code computes the final score, the job's status and
  [government-job eligibility](src/lib/govt/eligibility.ts).
- **Testable without accounts.** An [end-to-end harness](test/e2e/README.md)
  runs the real pipeline against fake Google APIs and a fake Claude CLI.

Every morning it:

1. **finds** new openings from company job boards (Greenhouse, Lever, Ashby,
   Workable, SmartRecruiters, Recruitee, Breezy), remote job boards (Himalayas,
   Remotive, Jobicy, Remote OK, We Work Remotely, Working Nomads, NoDesk),
   LinkedIn, Indeed and Naukri (through JobSpy), job sites (Instahyre,
   Foundit, Cutshort, Wellfound, Internshala, YC jobs, Arc.dev, Built In),
   Jooble, indianapi.in, Adzuna (each needs a free key) and company careers
   pages. The scraped job sites are off until you switch them on;
2. **scores** each one against your profile with a written rubric: fit
   0–100, whether you're eligible, which skills you're missing and how hard
   each would be to learn;
3. **writes tailored materials** for the best matches: a resume (PDF + Word),
   a cover letter and screening-question answers. It never changes your
   employers, titles, dates, degrees or numbers, and every line is checked
   against what you actually did;
4. **plans learning** for jobs you'd fit after learning a quick skill or two;
5. **tracks government jobs**: it reads official notices, checks your
   eligibility criterion by criterion (age on the cut-off date, category
   relaxation, degree, GATE …) and builds an application kit
   ([docs/govt-jobs.md](docs/govt-jobs.md));
6. **puts everything in one Google Sheet** and a private **dashboard** at
   `jobs.<yourdomain>`, where you review, approve and track applications.

Then Claude in Chrome can fill application forms from your approved
materials. It asks you before every single submit.

**It costs nothing.**
- **The AI is Claude, on the Claude Pro or Max subscription you already
  have.** It runs through the Claude Code app, with no API key.
- **Everything else is free:** Google Sheets and Drive, public job boards,
  and optionally GitHub Actions and Vercel.
- **Where it runs:** entirely on your PC
  ([docs/run-on-your-pc.md](docs/run-on-your-pc.md)), or in GitHub's cloud
  so your PC can be off.
- **Other AI options:** a Gemini API key or a paid Anthropic key.

> **The `profile/` folder holds SAMPLE data** for a fictional 2025 CSE
> graduate, "Aarav Kulkarni". Replace it with your own before applying
> anywhere.

---

## Screenshots
All of the data shown is made up.

| | |
|---|---|
| **Jobs:** search, filter and sort by score<br>![Jobs list](docs/screenshots/jobs-desktop-light.png) | **Job detail:** why it got its score, and what to do next<br>![Job detail](docs/screenshots/job-detail-desktop-light.png) |
| **Apply queue:** approved jobs with their materials<br>![Apply queue](docs/screenshots/queue-desktop-light.png) | **Skills:** what to learn to unlock the most jobs<br>![Skills](docs/screenshots/skills-desktop-light.png) |
| **Follow-ups:** applications with no reply yet<br>![Follow-ups](docs/screenshots/followups-desktop-light.png) | **Government jobs:** eligibility and deadlines<br>![Government jobs](docs/screenshots/govt-desktop-light.png) |

Dark mode and phones work too:

<p>
  <img src="docs/screenshots/overview-desktop-dark.png" alt="The Today page in dark mode" width="62%">
  <img src="docs/screenshots/overview-mobile-light.png" alt="The Today page on a phone" width="17%">
  <img src="docs/screenshots/job-detail-mobile-dark.png" alt="A job's page on a phone, in dark mode" width="17%">
</p>

---

## How it fits together
```
 Your PC or GitHub Actions (07:40 daily)             You
 ┌────────────────────────────────┐        ┌──────────────────────────┐
 │ find → filter → de-duplicate   │        │ Dashboard (PC or Vercel) │
 │ → check still open → score     │ ─────► │ review, approve, notes,  │
 │ → resumes, letters, answers    │  Google│ exclusions, follow-ups   │
 │ → learning plans               │  Sheet └──────────────────────────┘
 └──── Claude (your subscription) ┘  + Drive        │ "apply queue"
 Gemini Task (daily, optional) ─────►   ▲           ▼
   web search for jobs the APIs miss    │   Claude in Chrome fills forms,
                                        └── asks "Submit? (yes/no)", logs it
```
The Sheet is the single source of truth. Every tool reads and writes the same
rows, so nothing gets lost between them.

---

## Try the dashboard first (5 minutes, no accounts)
You need [Node.js 22+](https://nodejs.org), [Git](https://git-scm.com) and an
internet connection.

```bash
git clone https://github.com/kshitij-ra/job-hunt-agent-public.git
cd job-hunt-agent-public
npm install
npm run demo
```

Open **http://localhost:3100** when it says the dashboard is ready. Stop it
with Ctrl+C; run `npm run demo` again to restart with the same data.

- **What's real and what's fake:**
  - **real:** the job listings (today's postings from public company job
    boards) and the government notices (real official pages and PDFs);
  - **fake:** Google Sheets and Drive (a local file, `.cache/e2e/state.json`),
    the AI's scores and wording, and the sample candidate in `profile/`.
- **Every page has something to show:** a job is ready to apply, one is
  applied with a follow-up due, one has an interview, one is rejected, one
  needs you. A government notice is ready, another is applied.
- **What works:** filters, statuses, notes, score overrides, exclusions,
  approving, follow-ups, hand-editing a resume and re-exporting it, building a
  government application kit, re-checking eligibility. Changes are saved to the
  fake Sheet.
- **Buttons that use the AI** ("Generate", "Regenerate", "Re-score", "Read
  again") run on your computer, as they will for real, but with a fake
  Claude. Refresh after a minute to see the result.
- **What doesn't work:** Drive links and PDF previews point nowhere. The
  generated PDFs are in `out/<job id>/` on your computer.
- **Start over:** `npm run e2e -- reset`, then `npm run demo`.

---

## Setup (about 1 hour, once)
You need a computer with [Node.js 22+](https://nodejs.org), a Claude Pro or
Max subscription and a Google account. Steps 1–3 need no accounts at all.
Running in GitHub's cloud and a dashboard at your own domain are optional
extras.

The step-by-step guide for the default setup (everything on your PC, Claude
subscription) is [docs/run-on-your-pc.md](docs/run-on-your-pc.md). The steps
below are the overview.

### 1. Get the code
```bash
git clone https://github.com/kshitij-ra/job-hunt-agent-public.git
cd job-hunt-agent-public
npm install
cp .env.example .env
```
**Keep your own copy private.** Once you fill in `profile/`, the repo holds your
phone number, salary and work history, and a public repo's Actions logs are
public too. Push it to a new **private** GitHub repo (a fork of a public repo
can't be made private).

`.env` holds your secrets locally. It's ignored by git; never commit it.

### 2. Tell it about you (the most important step)
Edit the files in `profile/`:

| File | What goes in it |
|---|---|
| `facts.yaml` | Employers, titles, dates, degrees and certifications, **exactly** as on your documents. These are copied into resumes verbatim and never rewritten. |
| `experience-bank.md` | Everything you've done: projects, features, fixes, internships, with what *you* owned and real numbers. The AI may only use what's here, so more detail means better resumes. |
| `resume.md` | Your current master resume. |
| `answers-bank.md` | Notice period, current and expected CTC, relocation, work authorization, links, and standard answers ("Why are you leaving?"). Applications are filled only from here. |

Replace every `TODO`. If something isn't true, leave it out; the system will
say "NEEDS YOU" rather than guess.

### 3. Tell it what to look for, and try it
- `config/config.yaml`: job title keywords, cities, max years required, CTC.
- `config/companies.yaml`: companies to scan. To add one, run
  `npm run companies:resolve -- "Company Name"` and paste the line it prints.

```bash
npm run daily -- --dry-run
```
This fetches **real** jobs and filters them without touching any account.
Results go to `.cache/dry-run.json`. Adjust the config until the list looks
right.

### 4. Install Claude Code and connect Google (~25 min)
- **Claude Code:** install it and log in once with your subscription
  ([run-on-your-pc.md §1](docs/run-on-your-pc.md#1-install-the-tools-10-min)).
  The pipeline calls it for every AI step.
- **Google:** follow [docs/setup-google.md](docs/setup-google.md) §1–3. It
  walks you through:
  - a Google Cloud project;
  - a "service account" (a robot account) that edits your Sheet;
  - Drive access as you (limited to files this app creates).

  Skip its Gemini section unless you want Gemini instead of Claude.

Then:
```bash
npm run sheet:setup   # creates the Sheet's tabs, headers and dropdowns
npm run doctor        # checks every connection and tells you what's missing
npm run docs:sync     # copies the rubric, instructions and your profile to Drive
npm run daily         # first real run
```

### 5. Run it every day (~5 min)
Pick one:
- **On your PC:** `npm run schedule` prints the Task Scheduler / launchd /
  cron commands for your system. It runs at 07:40 and catches up when you
  log in if the PC was off
  ([run-on-your-pc.md §5](docs/run-on-your-pc.md#5-run-it-every-day)).
- **On GitHub's servers, so your PC can be off:** run `claude setup-token`,
  copy it and your `.env` values into your private repo's **Settings →
  Secrets and variables → Actions**, then uncomment the schedule in
  `.github/workflows/daily.yml` (it ships switched off). The full steps are in
  [docs/setup-actions.md](docs/setup-actions.md).

### 6. The dashboard
- **On your PC:** `npm run app`, then open http://localhost:3000. Its buttons
  (Regenerate, Re-score …) run on your PC.
- **Optional, for your phone:** deploy it to Vercel (free) at
  `jobs.<yourdomain>`, with sign-in restricted to your Google account. The
  steps are in [docs/deploy-dashboard.md](docs/deploy-dashboard.md). The AI
  buttons there need the GitHub option from step 5.

### 7. Optional: Gemini Task for extra discovery
In Gemini, create a scheduled task with
[prompts/gemini-task-search.md](prompts/gemini-task-search.md). It looks in the
places the pipeline can't reach (company careers sites, LinkedIn posts) and
returns a table. Paste that table into the dashboard's **Add from Gemini** page:
each link is checked, the real posting is read from the company's job board, and
only the matching ones are added ([flow](docs/flows.md#gemini-import)).

### 8. Applying with Claude in Chrome
Open your dashboard's **Apply queue** in Chrome and paste
[prompts/claude-chrome-apply.md](prompts/claude-chrome-apply.md) into the
Claude in Chrome side panel. It:
- works through the queue one job at a time;
- uploads that job's resume and fills fields only from your answers bank;
- stops on logins, CAPTCHAs and questions it can't answer from your files;
- **asks you before every submit**.

---

### 9. Optional: government jobs
Fill in `profile/govt.yaml` (date of birth, category, domicile, marks, GATE
…), upload your scans to Drive → "Job Hunt" → "Documents", and pick
official careers pages in `config/govt-sources.yaml`. Details, and what is
and isn't automated: [docs/govt-jobs.md](docs/govt-jobs.md).

---

## Your daily routine (10–20 minutes)
1. **Today:** what needs you now, then how the search is going.
2. **Jobs:** skim the top-scored new jobs. Exclude companies or keywords you
   don't want; they feed every future search.
3. **Job detail** for each good match:
   - read the AI's reasoning;
   - check the tailored resume (PDF preview, diff against your master, ATS
     score, truth-check result);
   - **Approve** to move it to the apply queue, or **Regenerate** with
     instructions ("emphasize backend work").
4. **Apply queue:** let Claude in Chrome work through it. Handle the
   `needs_me` list yourself (logins, CAPTCHAs, unusual questions).
5. **Skills:** the skills that would unlock the most jobs, each with
   a learning plan. When you've learned one, click **Mark as learned** and
   describe what you built. It's added to your experience bank and the
   affected jobs are re-scored.
6. **Follow-ups:** applications with no reply after 7 days.

---

## Dashboard pages
Press **Ctrl K** (⌘K on a Mac) anywhere to jump to a job, a notice or a page.

| Page | What you can do there |
|---|---|
| **Today** | What needs your attention (stuck applications, materials to review, deadlines, follow-ups), key numbers, top matches, charts (funnel, jobs per day, scores, sources, score vs response) and recent runs |
| **Jobs** | Search; filter by score, status, company, source, work mode, prep or date; sort. Bulk-generate materials, move to the queue, shortlist, mark applied, exclude, exclude whole companies, re-score. Export CSV |
| **Job detail** | The JD; the AI's reasoning and dimension scores; missing skills by gap type; near-matches; red flags. Status changes and score override; notes; history. Materials links, PDF preview, ATS score and truth-check issues. Approve, regenerate with instructions, edit the resume text and re-export (no AI), diff against your master resume |
| **Apply queue** | `ready_to_apply` jobs, best first with near deadlines pulled forward, each with its resume, cover letter and screening answers; closed postings flagged; the `needs_me` list |
| **Skills** | Gaps ranked by jobs unlocked, with learning plans; "Mark as learned" |
| **Follow-ups** | Applications with no response after N days; log a follow-up, interview or rejection |
| **Government jobs** | Government notices: eligibility (✅/❓/❌ per criterion), deadline countdown, your fee, official notice and apply links. Build the application kit, re-check eligibility after editing `govt.yaml`, read a notice again, track applied / exam / selected |
| **Settings** | Excluded companies and keywords; current config; connection checks |

## Job statuses
| Status | Meaning | Set by |
|---|---|---|
| `new` | Found, not yet a strong match (or not scored yet) | pipeline |
| `shortlisted` | Scored at or above `shortlist_threshold` (60) | pipeline |
| `prep_first` | Strong match apart from skills you could learn quickly | pipeline |
| `excluded` | Filtered out, with a reason | pipeline / you |
| `ready_to_apply` | Materials approved; in the apply queue | you (Approve) |
| `applying` | Claude in Chrome is working on it | Claude |
| `needs_me` | Blocked on you; the reason says why | Claude / you |
| `applied` → `interview` / `offer` / `rejected` | Progress | Claude / you |

The pipeline never overrides a status you or Claude set.

---

## How scoring works
1. **Filters** (`config.yaml` plus the Sheet's `exclusions` tab) drop
   irrelevant jobs without any AI call: wrong title, too senior, wrong city,
   too old, "5+ years".
2. A **keyword pre-rank** picks which jobs to score first, up to
   `max_llm_jobs_per_run` per run (to stay within your plan's usage limits).
3. The **AI applies [rubric.md](rubric.md)**:
   - it lists the JD's requirements and their importance, using the JD
     alone, then matches each one against your profile;
   - it classifies each gap as `quick_learn` (days), `medium` (weeks) or
     `hard` (months), notes near-matches ("FastAPI ≈ Flask"), checks
     eligibility, and scores five dimensions.
4. **Code, not the AI, computes the weighted score:** skills 35%, experience
   25%, role fit 20%, location/comp 10%, growth 10%.
5. The **skills tab** ranks every missing skill by how many good jobs it would
   unlock.

## How tailored materials work
For shortlisted jobs scoring at least 75, up to 5 a day:
1. **Draft.** The AI picks your most relevant experience-bank entries and
   rewrites the bullets in the JD's language. Every bullet cites the entries
   it came from. Employers, titles, dates and degrees come straight from
   `facts.yaml`; the AI never writes them.
2. **Review.** A second AI pass acts as the hiring manager and fact checker.
3. **Truth check.** Code checks every number, technology, years claim,
   ownership word ("led", "owned") and seniority word against the cited
   entries. Unsupported claims get one repair attempt; anything still failing
   is removed, not shipped.
4. **Render** an ATS-friendly one-page PDF (HTML printed by Chromium, or Typst) and a DOCX, named
   `Firstname_Lastname_Company_Role.pdf`. Then an **ATS check** reads the
   PDF the way applicant-tracking systems do and scores keyword coverage.
5. **Cover letter and screening answers** are written only from your answers
   bank and profile. Gaps are marked **NEEDS YOU**.
6. Everything is saved to `Drive/Job Hunt/Jobs/<Company> – <Role> (<id>)/`
   and linked from the Sheet.

**Learning plans** (for `prep_first` jobs) list free resources (every link is
checked), a mini-project and likely interview questions.

---

## Commands
| Command | What it does |
|---|---|
| `npm run daily` | The full daily run |
| `npm run schedule` | Print the commands that run it daily on this PC (Windows, macOS, Linux) |
| `npm run daily:scheduled` | What the PC's scheduler runs: `daily`, at most once a day, logged to `.cache/logs/` |
| `npm run app` | The dashboard on this PC at http://localhost:3000, with buttons that run here |
| `npm run daily -- --dry-run` | Same, without touching the Sheet (scores 3 jobs if Claude Code or another AI is set up) |
| `npm run discover` / `npm run score` | Only the finding half / only the scoring half |
| `npm run daily -- --ids j_abc,j_def` | Re-score specific jobs |
| `npm run daily -- --no-materials` / `--no-liveness` / `--limit 10` | Skip a step or cap scoring |
| `npm run materials` | Materials and learning plans for eligible jobs |
| `npm run govt` | Government jobs: new notices → official notice → eligibility → kits ([docs/govt-jobs.md](docs/govt-jobs.md)) |
| `npm run govt -- --recheck` | Re-check government eligibility after editing `profile/govt.yaml` (no AI) |
| `npm run materials -- --ids j_abc --instructions "emphasize backend work"` | Regenerate one job's materials |
| `npm run materials -- --ids j_abc --render-only` | Re-render an edited resume, no AI |
| `npm run materials -- --local j_abc` | Generate into `out/j_abc/` only (no Drive), for testing |
| `npm run sheet:setup` | Create or repair the Sheet's tabs, headers and dropdowns (safe to re-run) |
| `npm run docs:sync` | Copy the rubric, instructions, config and profile to Drive for Gemini |
| `npm run docs:schema` | Regenerate `docs/sheet-schema.md` after changing `src/lib/schema.ts` |
| `npm run e2e` | Run setup + the daily pipeline against fake Google and a fake AI (real job boards); `npm run e2e -- dashboard` serves the dashboard on that data |
| `npm run google:auth` | One-time Drive consent; prints your refresh token |
| `npm run companies:resolve -- "Name"` | Find a company's board on any of the seven supported systems |
| `npm run doctor` | Check the whole setup |
| `npm run dev` / `npm run build` | Dashboard dev server / production build |
| `npm test` / `npm run typecheck` | Tests / type-check |

The AI is `LLM_PROVIDER=claude-code` (default: your subscription through
Claude Code; `CLAUDE_CODE_MODEL=sonnet`). The alternatives are
`LLM_PROVIDER=gemini` plus `GEMINI_API_KEY`, or `LLM_PROVIDER=anthropic`
plus a paid `ANTHROPIC_API_KEY`.

## What it costs
Nothing beyond the Claude subscription you already have:
- **Claude:** your Pro or Max plan, through Claude Code. A daily run is
  roughly 40–80 short calls, counted against your plan's usage limits. If it
  hits a limit, the rest waits for the next run
  ([details](docs/run-on-your-pc.md#7-usage-limits-and-what-happens-when-you-hit-one)).
- **Google Sheets and Drive:** free.
- **Optional:** GitHub Actions (2,000 free minutes a month for private repos;
  a run uses about 20–40) and Vercel Hobby (free). A domain is only needed
  for the Vercel address.

## Troubleshooting
| Problem | Fix |
|---|---|
| Anything at all | `npm run doctor`; it names the missing or broken piece |
| "The caller does not have permission" (Sheet) | Share the Sheet with the service account's email as **Editor** |
| Drive `invalid_grant` after a week | Your OAuth app is still in "Testing". Publish it ("In production"), then re-run `npm run google:auth` |
| "Claude Code CLI not found" / "isn't logged in" | Install Claude Code and run `claude` once to log in ([run-on-your-pc.md §1](docs/run-on-your-pc.md#1-install-the-tools-10-min)) |
| "Claude usage limit reached" | Nothing breaks; the rest waits for the next run. To use less, lower `max_llm_jobs_per_run` or set `CLAUDE_CODE_EFFORT=low` |
| Gemini 429 / quota (if you use Gemini) | Fewer jobs per run: lower `max_llm_jobs_per_run`, or raise `LLM_MIN_INTERVAL_MS` |
| A company's board shows "HTTP 404" | Its token changed: `npm run companies:resolve -- "Name"` |
| Too many irrelevant jobs | Tighten `title_keywords` / `title_exclude`, or exclude companies and keywords in Settings |
| Daily run didn't happen | On your PC: `.cache/logs/` and the scheduler ([run-on-your-pc.md §9](docs/run-on-your-pc.md#9-troubleshooting)). On GitHub: Actions tab → daily. Scheduled runs need the workflow on `main`; public repos pause them after 60 days without commits |
| Dashboard says "On-demand runs aren't set up" | On your PC use `npm run app`. On Vercel set `GITHUB_TOKEN` and `GITHUB_REPO` ([docs/deploy-dashboard.md](docs/deploy-dashboard.md) §2) |

## Privacy and safety
- Secrets live only in `.env`, GitHub secrets and Vercel env vars, never in
  the repo. [.env.example](.env.example) lists every one.
- Each Claude call is an isolated Claude Code session: no tools, none of your
  own Claude Code settings, nothing saved. Your profile and job descriptions
  go to Anthropic under your plan's privacy settings.
- The dashboard only lets in the emails in `ALLOWED_EMAILS`.
- Drive access is limited to files this app creates.
- Job sites may be scraped, but only their public, logged-out pages, slowly,
  and never with your own accounts. A site that blocks
  the run is skipped for the day.
- Job descriptions are treated as untrusted text. Instructions hidden in a JD
  are ignored and flagged.
- Nothing is ever submitted without your explicit "yes".

## More
- [docs/](docs/README.md): the full project documentation:
  - [architecture](docs/architecture.md): the design and known limitations;
  - [flows](docs/flows.md): step-by-step flows;
  - [Sheet schema](docs/sheet-schema.md): every column.
- [CONTRIBUTING.md](CONTRIBUTING.md): code layout and how to change things
- [rubric.md](rubric.md) and [search-instructions.md](search-instructions.md):
  self-contained instructions any agent can follow
- [CREDITS.md](CREDITS.md): fonts and borrowed ideas, with licenses

## License
[MIT](LICENSE). Bundled fonts keep their own licenses ([CREDITS.md](CREDITS.md)).

Job sites have their own terms of use. The sources that read public web
pages ship switched off; check a site's terms before you turn it on in
`config/config.yaml`.
