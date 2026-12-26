/**
 * THE Google Sheet schema — the single definition every part of the system
 * uses (pipeline, dashboard, docs). rubric.md, search-instructions.md and the
 * agent prompts list the same columns; `npm test` checks they stay in sync.
 *
 * Rules for anyone (human or agent) writing to the sheet:
 *  - Find rows by `id`, find columns by header NAME. Never by position.
 *  - Append rows; never delete, re-sort or insert rows in the middle.
 *    To drop a job, set status=excluded with an excluded_reason.
 *  - Enum columns accept only the values listed here.
 */

export const STATUSES = [
  "new",
  "shortlisted",
  "excluded",
  "prep_first",
  "ready_to_apply",
  "applying",
  "applied",
  "needs_me",
  "interview",
  "offer",
  "rejected",
] as const;
export type Status = (typeof STATUSES)[number];

export const ELIGIBILITY = ["yes", "maybe", "no"] as const;
export const REMOTE = ["remote", "hybrid", "onsite", "unknown"] as const;
/**
 * Sources that search by keyword rather than per company: each has an entry
 * in config.yaml `sources:` (schedule, pages, quota) and, once built, a
 * `Source` in src/lib/sources/registry.ts. The name is also the `source` value.
 */
export const SEARCH_SOURCES = [
  "adzuna",
  // remote boards and job APIs
  "himalayas", "remotive", "jobicy", "remoteok", "weworkremotely", "workingnomads", "nodesk", "jooble", "indianapi",
  // through JobSpy
  "jobspy_linkedin", "jobspy_indeed", "jobspy_naukri", "jobspy_glassdoor", "jobspy_google",
  // custom scrapers
  "instahyre", "cutshort", "foundit", "internshala", "yc", "arcdev", "builtin", "wellfound",
] as const;
export type SearchSourceName = (typeof SEARCH_SOURCES)[number];
export const SOURCES = [
  "greenhouse", "lever", "ashby", "adzuna", "careers_page", "manual", "gemini_web",
  // verified postings from Gemini's daily table (npm run import:gemini)
  "gemini",
  // more company boards (ATS)
  "workable", "smartrecruiters", "recruitee", "breezy",
  ...SEARCH_SOURCES.filter((s) => s !== "adzuna"),
] as const;
export const FOUND_BY = ["pipeline", "claude", "gemini", "manual"] as const;
export const MATERIALS_STATUS = ["none", "queued", "generating", "ready", "approved", "failed"] as const;
export const JD_QUALITY = ["full", "snippet"] as const;
export const GAP_TYPES = ["quick_learn", "medium", "hard"] as const;
export const SKILL_STATUS = ["to_learn", "learning", "learned"] as const;
export const LIVENESS = ["live", "closed", "unknown"] as const;
export const YES_NO = ["yes", "no"] as const;
export const CONFIDENCE = ["high", "medium", "low"] as const;
/** posted = read from the posting's salary text (code); estimate = web lookup (ctc tab); none = looked up, nothing usable. */
export const CTC_BASIS = ["posted", "estimate", "none"] as const;

// ---------------------------------------------------------------- government jobs
/**
 * Government jobs follow a different life cycle (deadline-driven, exams, no
 * tailored resume), so they live in their own tab with their own statuses.
 */
export const GOVT_STATUSES = [
  "new",
  "shortlisted",
  "excluded",
  "ready_to_apply",
  "applying",
  "needs_me",
  "applied",
  "exam_scheduled",
  "selected",
  "rejected",
  "missed",
] as const;
export type GovtStatus = (typeof GOVT_STATUSES)[number];
export const GOVT_LEVELS = ["central", "state", "psu", "bank", "defence", "research", "university", "local", "other"] as const;
export const GOVT_ROLE_CATEGORIES = ["it_software", "engineering", "research_scientist", "banking_finance", "general_admin", "teaching", "medical", "police_defence", "other"] as const;
export const GOVT_SOURCES = ["freejobalert", "official", "manual", "gemini_web"] as const;
/** States whose rows can be kept from FreeJobAlert's state government jobs page (govt.freejobalert_pages[].states). The parser supports one state so far; to add another, extend stateRowKept in govt/freejobalert.ts. */
export const FJA_STATES = ["jammu_and_kashmir"] as const;
/** fetched = official notice read; scanned = PDF without a text layer (read by the LLM, quotes unverifiable); mirror = the official PDF as mirrored on FreeJobAlert/a CDN because the official site would not connect (verify on the official site); unreachable / no_link = no official notice could be read. */
export const GOVT_DOC_STATUS = ["fetched", "scanned", "mirror", "unreachable", "no_link", "pending"] as const;

export interface ColumnDef {
  name: string;
  /** Allowed values; enforced as a dropdown in the sheet. */
  enum?: readonly string[];
  /** One-line meaning, shown as the header note in the sheet and in docs. */
  note: string;
  /** Written as a number (so sorting and colour scales work); everything else is text. */
  numeric?: boolean;
}

const c = (name: string, note: string, values?: readonly string[]): ColumnDef => ({ name, note, enum: values });
const n = (name: string, note: string): ColumnDef => ({ name, note, numeric: true });

export const JOB_COLUMNS: ColumnDef[] = [
  c("id", "Stable id: j_ + hash of normalized company|title|location. Never change it."),
  c("title", "Job title as posted."),
  c("company", "Company name."),
  c("location", "Location as posted."),
  c("remote", "Work mode.", REMOTE),
  c("source", "Where the job was found.", SOURCES),
  c("source_job_id", "The source's own job id (for exact de-duplication)."),
  c("url", "Job posting URL."),
  c("apply_url", "Direct application URL (may equal url)."),
  c("ats_type", "Application system detected from apply_url (greenhouse, lever, ashby, workday, ...)."),
  c("date_found", "YYYY-MM-DD the job was first added."),
  c("posted_date", "YYYY-MM-DD the job was posted, if known."),
  c("deadline", "YYYY-MM-DD application deadline, if stated."),
  c("salary", "Salary as posted, verbatim."),
  c("jd_quality", "full = complete JD text; snippet = only a summary was available.", JD_QUALITY),
  n("prerank", "Cheap keyword relevance 0-1, used to pick which jobs get LLM-scored first."),
  n("ai_score", "0-100 fit score computed from the rubric's dimension scores."),
  n("my_score", "Your override 0-100. Leave blank to use ai_score."),
  n("final_score", "my_score if set, else ai_score."),
  c("score_breakdown", "Dimension scores, e.g. skills=80 experience=70 role_fit=85 location_comp=90 growth=70."),
  c("confidence", "Evidence behind the score.", CONFIDENCE),
  c("eligibility", "Hard requirements met? yes / maybe / no (reason in reasons).", ELIGIBILITY),
  c("reasons", "Short reasoning for score and eligibility."),
  c("why_apply", "One-line pitch for applying."),
  c("matched_skills", "JD requirements you meet."),
  c("missing_skills", "Unmet requirements, each tagged (quick_learn) (medium) or (hard)."),
  c("quick_learn_skills", "Missing skills learnable in a few hours to 2 days."),
  c("near_matches", "Requirements you nearly meet (e.g. 1 year asked, 10 months held)."),
  c("red_flags", "Concerns about the role or posting."),
  c("salary_location_fit", "How salary and location fit your preferences."),
  c("prep_needed", "yes if quick-learn gaps should be closed before applying.", YES_NO),
  c("status", "Pipeline status.", STATUSES),
  c("excluded_reason", "Why it was excluded."),
  c("materials_status", "Tailored resume/cover letter state.", MATERIALS_STATUS),
  c("resume_pdf_link", "Drive link to the tailored resume PDF."),
  c("resume_docx_link", "Drive link to the tailored resume DOCX."),
  n("resume_ats_score", "0-100 ATS keyword/parseability score of the tailored resume."),
  c("ats_missing_keywords", "JD keywords missing from the tailored resume."),
  c("truth_check", "pass / flagged (+ issue count) from the claim verification step."),
  c("cover_letter_link", "Drive link to the cover letter (Google Doc)."),
  c("screening_answers_link", "Drive link to likely screening questions + answers."),
  c("learning_plan_link", "Drive link to the learning plan (prep_first jobs)."),
  c("drive_folder_link", "Drive folder holding this job's files."),
  c("liveness", "Is the posting still open? live / closed / unknown.", LIVENESS),
  c("applied_date", "YYYY-MM-DD you applied."),
  c("follow_up_date", "YYYY-MM-DD to follow up if no response."),
  n("follow_up_count", "Follow-ups sent so far."),
  c("response_date", "YYYY-MM-DD of the first employer response."),
  c("needs_me_reason", "What the apply agent needs from you."),
  c("notes", "Free-form notes."),
  c("found_by", "Who added the row.", FOUND_BY),
  c("scored_by", "Model that produced ai_score, e.g. gemini-flash-latest."),
  c("rubric_version", "rubric.md version used for ai_score."),
  c("last_updated", "ISO timestamp of the last change to this row."),
  // CTC. Shown in the dashboard only: never used
  // for scoring and never passed to resumes, letters or screening answers.
  n("ctc_min_lpa", "Annual CTC, low end, in lakhs (INR). Blank if unknown (e.g. 'up to 20 LPA')."),
  n("ctc_max_lpa", "Annual CTC, high end, in lakhs (INR). Blank if unknown (e.g. '12+ LPA')."),
  c("ctc_basis", "Where the CTC came from: posted (parsed from salary), estimate (web lookup, see the ctc tab), none (lookup found nothing usable).", CTC_BASIS),
  c("ctc_source", "posting (plus the conversion if it was in USD), or the estimate's source URLs (space-separated), or why there's none."),
  c("ctc_confidence", "How far to trust the CTC figure.", CONFIDENCE),
];

export const JD_COLUMNS: ColumnDef[] = [
  c("id", "Job id (same as jobs.id)."),
  c("jd_text", "Full job description as plain text (max 45,000 chars)."),
];

export const SKILL_COLUMNS: ColumnDef[] = [
  c("skill", "Skill name, lowercase canonical form."),
  c("gap_type", "How long it takes to learn.", GAP_TYPES),
  n("jobs_unlocked", "How many shortlisted-or-better jobs list it as missing."),
  n("avg_score_of_those_jobs", "Average final_score of those jobs."),
  c("status", "Your progress.", SKILL_STATUS),
  c("evidence", "What you built with it (filled when marked learned)."),
  c("date_learned", "YYYY-MM-DD."),
  c("learning_plan_link", "Drive link to the learning plan."),
  c("job_ids", "Comma-separated job ids that list this skill as missing."),
];

export const EXCLUSION_COLUMNS: ColumnDef[] = [
  c("type", "What to match.", ["company", "keyword", "title", "location"]),
  c("value", "Text to match (case-insensitive, whole words)."),
  c("reason", "Why."),
  c("added_date", "YYYY-MM-DD."),
];

export const HISTORY_COLUMNS: ColumnDef[] = [
  c("ts", "ISO timestamp."),
  c("job_id", "Job id."),
  c("actor", "pipeline / dashboard / gemini / claude / manual."),
  c("field", "Column that changed."),
  c("old", "Previous value."),
  c("new", "New value."),
];

export const RUN_COLUMNS: ColumnDef[] = [
  c("run_id", "Unique run id."),
  c("started", "ISO timestamp."),
  c("finished", "ISO timestamp."),
  c("found_by", "Who ran it.", FOUND_BY),
  n("fetched", "Jobs fetched from all sources."),
  c("by_source", "Per-source counts, e.g. greenhouse=120 lever=40."),
  n("passed_filters", "Jobs left after filters."),
  n("new_jobs", "New rows appended."),
  n("duplicates", "Jobs skipped as duplicates."),
  n("scored", "Jobs LLM-scored this run."),
  n("closed", "Postings found closed this run (liveness check)."),
  n("govt_new", "Government notices added this run."),
  n("govt_checked", "Government notices read and eligibility-checked this run."),
  c("errors", "Error summary."),
  c("source_calls", 'Requests sent per search source this run, as JSON, e.g. {"indianapi":1}. Monthly quotas are counted from this.'),
];

export const GOVT_COLUMNS: ColumnDef[] = [
  c("id", "Stable id: g_ + hash of organization|advt_no (or listing URL). Never change it."),
  c("title", "Headline of the listing."),
  c("organization", "Recruiting organization, as in the official notice."),
  c("advt_no", "Advertisement / notification number."),
  c("post_names", "Posts in the notice (; separated)."),
  c("level", "Kind of employer.", GOVT_LEVELS),
  c("state", "State for state-level jobs; blank for all-India."),
  c("role_category", "What kind of work.", GOVT_ROLE_CATEGORIES),
  n("vacancies", "Total vacancies in the notice."),
  n("relevance", "0-100: how well the best post fits your profile and goals (LLM)."),
  c("eligibility", "Your eligibility for the best post: yes / maybe / no.", ELIGIBILITY),
  c("eligibility_reasons", "Criterion-by-criterion result (age, education, experience, exam, domicile, ...)."),
  c("eligible_posts", "Posts you are eligible (or maybe eligible) for."),
  c("age_on_cutoff", "Your age on the notice's cut-off date, e.g. 23y 7m (as on 2026-08-01)."),
  c("qualification_summary", "Required qualification, short."),
  c("exam_required", "Qualifying exam needed, e.g. GATE 2025/2026 CS."),
  c("application_start", "YYYY-MM-DD."),
  c("application_end", "YYYY-MM-DD last date to apply."),
  c("fee_last_date", "YYYY-MM-DD last date to pay the fee, if different."),
  c("exam_date", "YYYY-MM-DD (or text if only a month is known)."),
  c("fee_for_me", "Application fee for your category, e.g. INR 500."),
  c("pay", "Pay scale / level."),
  c("application_mode", "online / offline / email / walk_in."),
  c("source", "Where the listing was found.", GOVT_SOURCES),
  c("listing_url", "Aggregator post URL (for reference only)."),
  c("official_url", "Organization's official website or recruitment page."),
  c("notification_url", "Official notification (usually a PDF). The source of truth."),
  c("apply_url", "Official application page."),
  c("doc_status", "Whether the official notice could be read.", GOVT_DOC_STATUS),
  n("doc_attempts", "Fetch attempts for the official notice."),
  c("status", "Your progress.", GOVT_STATUSES),
  c("excluded_reason", "Why it was excluded."),
  c("kit_link", "Drive link to the application kit (Google Doc)."),
  c("application_no", "Registration / application number after applying."),
  c("applied_date", "YYYY-MM-DD you applied."),
  c("needs_me_reason", "What the apply agent needs from you."),
  c("notes", "Free-form notes."),
  c("found_by", "Who added the row.", FOUND_BY),
  c("checked_by", "Model that read the notice."),
  c("date_found", "YYYY-MM-DD first added."),
  c("last_updated", "ISO timestamp of the last change to this row."),
];

export const GOVT_DOC_COLUMNS: ColumnDef[] = [
  c("id", "Govt job id (same as govt_jobs.id)."),
  c("doc_text", "Text of the official notice (never an aggregator's own text for FreeJobAlert rows), max 45,000 chars."),
  c("mirror_url", "FreeJobAlert rows: a notification PDF mirrored on FreeJobAlert or a CDN, read only if the official notice won't connect."),
  c("extraction_json", "Structured criteria read from the notice; eligibility is re-computed from this without the LLM."),
];

export const CTC_COLUMNS: ColumnDef[] = [
  c("key", "normalised company | role family | city, e.g. acme|ai_engineer|bengaluru."),
  c("company", "Company as first looked up."),
  c("role_family", "Role family the title maps to (src/lib/ctc.ts roleFamily)."),
  c("city", "City (or remote / india)."),
  c("title", "The job title used for the lookup."),
  n("min_lpa", "Estimated annual CTC, low end, in lakhs (INR)."),
  n("max_lpa", "Estimated annual CTC, high end, in lakhs (INR)."),
  c("confidence", "The lookup's confidence (high needs two or more sources).", CONFIDENCE),
  c("sources", "Source URLs, space-separated."),
  c("note", "What the figures are based on."),
  c("looked_up", "YYYY-MM-DD of the lookup. Entries are reused for ctc.cache_days."),
  c("model", "Model that did the lookup."),
];

export const TABS = {
  jobs: JOB_COLUMNS,
  jd: JD_COLUMNS,
  skills: SKILL_COLUMNS,
  exclusions: EXCLUSION_COLUMNS,
  history: HISTORY_COLUMNS,
  runs: RUN_COLUMNS,
  govt_jobs: GOVT_COLUMNS,
  govt_docs: GOVT_DOC_COLUMNS,
  ctc: CTC_COLUMNS,
} as const;
export type TabName = keyof typeof TABS;

export const NUMERIC_COLUMNS = new Set(Object.values(TABS).flatMap((cols) => cols.filter((c) => c.numeric).map((c) => c.name)));

/** A row as a plain object keyed by column name. All values are strings in the sheet. */
export type Row = Record<string, string>;

export const JD_MAX_CHARS = 45_000;
