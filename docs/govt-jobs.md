# Government jobs

Tracks Indian government job notices in their own Sheet tab (`govt_jobs`),
separately from private-sector jobs. It:
- reads each **official** notification;
- works out whether you're eligible, criterion by criterion;
- builds an application kit;
- helps you apply.

How it fits the rest of the system: [architecture.md §15](architecture.md#15-government-jobs).

## What it does, and what it doesn't
| Step | Automated? | How |
|---|---|---|
| Find new notices | ✅ daily | Official recruitment pages you list in `config/govt-sources.yaml`, FreeJobAlert's lists if you switch them on (links to official notices), plus Gemini Task browsing job sites for you |
| Read the official notification | ✅ | Downloads the PDF/page; scanned PDFs are read by the AI directly |
| Extract requirements | ✅ AI | Age limits, cut-off date, relaxations, degrees, disciplines, %, experience, GATE, domicile, language, dates, fees, documents, steps. Each one has a **verbatim quote** |
| Decide eligibility | ✅ code | Age on the cut-off date (to the day), category relaxation, degree/discipline match, %, experience, exam, domicile. A requirement whose quote isn't in the notice becomes **maybe** |
| Application kit | ✅ | A Google Doc: eligibility table, dates, your fee, documents mapped to your scans, official steps, every form value from your profile |
| Fill the application form | 🤝 assisted | Claude in Chrome fills it from the kit ([prompt](../prompts/claude-chrome-govt-apply.md)) |
| Registration login, OTP, CAPTCHA, Aadhaar/PAN, declaration, fee payment, final submit | 👤 **you** | Government portals require these from the candidate personally; the declaration is legally binding. Claude in Chrome stops and asks you at each one, and never submits without your "yes" |

## Where notices come from
1. **Official recruitment pages** (`config/govt-sources.yaml`). The
   pipeline:
   - fetches each page once a day, with this project's own User-Agent, only
     where robots.txt allows;
   - turns links that look like recruitment notices into rows;
   - skips results, schedules, cancellations and notices older than 45 days.

   The pages in the file answered when they were checked. Many other
   official sites refuse cloud servers or build their pages with
   JavaScript; the file lists them. **If you run `npm run govt` from a
   computer in India, you can add them back.**
2. **Gemini Task** ([prompts/gemini-task-govt.md](../prompts/gemini-task-govt.md)).
   It browses job-notice sites (FreeJobAlert, Sarkari Result, Employment
   News) and official sites as your assistant. It adds each notice with its
   **official** notification link, and the pipeline then reads that notice.
3. **FreeJobAlert, as an index only** (`govt.sources.freejobalert`,
   **off by default**; check the site's terms before you set it to `true`).
   FreeJobAlert is never the source of truth; it only tells the pipeline where
   official notices are.
   - **Pages read** (`govt.freejobalert_pages`, nothing else), for example the
     [all-India list](https://www.freejobalert.com/government-jobs/) (every
     row). An entry for the
     [state list](https://www.freejobalert.com/state-government-jobs/) can have
     `states:`, which keeps only those states' sections. The states it knows
     are in `FJA_STATES` (`src/lib/schema.ts`); a new one needs its own row
     matcher in `src/lib/govt/freejobalert.ts`.
   - **Pre-filter** (before any other request; when in doubt it keeps the row):
     drops rows whose last date has clearly passed, admit cards / results /
     answer keys / syllabus / exam dates, and rows whose qualification is only
     10th / 12th / ITI / diploma / nursing / medical with no degree. The run
     log lists how many were dropped and why, with examples. Your eligibility
     is still decided by code from the official notice, never from
     FreeJobAlert's columns.
   - **New rows only:** a row already in `govt_jobs` (same FreeJobAlert link,
     or the same advertisement number from the same organisation, e.g. found
     by the official pages) isn't opened again.
   - **Detail page → official links:** for each new row (at most
     `max_listings_per_run`), the FreeJobAlert detail page is opened only to
     find the official notification PDF, official website and apply link.
     Its own text is not stored.
   - **Official notice → the normal pipeline:** download, extraction with
     quotes, eligibility, kit, with the official URL as the row's link.
   - **Official site won't connect** (common for UPSC, IBPS, DRDO and state
     boards from servers): if FreeJobAlert links a copy of the PDF on its own
     site or a file host, that copy is read; `doc_status = mirror` and the
     notes say "verify on <official site>". **No official link at all:**
     `doc_status = no_link`, "official notice not found", nothing is read.
   - FreeJobAlert's Cloudflare front challenges this project's own
     User-Agent, so its pages use a browser one (a per-site option),
     2-4 s apart, robots.txt respected. A 403/429 or challenge page skips FreeJobAlert for that day.
   - In one check from GitHub Actions the list pages gave 101 rows, and the
     pre-filter dropped 19 of them (all for 10th/12th/ITI-only
     qualifications) before any other request.
4. **By hand:** add a row to `govt_jobs` with `id` (`g_` + 10 characters),
   `title`, `notification_url`, `status = new`, `doc_status = pending`. The
   next run reads it.

## Setup
1. **Your details: `profile/govt.yaml`** (it holds sample data). Copy the values
   **exactly** from your certificates:
   - date of birth, category, PwBD/ex-serviceman, domicile, languages;
   - Class 10/12 boards, years and percentages;
   - degree, discipline, university, year, CGPA, and percentage **only if
     your university publishes an official conversion**;
   - GATE or other exam scores;
   - form details (parents' names, address);
   - the file names of your scans.

   Once filled in, it's personal data: keep your copy of the repository
   private.
2. **Your scans:** upload them to Drive → "Job Hunt" → "Documents" (photo,
   signature, certificates, GATE scorecard), named as in `govt.yaml`.
3. **What to look for** (`config/config.yaml` → `govt`):
   - `strong_keywords` / `title_keywords`: what interests you;
   - `title_exclude`: what never does;
   - per-run limits.

   `shortlist_min_relevance` decides which eligible notices are shortlisted
   automatically.
4. **Sources** (`config/govt-sources.yaml`): add official careers pages
   you care about.
5. Run `npm run sheet:setup`, which adds the `govt_jobs` and `govt_docs`
   tabs. Then run `npm run doctor`.
6. Try it: `npm run govt -- --limit 3`.
7. Optional: create the Gemini Task from
   [prompts/gemini-task-govt.md](../prompts/gemini-task-govt.md).

The daily run includes this step (on your PC or on GitHub Actions); skip it
with `--no-govt`.

## How eligibility is decided
For each post in a notice, every criterion gets ✅ yes, ❓ maybe or ❌ no:

| Criterion | Rule |
|---|---|
| Age | Your age on the notice's cut-off date. Over the limit means you have turned limit+1 by that date ("not more than 28" means you are eligible at 28y 11m). Your category's relaxation is added **if the notice states it**. If it doesn't, the usual central rule (OBC +3, SC/ST +5) is assumed and the result is only "maybe". |
| Education | Degree accepted (B.E./B.Tech, or "any graduate"); postgraduate-only means no. Discipline must match the computer-science family (or "any"). The minimum % is compared only with an official percentage; CGPA alone gives "maybe". |
| Experience | Full-time months from `facts.yaml`. Internships don't count. |
| Exam | e.g. GATE: name, paper and year must match one of your scores. |
| Domicile / language | Must match `govt.yaml`. |
| Other conditions | Always "maybe": read them yourself. |

**Verification.** Each criterion's quote must appear in the official text;
otherwise it is downgraded to "maybe". If the official notice couldn't be read
(`doc_status` = `unreachable`, `no_link` or `scanned`), nothing is better than
"maybe".

**Result.**
- A post is ❌ if any criterion is ❌, ❓ if any is ❓, and ✅ otherwise.
- A notice takes its best post's result.
- **Status:**
  - not eligible → `excluded`, with the reason;
  - deadline passed → `missed`;
  - eligible and relevance ≥ `shortlist_min_relevance` → `shortlisted`, and
    a kit is built;
  - otherwise `new`.

The pipeline only changes `new` and `shortlisted`. Everything after that is
yours.

**After you edit `govt.yaml`:** use **Re-check eligibility** (a notice's
page, or the bulk action), or run `npm run govt -- --recheck`. It
re-computes from the stored extraction, with no downloads and no AI.

## Daily use
1. **Govt jobs** page: eligible notices, soonest deadline first.
   - Read the criterion table.
   - Open the official notice.
   - Check the ❓ items yourself.
2. Shortlist the ones you want. Each gets an **application kit**; use **Build
   kit** to make one now.
3. Move a notice to `ready_to_apply`. It appears under **Apply queue →
   Government applications**.
4. Apply with Claude in Chrome
   ([prompts/claude-chrome-govt-apply.md](../prompts/claude-chrome-govt-apply.md)),
   or by yourself using the kit.
5. Record the application number when you set `applied`. Then track
   `exam_scheduled`, `selected` or `rejected`.

## Commands
| Command | What it does |
|---|---|
| `npm run govt` | Discover, read official notices, check eligibility, build kits |
| `npm run govt -- --limit 5 --listings 10` | Smaller run |
| `npm run govt -- --ids g_abc` | Read specific notices again |
| `npm run govt -- --recheck` | Re-compute eligibility after editing `govt.yaml` (no downloads, no AI) |
| `npm run govt -- --no-check` | Discover only (no AI) |
| `npm run daily -- --no-govt` | Daily run without government jobs |

## Statuses (`govt_jobs.status`)
- `new`, `shortlisted`, `excluded`: set by the pipeline, or by you.
- `ready_to_apply`, `applying`, `needs_me`, `applied`: you or Claude in
  Chrome.
- `exam_scheduled`, `selected`, `rejected`: you.
- `missed`: the deadline passed before you applied.

## Limits and known issues
- **Reachability:** many official sites (UPSC, BEL, DRDO, NIELIT) don't
  answer cloud servers (GitHub's are overseas), and some (SSC, RBI, MPSC)
  only render with JavaScript. Run `npm run govt` from India, or rely on
  Gemini Task.
- **Extraction mistakes:** the AI can misread a complicated notice. The quote
  check catches invented requirements, but not a wrong number next to a real
  quote. **Always read the official notice before applying.** The kit says
  so too.
- **Scanned PDFs:** these are read by the AI directly, but can't be
  quote-checked, so the result is "maybe" at best.
- **Relaxation rules** vary between organizations and states. Only stated
  relaxations give a definite answer.
- **One row per notice:** notices with many posts show the best one. The
  notice page shows every post's criteria.
