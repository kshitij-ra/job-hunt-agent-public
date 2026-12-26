# Google Sheet schema

<!-- GENERATED from src/lib/schema.ts by `npm run docs:schema`. Do not edit by hand. -->

The Sheet is the single source of truth. Rules for every writer (pipeline, dashboard, Gemini Task, Claude in Chrome, you):

- Find rows by `id` and columns by header **name**, never by position or column letter.
- Append rows; never delete, sort or insert job rows. To drop a job, set `status = excluded` with an `excluded_reason`.
- Columns with listed values accept only those values (they're dropdowns in the Sheet).
- Dates are `YYYY-MM-DD`; timestamps are ISO 8601 UTC. Numbers are written as numbers.

Tabs: [`jobs`](#jobs) · [`jd`](#jd) · [`skills`](#skills) · [`exclusions`](#exclusions) · [`history`](#history) · [`runs`](#runs) · [`govt_jobs`](#govt_jobs) · [`govt_docs`](#govt_docs) · [`ctc`](#ctc)

## jobs

One row per job. The main table every tool reads and writes.

| Column | Type / allowed values | Meaning |
|---|---|---|
| `id` | text | Stable id: j_ + hash of normalized company\|title\|location. Never change it. |
| `title` | text | Job title as posted. |
| `company` | text | Company name. |
| `location` | text | Location as posted. |
| `remote` | `remote`, `hybrid`, `onsite`, `unknown` | Work mode. |
| `source` | `greenhouse`, `lever`, `ashby`, `adzuna`, `careers_page`, `manual`, `gemini_web`, `gemini`, `workable`, `smartrecruiters`, `recruitee`, `breezy`, `himalayas`, `remotive`, `jobicy`, `remoteok`, `weworkremotely`, `workingnomads`, `nodesk`, `jooble`, `indianapi`, `jobspy_linkedin`, `jobspy_indeed`, `jobspy_naukri`, `jobspy_glassdoor`, `jobspy_google`, `instahyre`, `cutshort`, `foundit`, `internshala`, `yc`, `arcdev`, `builtin`, `wellfound` | Where the job was found. |
| `source_job_id` | text | The source's own job id (for exact de-duplication). |
| `url` | text | Job posting URL. |
| `apply_url` | text | Direct application URL (may equal url). |
| `ats_type` | text | Application system detected from apply_url (greenhouse, lever, ashby, workday, ...). |
| `date_found` | text | YYYY-MM-DD the job was first added. |
| `posted_date` | text | YYYY-MM-DD the job was posted, if known. |
| `deadline` | text | YYYY-MM-DD application deadline, if stated. |
| `salary` | text | Salary as posted, verbatim. |
| `jd_quality` | `full`, `snippet` | full = complete JD text; snippet = only a summary was available. |
| `prerank` | number | Cheap keyword relevance 0-1, used to pick which jobs get LLM-scored first. |
| `ai_score` | number | 0-100 fit score computed from the rubric's dimension scores. |
| `my_score` | number | Your override 0-100. Leave blank to use ai_score. |
| `final_score` | number | my_score if set, else ai_score. |
| `score_breakdown` | text | Dimension scores, e.g. skills=80 experience=70 role_fit=85 location_comp=90 growth=70. |
| `confidence` | `high`, `medium`, `low` | Evidence behind the score. |
| `eligibility` | `yes`, `maybe`, `no` | Hard requirements met? yes / maybe / no (reason in reasons). |
| `reasons` | text | Short reasoning for score and eligibility. |
| `why_apply` | text | One-line pitch for applying. |
| `matched_skills` | text | JD requirements you meet. |
| `missing_skills` | text | Unmet requirements, each tagged (quick_learn) (medium) or (hard). |
| `quick_learn_skills` | text | Missing skills learnable in a few hours to 2 days. |
| `near_matches` | text | Requirements you nearly meet (e.g. 1 year asked, 10 months held). |
| `red_flags` | text | Concerns about the role or posting. |
| `salary_location_fit` | text | How salary and location fit your preferences. |
| `prep_needed` | `yes`, `no` | yes if quick-learn gaps should be closed before applying. |
| `status` | `new`, `shortlisted`, `excluded`, `prep_first`, `ready_to_apply`, `applying`, `applied`, `needs_me`, `interview`, `offer`, `rejected` | Pipeline status. |
| `excluded_reason` | text | Why it was excluded. |
| `materials_status` | `none`, `queued`, `generating`, `ready`, `approved`, `failed` | Tailored resume/cover letter state. |
| `resume_pdf_link` | text | Drive link to the tailored resume PDF. |
| `resume_docx_link` | text | Drive link to the tailored resume DOCX. |
| `resume_ats_score` | number | 0-100 ATS keyword/parseability score of the tailored resume. |
| `ats_missing_keywords` | text | JD keywords missing from the tailored resume. |
| `truth_check` | text | pass / flagged (+ issue count) from the claim verification step. |
| `cover_letter_link` | text | Drive link to the cover letter (Google Doc). |
| `screening_answers_link` | text | Drive link to likely screening questions + answers. |
| `learning_plan_link` | text | Drive link to the learning plan (prep_first jobs). |
| `drive_folder_link` | text | Drive folder holding this job's files. |
| `liveness` | `live`, `closed`, `unknown` | Is the posting still open? live / closed / unknown. |
| `applied_date` | text | YYYY-MM-DD you applied. |
| `follow_up_date` | text | YYYY-MM-DD to follow up if no response. |
| `follow_up_count` | number | Follow-ups sent so far. |
| `response_date` | text | YYYY-MM-DD of the first employer response. |
| `needs_me_reason` | text | What the apply agent needs from you. |
| `notes` | text | Free-form notes. |
| `found_by` | `pipeline`, `claude`, `gemini`, `manual` | Who added the row. |
| `scored_by` | text | Model that produced ai_score, e.g. gemini-flash-latest. |
| `rubric_version` | text | rubric.md version used for ai_score. |
| `last_updated` | text | ISO timestamp of the last change to this row. |
| `ctc_min_lpa` | number | Annual CTC, low end, in lakhs (INR). Blank if unknown (e.g. 'up to 20 LPA'). |
| `ctc_max_lpa` | number | Annual CTC, high end, in lakhs (INR). Blank if unknown (e.g. '12+ LPA'). |
| `ctc_basis` | `posted`, `estimate`, `none` | Where the CTC came from: posted (parsed from salary), estimate (web lookup, see the ctc tab), none (lookup found nothing usable). |
| `ctc_source` | text | posting (plus the conversion if it was in USD), or the estimate's source URLs (space-separated), or why there's none. |
| `ctc_confidence` | `high`, `medium`, `low` | How far to trust the CTC figure. |

## jd

Full job description text per job id, kept off the main tab so it stays fast.

| Column | Type / allowed values | Meaning |
|---|---|---|
| `id` | text | Job id (same as jobs.id). |
| `jd_text` | text | Full job description as plain text (max 45,000 chars). |

## skills

Missing skills across jobs worth applying to, ranked by jobs unlocked. Rebuilt by every pipeline run; your status/evidence/date_learned/learning_plan_link are kept.

| Column | Type / allowed values | Meaning |
|---|---|---|
| `skill` | text | Skill name, lowercase canonical form. |
| `gap_type` | `quick_learn`, `medium`, `hard` | How long it takes to learn. |
| `jobs_unlocked` | number | How many shortlisted-or-better jobs list it as missing. |
| `avg_score_of_those_jobs` | number | Average final_score of those jobs. |
| `status` | `to_learn`, `learning`, `learned` | Your progress. |
| `evidence` | text | What you built with it (filled when marked learned). |
| `date_learned` | text | YYYY-MM-DD. |
| `learning_plan_link` | text | Drive link to the learning plan. |
| `job_ids` | text | Comma-separated job ids that list this skill as missing. |

## exclusions

Companies, keywords, titles and locations to skip. Edited from the dashboard; read by the pipeline and Gemini Task.

| Column | Type / allowed values | Meaning |
|---|---|---|
| `type` | `company`, `keyword`, `title`, `location` | What to match. |
| `value` | text | Text to match (case-insensitive, whole words). |
| `reason` | text | Why. |
| `added_date` | text | YYYY-MM-DD. |

## history

Append-only audit log of changes (status, scores, materials).

| Column | Type / allowed values | Meaning |
|---|---|---|
| `ts` | text | ISO timestamp. |
| `job_id` | text | Job id. |
| `actor` | text | pipeline / dashboard / gemini / claude / manual. |
| `field` | text | Column that changed. |
| `old` | text | Previous value. |
| `new` | text | New value. |

## runs

One row per pipeline run.

| Column | Type / allowed values | Meaning |
|---|---|---|
| `run_id` | text | Unique run id. |
| `started` | text | ISO timestamp. |
| `finished` | text | ISO timestamp. |
| `found_by` | `pipeline`, `claude`, `gemini`, `manual` | Who ran it. |
| `fetched` | number | Jobs fetched from all sources. |
| `by_source` | text | Per-source counts, e.g. greenhouse=120 lever=40. |
| `passed_filters` | number | Jobs left after filters. |
| `new_jobs` | number | New rows appended. |
| `duplicates` | number | Jobs skipped as duplicates. |
| `scored` | number | Jobs LLM-scored this run. |
| `closed` | number | Postings found closed this run (liveness check). |
| `govt_new` | number | Government notices added this run. |
| `govt_checked` | number | Government notices read and eligibility-checked this run. |
| `errors` | text | Error summary. |
| `source_calls` | text | Requests sent per search source this run, as JSON, e.g. {"indianapi":1}. Monthly quotas are counted from this. |

## govt_jobs

Government job notices, one row per notice (advertisement). Separate from jobs: deadline-driven, eligibility from the official notification.

| Column | Type / allowed values | Meaning |
|---|---|---|
| `id` | text | Stable id: g_ + hash of organization\|advt_no (or listing URL). Never change it. |
| `title` | text | Headline of the listing. |
| `organization` | text | Recruiting organization, as in the official notice. |
| `advt_no` | text | Advertisement / notification number. |
| `post_names` | text | Posts in the notice (; separated). |
| `level` | `central`, `state`, `psu`, `bank`, `defence`, `research`, `university`, `local`, `other` | Kind of employer. |
| `state` | text | State for state-level jobs; blank for all-India. |
| `role_category` | `it_software`, `engineering`, `research_scientist`, `banking_finance`, `general_admin`, `teaching`, `medical`, `police_defence`, `other` | What kind of work. |
| `vacancies` | number | Total vacancies in the notice. |
| `relevance` | number | 0-100: how well the best post fits your profile and goals (LLM). |
| `eligibility` | `yes`, `maybe`, `no` | Your eligibility for the best post: yes / maybe / no. |
| `eligibility_reasons` | text | Criterion-by-criterion result (age, education, experience, exam, domicile, ...). |
| `eligible_posts` | text | Posts you are eligible (or maybe eligible) for. |
| `age_on_cutoff` | text | Your age on the notice's cut-off date, e.g. 23y 7m (as on 2026-08-01). |
| `qualification_summary` | text | Required qualification, short. |
| `exam_required` | text | Qualifying exam needed, e.g. GATE 2025/2026 CS. |
| `application_start` | text | YYYY-MM-DD. |
| `application_end` | text | YYYY-MM-DD last date to apply. |
| `fee_last_date` | text | YYYY-MM-DD last date to pay the fee, if different. |
| `exam_date` | text | YYYY-MM-DD (or text if only a month is known). |
| `fee_for_me` | text | Application fee for your category, e.g. INR 500. |
| `pay` | text | Pay scale / level. |
| `application_mode` | text | online / offline / email / walk_in. |
| `source` | `freejobalert`, `official`, `manual`, `gemini_web` | Where the listing was found. |
| `listing_url` | text | Aggregator post URL (for reference only). |
| `official_url` | text | Organization's official website or recruitment page. |
| `notification_url` | text | Official notification (usually a PDF). The source of truth. |
| `apply_url` | text | Official application page. |
| `doc_status` | `fetched`, `scanned`, `mirror`, `unreachable`, `no_link`, `pending` | Whether the official notice could be read. |
| `doc_attempts` | number | Fetch attempts for the official notice. |
| `status` | `new`, `shortlisted`, `excluded`, `ready_to_apply`, `applying`, `needs_me`, `applied`, `exam_scheduled`, `selected`, `rejected`, `missed` | Your progress. |
| `excluded_reason` | text | Why it was excluded. |
| `kit_link` | text | Drive link to the application kit (Google Doc). |
| `application_no` | text | Registration / application number after applying. |
| `applied_date` | text | YYYY-MM-DD you applied. |
| `needs_me_reason` | text | What the apply agent needs from you. |
| `notes` | text | Free-form notes. |
| `found_by` | `pipeline`, `claude`, `gemini`, `manual` | Who added the row. |
| `checked_by` | text | Model that read the notice. |
| `date_found` | text | YYYY-MM-DD first added. |
| `last_updated` | text | ISO timestamp of the last change to this row. |

## govt_docs

Official notice text and the structured criteria read from it, per govt job id.

| Column | Type / allowed values | Meaning |
|---|---|---|
| `id` | text | Govt job id (same as govt_jobs.id). |
| `doc_text` | text | Text of the official notice (never an aggregator's own text for FreeJobAlert rows), max 45,000 chars. |
| `mirror_url` | text | FreeJobAlert rows: a notification PDF mirrored on FreeJobAlert or a CDN, read only if the official notice won't connect. |
| `extraction_json` | text | Structured criteria read from the notice; eligibility is re-computed from this without the LLM. |

## ctc

CTC estimates from web lookups, one row per company + role family + city. Reused for `ctc.cache_days`; copied into the jobs tab's ctc_* columns. Dashboard only: never used for scoring or materials.

| Column | Type / allowed values | Meaning |
|---|---|---|
| `key` | text | normalised company \| role family \| city, e.g. acme\|ai_engineer\|bengaluru. |
| `company` | text | Company as first looked up. |
| `role_family` | text | Role family the title maps to (src/lib/ctc.ts roleFamily). |
| `city` | text | City (or remote / india). |
| `title` | text | The job title used for the lookup. |
| `min_lpa` | number | Estimated annual CTC, low end, in lakhs (INR). |
| `max_lpa` | number | Estimated annual CTC, high end, in lakhs (INR). |
| `confidence` | `high`, `medium`, `low` | The lookup's confidence (high needs two or more sources). |
| `sources` | text | Source URLs, space-separated. |
| `note` | text | What the figures are based on. |
| `looked_up` | text | YYYY-MM-DD of the lookup. Entries are reused for ctc.cache_days. |
| `model` | text | Model that did the lookup. |
