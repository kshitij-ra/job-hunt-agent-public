/**
 * LinkedIn, Indeed, Naukri, Glassdoor and Google Jobs through JobSpy
 * (python-jobspy, MIT). JobSpy is Python, so each search is one run of our
 * wrapper `scripts/jobspy_run.py` as a subprocess: JSON Lines on stdout,
 * JobSpy's board errors on stderr. No JobSpy code is copied here.
 *
 *  - Python: JOBSPY_PYTHON, else .cache/jobspy-venv. Missing Python or a
 *    missing jobspy package skips the source with one line, never a crash.
 *  - One spawn per term x query location (see `planQueries`), one at a
 *    time, ctx.pause() between them, each with a timeout tied to the
 *    source's time budget; killed on timeout, complete lines kept.
 *  - Blocks: stderr naming a 403/406/429, "blocked", a proxy or a captcha
 *    stops the source for today (BlockedError -> runs.errors).
 *  - Calls: JobSpy doesn't report its requests, so they are estimated from
 *    what came back: search pages (results / page size, at least one) plus
 *    one page per job when descriptions are fetched (`estimateCalls`).
 *
 * The parser (`parseJobspyLines`) is pure and tested on real output.
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { structuredSalaryText } from "../ctc";
import { env } from "../env";
import { BlockedError } from "../http";
import { REPO_ROOT } from "../paths";
import { normalizeSpace } from "../text";
import { inferRemote } from "./ats";
import type { Source, SourceCtx } from "./framework";
import type { JobPosting } from "./types";

export type JobspySite = "linkedin" | "indeed" | "naukri" | "glassdoor" | "google";

/** Search-results page size per board in JobSpy 1.4.1 (its constant.py files). */
export const PAGE_SIZE: Record<JobspySite, number> = { linkedin: 10, indeed: 100, naukri: 20, glassdoor: 30, google: 10 };
/** Boards where descriptions cost one request per job; Indeed, Glassdoor and Google return them with the search. */
const FETCHES_DESCRIPTIONS: Record<JobspySite, boolean> = { linkedin: true, indeed: false, naukri: true, glassdoor: false, google: false };
export const HOURS_OLD = 72;
/** No single search may take longer than this, even with budget left. */
const SPAWN_CAP_MS = 240_000;

// ---------------------------------------------------------------- queries
export interface JobspyQuery {
  term: string;
  location: string;
  args: string[];
}

/**
 * The wrapper runs for one site: every term in every query location, with
 * per-board rules for "Remote" (pure, tested):
 *  - LinkedIn has no remote filter through JobSpy and "Remote" isn't a place
 *    it can geocode; its India search already lists remote jobs in India,
 *    so "Remote" is skipped.
 *  - Naukri is India-only: "Remote" becomes its work-from-home filter.
 *  - Indeed (India) takes "Remote" as a location.
 *  - Glassdoor needs a real place: "Remote" is skipped.
 *  - Google takes a sentence instead of fields.
 */
export function planQueries(site: JobspySite, terms: string[], locations: string[], resultsWanted: number): JobspyQuery[] {
  const out: JobspyQuery[] = [];
  const common = ["--site", site, "--results-wanted", String(resultsWanted), "--hours-old", String(HOURS_OLD)];
  if (FETCHES_DESCRIPTIONS[site]) common.push("--fetch-description");
  for (const term of terms) {
    for (const location of locations) {
      const remote = /^\s*remote\s*$/i.test(location);
      let args: string[] | null;
      switch (site) {
        case "linkedin":
        case "glassdoor":
          args = remote ? null : ["--search-term", term, "--location", location, ...(site === "glassdoor" ? ["--country-indeed", "india"] : [])];
          break;
        case "naukri":
          args = remote ? ["--search-term", term, "--is-remote"] : ["--search-term", term, "--location", location];
          break;
        case "indeed":
          args = ["--search-term", term, "--location", location, "--country-indeed", "india"];
          break;
        case "google":
          args = ["--google-search-term", remote ? `remote ${term} jobs India since 3 days ago` : `${term} jobs in ${location} since 3 days ago`];
          break;
      }
      if (args) out.push({ term, location, args: [...common, ...args] });
    }
  }
  return out;
}

export function estimateCalls(site: JobspySite, jobs: number, fetchesDescriptions = FETCHES_DESCRIPTIONS[site]): number {
  return Math.max(1, Math.ceil(jobs / PAGE_SIZE[site])) + (fetchesDescriptions ? jobs : 0);
}

// ---------------------------------------------------------------- parsing
/** One line of JobSpy output (JobPost fields; the wrapper leaves out empty ones). */
interface JobspyRow {
  id?: string;
  site?: string;
  job_url?: string;
  job_url_direct?: string;
  title?: string;
  company?: string;
  location?: string;
  date_posted?: string;
  interval?: string;
  min_amount?: number;
  max_amount?: number;
  currency?: string;
  is_remote?: boolean;
  work_from_home_type?: string;
  description?: string;
  skills?: string | string[];
  experience_range?: string;
  job_type?: string;
  job_level?: string;
}

const SOURCE: Record<JobspySite, JobPosting["source"]> = {
  linkedin: "jobspy_linkedin",
  indeed: "jobspy_indeed",
  naukri: "jobspy_naukri",
  glassdoor: "jobspy_glassdoor",
  google: "jobspy_google",
};

/** Below this, a description is a snippet: the scorer should know it's working from a summary. */
const FULL_JD_CHARS = 300;

/**
 * Lowest years of experience in a range like Naukri's "0-2 Yrs", "3-8 Yrs",
 * "5+ Yrs" or "Fresher". Null when it says nothing usable.
 */
export function minYears(range: string | undefined | null): number | null {
  const r = (range ?? "").trim();
  if (!r) return null;
  if (/\bfresher\b/i.test(r)) return 0;
  const m = r.match(/(\d{1,2})\s*(?:\+|plus)?\s*(?:(?:-|–|to)\s*\d{1,2})?\s*(?:years?|yrs?)\b/i);
  return m ? Number(m[1]) : null;
}

// Indeed India gives the state as a code and often no city ("TS, India").
const IN_STATES: Record<string, string> = {
  AP: "Andhra Pradesh", AS: "Assam", BR: "Bihar", CH: "Chandigarh", CT: "Chhattisgarh", DL: "Delhi", GA: "Goa", GJ: "Gujarat", HR: "Haryana",
  HP: "Himachal Pradesh", JH: "Jharkhand", JK: "Jammu and Kashmir", KA: "Karnataka", KL: "Kerala", MH: "Maharashtra", MP: "Madhya Pradesh",
  OR: "Odisha", OD: "Odisha", PB: "Punjab", RJ: "Rajasthan", TN: "Tamil Nadu", TS: "Telangana", TG: "Telangana", UP: "Uttar Pradesh",
  UK: "Uttarakhand", UT: "Uttarakhand", WB: "West Bengal",
};

/** "TS, India" -> "Telangana, India"; anything else unchanged. Pure. */
export function expandStateCode(location: string): string {
  return location.replace(/(^|,\s*)([A-Z]{2})(?=\s*,\s*India\s*$)/, (m, pre: string, code: string) => (IN_STATES[code] ? `${pre}${IN_STATES[code]}` : m));
}

const httpUrl = (u: string | undefined) => (u && /^https?:\/\//i.test(u) ? u : "");

/** One JobSpy row -> JobPosting, or null when it lacks a title or URL. Pure. */
export function mapJobspyRow(site: JobspySite, r: JobspyRow): JobPosting | null {
  const title = normalizeSpace(r.title ?? "");
  const boardUrl = httpUrl(r.job_url);
  // The direct link (the company's own page, when the board gives one) is the
  // better one to open and to check for liveness; the board page is the fallback.
  const url = httpUrl(r.job_url_direct) || boardUrl;
  if (!title || !url) return null;
  const location = expandStateCode(normalizeSpace(r.location ?? ""));
  const wfh = (r.work_from_home_type ?? "").toLowerCase();
  const remote: JobPosting["remote"] = r.is_remote ? "remote" : wfh.includes("hybrid") ? "hybrid" : wfh.includes("office") ? "onsite" : inferRemote(null, location, title);
  const skills = Array.isArray(r.skills) ? r.skills.join(", ") : (r.skills ?? "");
  const description = (r.description ?? "").trim();
  // A board that gave no description still gave facts the scorer can use.
  const extras = [r.experience_range && `Experience: ${r.experience_range}`, skills && `Skills: ${skills}`].filter(Boolean).join("\n");
  const jd_text = [description, extras].filter(Boolean).join("\n\n");
  const years = minYears(r.experience_range);
  const job: JobPosting = {
    source: SOURCE[site],
    source_job_id: r.id || boardUrl || url,
    company: normalizeSpace(r.company ?? "") || "Unknown",
    title,
    location: location || (remote === "remote" ? "Remote" : ""),
    remote,
    url,
    apply_url: url,
    posted_date: /^\d{4}-\d\d-\d\d/.test(r.date_posted ?? "") ? r.date_posted!.slice(0, 10) : "",
    deadline: "",
    salary: structuredSalaryText({ min_amount: r.min_amount, max_amount: r.max_amount, interval: r.interval, currency: r.currency }),
    jd_text,
    jd_quality: description.length >= FULL_JD_CHARS ? "full" : "snippet",
  };
  if (years !== null) job.min_years = years;
  return job;
}

/**
 * Complete JSON lines of wrapper output -> postings. A cut-off last line (a
 * killed process) or a stray non-JSON line is skipped, not an error.
 */
export function parseJobspyLines(site: JobspySite, stdout: string): JobPosting[] {
  const out: JobPosting[] = [];
  for (const line of stdout.split(/\r?\n/)) {
    const t = line.trim();
    if (!t.startsWith("{")) continue;
    let row: JobspyRow;
    try {
      row = JSON.parse(t);
    } catch {
      continue;
    }
    const job = mapJobspyRow(site, row);
    if (job) out.push(job);
  }
  return out;
}

const BLOCK_RE = /\b(403|406|429)\b|blocked|use a proxy|captcha|rate[- ]limit/i;

/** The board error worth reporting from the wrapper's stderr, and whether it's a block. Pure. */
export function readStderr(stderr: string): { blocked: boolean; message: string; notInstalled: boolean } {
  const lines = stderr.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const notInstalled = lines.some((l) => /jobspy is not installed|No module named ['"]?jobspy/i.test(l));
  const errors = lines.filter((l) => /^jobspy error:/i.test(l)).map((l) => l.replace(/^jobspy error:\s*[a-z_]+:\s*/i, ""));
  const blockLine = lines.find((l) => /^(jobspy error:|ERROR:)/i.test(l) && BLOCK_RE.test(l));
  const message = (blockLine?.replace(/^(jobspy error:\s*[a-z_]+:|ERROR:[\w.]+:)\s*/i, "") ?? errors[0] ?? lines.at(-1) ?? "").slice(0, 200);
  return { blocked: !!blockLine, message, notInstalled };
}

// ---------------------------------------------------------------- running
export function jobspyPython(): string | null {
  const fromEnv = env("JOBSPY_PYTHON");
  if (fromEnv) return fromEnv;
  const venv = join(REPO_ROOT, ".cache", "jobspy-venv", process.platform === "win32" ? "Scripts/python.exe" : "bin/python");
  return existsSync(venv) ? venv : null;
}

export interface SpawnResult {
  stdout: string;
  stderr: string;
  /** Exit code; null when killed (timeout or the source's deadline). */
  code: number | null;
  /** The Python couldn't be started at all (ENOENT). */
  missing?: boolean;
}

export type SpawnFn = (python: string, args: string[], timeoutMs: number, signal: AbortSignal) => Promise<SpawnResult>;

const spawnWrapper: SpawnFn = (python, args, timeoutMs, signal) =>
  new Promise((resolve) => {
    let stdout = "";
    let stderr = "";
    let settled = false;
    const child = spawn(python, [join(REPO_ROOT, "scripts", "jobspy_run.py"), ...args], { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    const kill = () => child.kill("SIGKILL");
    const timer = setTimeout(kill, timeoutMs);
    signal.addEventListener("abort", kill, { once: true });
    const done = (r: SpawnResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", kill);
      resolve(r);
    };
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("error", (e: NodeJS.ErrnoException) => done({ stdout, stderr: stderr + e.message, code: null, missing: e.code === "ENOENT" }));
    child.on("close", (code) => done({ stdout, stderr, code }));
  });

const SETUP_HINT = "set JOBSPY_PYTHON, or create .cache/jobspy-venv with scripts/requirements-jobspy.txt (docs/run-on-your-pc.md)";

/** Runs one site's searches. `spawnFn` and `python` are for tests. */
export async function runJobspy(site: JobspySite, ctx: SourceCtx, o: { spawnFn?: SpawnFn; python?: string | null } = {}): Promise<{ jobs: JobPosting[]; errors: string[]; calls: number }> {
  const python = o.python !== undefined ? o.python : jobspyPython();
  if (!python) return { jobs: [], errors: [`${ctx.name}: skipped (no Python with JobSpy: ${SETUP_HINT})`], calls: 0 };
  const run = o.spawnFn ?? spawnWrapper;
  const resultsWanted = ctx.cfg.results_wanted ?? ctx.cfg.max_pages * PAGE_SIZE[site];
  const queries = planQueries(site, ctx.terms, ctx.locations, resultsWanted);
  const errors: string[] = [];
  for (let i = 0; i < queries.length; i++) {
    const q = queries[i];
    if (ctx.expired()) {
      errors.push(`${ctx.name}: time budget used up after ${i} of ${queries.length} searches`);
      break;
    }
    if (i > 0) await ctx.pause();
    const timeout = Math.min(SPAWN_CAP_MS, ctx.timeLeftMs());
    const t0 = Date.now();
    const r = await run(python, q.args, timeout, ctx.signal);
    if (r.missing) return { jobs: [], errors: [`${ctx.name}: skipped (cannot start ${python}: ${SETUP_HINT})`], calls: 0 };
    const err = readStderr(r.stderr);
    if (err.notInstalled || r.code === 3) return { jobs: [], errors: [`${ctx.name}: skipped (jobspy is not installed for ${python}: ${SETUP_HINT})`], calls: 0 };
    const jobs = parseJobspyLines(site, r.stdout);
    ctx.keep(jobs);
    ctx.countCalls(estimateCalls(site, jobs.length));
    const secs = ((Date.now() - t0) / 1000).toFixed(0);
    ctx.log(`"${q.term}" in ${q.location}: ${jobs.length} job(s), ${secs} s${r.code === null ? " (killed)" : ""}`);
    if (err.blocked) throw new BlockedError(0, `${site} via JobSpy`, err.message || "blocked");
    if (ctx.signal.aborted) break; // runSource reports the time budget
    if (r.code === null) errors.push(`${ctx.name} "${q.term}" in ${q.location}: stopped after ${secs} s (time limit); kept ${jobs.length} job(s)`);
    else if (r.code !== 0) errors.push(`${ctx.name} "${q.term}" in ${q.location}: ${err.message || `exit ${r.code}`}`);
  }
  return { jobs: [], errors, calls: 0 };
}

function jobspySource(site: JobspySite): Source {
  return {
    name: SOURCE[site] as Source["name"],
    run: (ctx) => runJobspy(site, ctx),
  };
}

export const jobspyLinkedinSource = jobspySource("linkedin");
export const jobspyIndeedSource = jobspySource("indeed");
export const jobspyNaukriSource = jobspySource("naukri");
export const jobspyGlassdoorSource = jobspySource("glassdoor");
export const jobspyGoogleSource = jobspySource("google");
