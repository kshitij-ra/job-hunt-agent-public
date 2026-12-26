/**
 * Custom scrapers: Instahyre, YC jobs,
 * Arc.dev, Cutshort, Wellfound, Built In, Internshala and Foundit. Each is a
 * keyword `Source` (framework.ts) that reads public, logged-out pages.
 *
 * Where a site has it, we read its own data rather than its HTML: an internal
 * JSON API (Instahyre, Foundit) or the JSON a page embeds for its own
 * scripts (`__NEXT_DATA__` on Arc.dev, Cutshort and Wellfound; Inertia's
 * `data-page` on YC). Built In and Internshala have only HTML cards.
 *
 * Every parser is pure and tested against a trimmed real page in
 * test/fixtures. When the structure a parser expects isn't there, it throws
 * `LayoutChangedError` ("layout changed: <what's missing>") instead of
 * returning no jobs, so a site redesign shows up in `runs.errors` rather than
 * as a quiet zero.
 *
 * Windows: Arc.dev, Built In and Foundit post many jobs a day, newest first,
 * and keep the last WINDOW_DAYS (7). YC, Wellfound, Cutshort and Internshala
 * add few a day and keep listings up for weeks (Cutshort's 50 newest AI jobs
 * span ~2 weeks), so they keep SLOW_WINDOW_DAYS (30). Dedupe makes a repeat
 * harmless, and search.max_age_days still applies after.
 *
 * Experience: when a site gives a minimum, it is written into the snippet as
 * "N+ years of experience", which the existing `max_years_required` filter
 * reads (filters.ts), so it applies the same way to every source.
 */
import type { Config } from "../config";
import { decodeEntities, htmlToText, isoDate, normalizeSpace } from "../text";
import type { Source } from "./framework";
import { WINDOW_DAYS, walk, type Req } from "./remote-boards";
import type { JobPosting } from "./types";

export const SLOW_WINDOW_DAYS = 30;
const DAY = 86_400_000;

/** The page no longer has the structure a parser reads. Logged; the source's other pages still run. */
export class LayoutChangedError extends Error {
  constructor(what: string) {
    super(`layout changed: ${what}`);
  }
}

// ---------------------------------------------------------------- helpers (pure)
/** `<script id="__NEXT_DATA__">` JSON, or a LayoutChangedError. */
export function nextData(html: string): any {
  const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) throw new LayoutChangedError("no __NEXT_DATA__ script");
  try {
    return JSON.parse(m[1]);
  } catch {
    throw new LayoutChangedError("__NEXT_DATA__ is not JSON");
  }
}

/** Inertia.js page object from `data-page="..."` (HTML-escaped JSON), or a LayoutChangedError. */
export function inertiaPage(html: string): any {
  const m = html.match(/data-page="([^"]+)"/);
  if (!m) throw new LayoutChangedError("no Inertia data-page attribute");
  try {
    return JSON.parse(decodeEntities(m[1]));
  } catch {
    throw new LayoutChangedError("Inertia data-page is not JSON");
  }
}

/**
 * "Today", "Yesterday", "3 days ago", "2 Weeks Ago", "Reposted 5 Days Ago",
 * "about 2 months", "over 1 year", "8 hours ago" → YYYY-MM-DD (approximate:
 * a month is 30 days). Unreadable → "". Pure.
 */
export function relativeDate(text: string | null | undefined, now = new Date()): string {
  const t = (text ?? "").toLowerCase();
  if (!t.trim()) return "";
  if (/\b(today|just now|moments? ago)\b|\b(minute|min|hour|hr)s?\b/.test(t)) return isoDate(now);
  if (/\byesterday\b/.test(t)) return isoDate(now.getTime() - DAY);
  const m = t.match(/\b(\d+|an?|one)\+?\s*(day|week|month|year)s?\b/);
  if (!m) return "";
  const n = /^\d+$/.test(m[1]) ? Number(m[1]) : 1;
  const unit = { day: 1, week: 7, month: 30, year: 365 }[m[2] as "day"];
  return isoDate(now.getTime() - n * unit * DAY);
}

/** Posted no more than `days` calendar days before today (UTC); undated jobs pass. */
function within(posted: string, now: Date, days: number): boolean {
  if (!posted) return true;
  return (new Date(`${isoDate(now)}T00:00:00Z`).getTime() - new Date(`${posted}T00:00:00Z`).getTime()) / DAY <= days;
}

/** "N+ years of experience" for the max_years_required filter; "" when there's no minimum. */
export function expLine(min: number | string | null | undefined): string {
  const n = typeof min === "string" ? Number(min.match(/\d+(\.\d+)?/)?.[0]) : min;
  if (n === null || n === undefined || !Number.isFinite(n) || n < 1) return "";
  // Floor it: "1.5" must not read as "5+" to the filter's regex.
  return `Experience: ${Math.floor(n)}+ years of experience`;
}

const lines = (...parts: (string | number | false | null | undefined)[]) => parts.filter(Boolean).map((p) => normalizeSpace(String(p))).filter(Boolean).join("\n");
const REMOTE_WORDS = /\b(work from home|wfh|remote)\b/i;

type Draft = Omit<JobPosting, "deadline" | "apply_url"> & { apply_url?: string; deadline?: string };
function job(d: Draft): JobPosting {
  return { ...d, apply_url: d.apply_url || d.url, deadline: d.deadline ?? "" };
}

// ---------------------------------------------------------------- Instahyre (internal JSON API)
interface InstahyreJob {
  id?: number;
  title?: string;
  candidate_title?: string;
  public_url?: string;
  locations?: string;
  keywords?: string[];
  employer?: { company_name?: string; company_tagline?: string; instahyre_note?: string };
}

/**
 * `/api/v1/job_search?skills=<skill>`: 35 jobs a page, India only, no dates
 * and no description (snippets). "Work From Home" is Instahyre's remote.
 */
export function parseInstahyre(data: { objects?: InstahyreJob[] }): JobPosting[] {
  if (!data || !Array.isArray(data.objects)) throw new LayoutChangedError("Instahyre response has no objects array");
  const out: JobPosting[] = [];
  for (const j of data.objects) {
    const title = normalizeSpace(j.title ?? j.candidate_title ?? "");
    if (!j.id || !title || !j.public_url) continue;
    const places = (j.locations ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    const wfh = places.filter((p) => REMOTE_WORDS.test(p));
    const cities = places.filter((p) => !REMOTE_WORDS.test(p));
    out.push(
      job({
        source: "instahyre",
        source_job_id: String(j.id),
        company: normalizeSpace(j.employer?.company_name ?? "") || "Unknown",
        title,
        // Instahyre lists Indian jobs only, so "Work From Home" means remote within India.
        location: [...cities, ...(wfh.length ? ["India (remote)"] : [])].join(", "),
        remote: wfh.length && !cities.length ? "remote" : wfh.length ? "unknown" : "onsite",
        url: j.public_url,
        posted_date: "",
        salary: "",
        jd_text: lines(title, j.employer?.company_name, j.employer?.company_tagline, j.employer?.instahyre_note, j.keywords?.length && `Skills: ${j.keywords.join(", ")}`),
        jd_quality: "snippet",
      }),
    );
  }
  if (data.objects.length && !out.length) throw new LayoutChangedError("Instahyre jobs have no id/title/public_url");
  return out;
}

/** Instahyre filters by skill, not role: "AI engineer" → "AI", "Python developer" → "Python". */
export function instahyreSkills(terms: string[]): string[] {
  const out = terms.map((t) => normalizeSpace(t.replace(/\b(engineers?|developers?)\b/gi, ""))).filter(Boolean);
  const seen = new Set<string>();
  return out.filter((s) => !seen.has(s.toLowerCase()) && !!seen.add(s.toLowerCase()));
}

// ---------------------------------------------------------------- YC jobs (Inertia data-page)
interface YcJob {
  id?: number;
  title?: string;
  url?: string;
  location?: string;
  type?: string;
  roleSpecificType?: string;
  salaryRange?: string;
  equityRange?: string;
  minExperience?: string | null;
  visa?: string;
  skills?: string[];
  companyName?: string;
  companyBatchName?: string;
  companyOneLiner?: string;
  createdAt?: string;
  lastActive?: string;
}

/**
 * YC locations are " / "-separated places with ISO country codes
 * ("Bengaluru, KA, IN / Remote (IN)", "US / IN / SG / Remote"). Open to
 * someone in India: a place in India, or a bare "Remote" where the job says
 * it doesn't need US work authorisation. Pure.
 */
export function ycLocation(loc: string, visa = ""): { ok: boolean; location: string; remote: JobPosting["remote"] } {
  const parts = loc.split(" / ").map((s) => s.trim()).filter(Boolean);
  const india = (p: string) => /\bIN\b/.test(p) || /\bindia\b/i.test(p);
  const inIndia = parts.filter(india);
  const openRemote = parts.some((p) => /^remote$/i.test(p)) && !/US citizen\/visa only/i.test(visa);
  const remoteIndia = inIndia.some((p) => /^remote\b/i.test(p));
  if (!inIndia.length && !openRemote) return { ok: false, location: loc, remote: "unknown" };
  const pretty = inIndia.map((p) => (p === "IN" ? "India" : p.replace(/\bIN\b/g, "India")));
  const location = [...new Set(pretty.length ? pretty : ["Remote"])].join(" / ");
  const remote = remoteIndia || (!inIndia.length && openRemote) ? "remote" : inIndia.length ? "onsite" : "unknown";
  return { ok: true, location: openRemote && inIndia.length && !remoteIndia ? `${location} / Remote` : location, remote };
}

export function parseYc(html: string, now = new Date()): JobPosting[] {
  const page = inertiaPage(html);
  const list: YcJob[] | undefined = page?.props?.jobPostings;
  if (!Array.isArray(list)) throw new LayoutChangedError("YC data-page has no props.jobPostings");
  const out: JobPosting[] = [];
  for (const j of list) {
    if (!j.id || !j.title || !j.url) continue;
    const loc = ycLocation(j.location ?? "", j.visa ?? "");
    const posted = relativeDate(j.createdAt, now);
    if (!loc.ok || !within(posted, now, SLOW_WINDOW_DAYS)) continue;
    const url = `https://www.ycombinator.com${j.url}`;
    out.push(
      job({
        source: "yc",
        source_job_id: String(j.id),
        company: normalizeSpace(j.companyName ?? "") || "Unknown",
        title: normalizeSpace(j.title),
        location: loc.location,
        remote: loc.remote,
        url,
        posted_date: posted,
        salary: normalizeSpace(j.salaryRange ?? ""),
        jd_text: lines(
          j.title,
          j.companyName && `${j.companyName}${j.companyBatchName ? ` (YC ${j.companyBatchName})` : ""}${j.companyOneLiner ? `: ${j.companyOneLiner}` : ""}`,
          j.location && `Location: ${j.location}`,
          j.type && `Type: ${j.type}${j.roleSpecificType ? `, ${j.roleSpecificType}` : ""}`,
          j.minExperience && `Minimum experience: ${j.minExperience}`,
          expLine(j.minExperience),
          j.visa && `Visa: ${j.visa}`,
          j.skills?.length && `Skills: ${j.skills.join(", ")}`,
          j.equityRange && `Equity: ${j.equityRange}`,
        ),
        jd_quality: "snippet",
      }),
    );
  }
  if (list.length && !out.length && !list.some((j) => j.id && j.title && j.url)) throw new LayoutChangedError("YC jobPostings have no id/title/url");
  return out;
}

// ---------------------------------------------------------------- Arc.dev (__NEXT_DATA__)
interface ArcJob {
  randomKey?: string;
  title?: string;
  jobType?: string;
  requiredCountries?: string[];
  urlString?: string;
  postedAt?: number;
  company?: { name?: string; randomKey?: string | null } | null;
  categories?: { name?: string }[];
  experienceLevel?: string;
  experienceLevels?: string[];
  minAnnualSalary?: number | null;
  maxAnnualSalary?: number | null;
  minHourlyRate?: number | null;
  maxHourlyRate?: number | null;
}

/**
 * Arc.dev category pages embed two lists: `arcJobs` (Arc's own clients, no
 * company name) and `externalJobs` (newest first). `requiredCountries` is a
 * list of ISO codes; empty means open to all. Kept: empty, or includes IN.
 */
export function parseArc(html: string, now = new Date()): JobPosting[] {
  const props = nextData(html)?.props?.pageProps;
  const arc: ArcJob[] | undefined = props?.arcJobs;
  const ext: ArcJob[] | undefined = props?.externalJobs;
  if (!Array.isArray(arc) && !Array.isArray(ext)) throw new LayoutChangedError("Arc.dev pageProps has no arcJobs/externalJobs");
  const out: JobPosting[] = [];
  const rows = [...(arc ?? []).map((j) => ({ j, own: true })), ...(ext ?? []).map((j) => ({ j, own: false }))];
  for (const { j, own } of rows) {
    if (!j.randomKey || !j.title || !j.urlString) continue;
    const countries = j.requiredCountries ?? [];
    if (countries.length && !countries.includes("IN")) continue;
    const posted = j.postedAt ? isoDate(j.postedAt * 1000) : "";
    if (!within(posted, now, WINDOW_DAYS)) continue;
    const url = `https://arc.dev/remote-jobs/${own ? "details" : "j"}/${j.urlString}-${j.randomKey}`;
    const pay =
      j.minAnnualSalary || j.maxAnnualSalary
        ? `USD ${j.minAnnualSalary ?? "?"}-${j.maxAnnualSalary ?? "?"} yearly`
        : j.minHourlyRate || j.maxHourlyRate
          ? `USD ${j.minHourlyRate ?? "?"}-${j.maxHourlyRate ?? "?"} hourly`
          : "";
    const levels = [...(j.experienceLevels ?? []), ...(j.experienceLevel ? [j.experienceLevel] : [])];
    out.push(
      job({
        source: "arcdev",
        source_job_id: j.randomKey,
        company: normalizeSpace(j.company?.name ?? "") || "Arc.dev client",
        title: normalizeSpace(j.title),
        location: countries.length ? "India" : "Worldwide",
        remote: "remote",
        url,
        posted_date: posted,
        salary: pay,
        jd_text: lines(
          j.title,
          j.jobType && `Type: ${j.jobType}`,
          levels.length && `Level: ${levels.join(", ")}`,
          `Open to: ${countries.length ? countries.join(", ") : "any country"}`,
          j.categories?.length && `Skills: ${j.categories.map((c) => c.name).filter(Boolean).join(", ")}`,
        ),
        jd_quality: "snippet",
      }),
    );
  }
  if (rows.length && !rows.some(({ j }) => j.randomKey && j.title && j.urlString)) throw new LayoutChangedError("Arc.dev jobs have no randomKey/title/urlString");
  return out;
}

// ---------------------------------------------------------------- Cutshort (__NEXT_DATA__, React Query state)
interface CutshortJob {
  _id?: string;
  publicUrl?: string;
  headline?: string;
  allSkills?: string[];
  locations?: string[];
  companyDetails?: { name?: string };
  companyId?: { name?: string };
  expRange?: { min?: number; max?: number };
  sanitizedComment?: string;
  remoteType?: string;
  roleTypes?: string[];
  salaryRangeText?: string;
  locationsText?: string;
  jobFactSummary?: { postedDate?: string; experience?: string };
}

/**
 * Cutshort listing pages (`/jobs/<skill>-jobs`) carry 50 jobs, newest first,
 * with the full description, in the React Query cache:
 * `pageProps.dehydratedState.queries[queryKey[0] = "jobListData"]
 * .state.data.data.pageData.jobs`.
 */
export function parseCutshort(html: string, now = new Date()): JobPosting[] {
  const queries: any[] | undefined = nextData(html)?.props?.pageProps?.dehydratedState?.queries;
  if (!Array.isArray(queries)) throw new LayoutChangedError("Cutshort __NEXT_DATA__ has no dehydratedState.queries");
  const list: CutshortJob[] | undefined = queries.find((q) => q?.queryKey?.[0] === "jobListData")?.state?.data?.data?.pageData?.jobs;
  if (!Array.isArray(list)) throw new LayoutChangedError("Cutshort has no jobListData query with pageData.jobs");
  const out: JobPosting[] = [];
  for (const j of list) {
    const title = normalizeSpace(j.headline ?? "");
    if (!j._id || !title || !j.publicUrl) continue;
    const posted = isoDate(j.jobFactSummary?.postedDate);
    if (!within(posted, now, SLOW_WINDOW_DAYS)) continue;
    const places = (j.locations ?? []).map((s) => normalizeSpace(s)).filter(Boolean);
    const remote: JobPosting["remote"] = j.remoteType === "remote_only" ? "remote" : j.remoteType === "remote_okay" ? "hybrid" : j.remoteType === "remote_not_okay" ? "onsite" : "unknown";
    const desc = htmlToText(j.sanitizedComment ?? "");
    out.push(
      job({
        source: "cutshort",
        source_job_id: j._id,
        company: normalizeSpace(j.companyDetails?.name ?? j.companyId?.name ?? "") || "Unknown",
        title,
        // Cutshort is India-only; a remote job with no city is remote within India.
        location: [...places, ...(remote === "remote" || remote === "hybrid" ? ["India (remote)"] : [])].join(", ") || "India",
        remote,
        url: j.publicUrl,
        posted_date: posted,
        salary: normalizeSpace(j.salaryRangeText ?? ""),
        jd_text: [
          lines(j.jobFactSummary?.experience && `Experience: ${j.jobFactSummary.experience}`, expLine(j.expRange?.min), j.allSkills?.length && `Skills: ${j.allSkills.join(", ")}`),
          desc,
        ].filter(Boolean).join("\n\n"),
        jd_quality: desc.length > 300 ? "full" : "snippet",
      }),
    );
  }
  if (list.length && !list.some((j) => j._id && j.headline && j.publicUrl)) throw new LayoutChangedError("Cutshort jobs have no _id/headline/publicUrl");
  return out;
}

// ---------------------------------------------------------------- Wellfound (__NEXT_DATA__, Apollo cache)
interface WellfoundListing {
  id?: string;
  slug?: string;
  title?: string;
  description?: string;
  jobType?: string;
  liveStartAt?: number;
  locationNames?: string[];
  remote?: boolean;
  acceptedRemoteLocationNames?: string[];
  compensation?: string;
  yearsExperienceMin?: number | null;
  primaryRoleTitle?: string;
}

/** `/role/l/<role>/india` pages: 20 companies a page, each with its listings, in the Apollo cache. */
export function parseWellfound(html: string, now = new Date()): { jobs: JobPosting[]; pageCount: number } {
  const data: Record<string, any> | undefined = nextData(html)?.props?.pageProps?.apolloState?.data;
  if (!data || typeof data !== "object") throw new LayoutChangedError("Wellfound __NEXT_DATA__ has no apolloState.data");
  // ROOT_QUERY.talent["seoLandingPageJobSearchResults({...})"] = { pageCount, totalJobCount, startups: [{ __ref }] }
  const results = Object.entries(data.ROOT_QUERY?.talent ?? {}).find(([k]) => k.startsWith("seoLandingPageJobSearchResults"))?.[1] as
    | { pageCount?: number; totalJobCount?: number; startups?: { __ref?: string }[] }
    | undefined;
  if (!results) throw new LayoutChangedError("Wellfound ROOT_QUERY.talent has no seoLandingPageJobSearchResults");
  const startups = (results.startups ?? []).map((r) => data[r?.__ref ?? ""]).filter(Boolean);
  if ((results.totalJobCount ?? 0) > 0 && !startups.some((s: any) => s.highlightedJobListings?.some((r: any) => data[r?.__ref]?.title))) {
    throw new LayoutChangedError("Wellfound results have no StartupResult with JobListingSearchResult entries");
  }
  const out: JobPosting[] = [];
  for (const s of startups as any[]) {
    for (const ref of s.highlightedJobListings ?? []) {
      const j: WellfoundListing | undefined = data[ref?.__ref];
      if (!j?.id || !j.title || !j.slug) continue;
      const posted = j.liveStartAt ? isoDate(j.liveStartAt * 1000) : "";
      if (!within(posted, now, SLOW_WINDOW_DAYS)) continue;
      const places = [...new Set(j.locationNames ?? [])];
      const remoteIn = j.acceptedRemoteLocationNames ?? [];
      out.push(
        job({
          source: "wellfound",
          source_job_id: String(j.id),
          company: normalizeSpace(s.name ?? "") || "Unknown",
          title: normalizeSpace(j.title),
          location: [places.join(", "), j.remote ? `Remote${remoteIn.length ? ` (${remoteIn.join(", ")})` : ""}` : ""].filter(Boolean).join("; "),
          remote: j.remote ? (places.length ? "hybrid" : "remote") : "onsite",
          url: `https://wellfound.com/jobs/${j.id}-${j.slug}`,
          posted_date: posted,
          salary: normalizeSpace(j.compensation ?? ""),
          jd_text: [
            lines(j.title, s.name && `${s.name}${s.highConcept ? `: ${s.highConcept}` : ""}`, j.jobType && `Type: ${j.jobType}`, expLine(j.yearsExperienceMin)),
            (j.description ?? "").trim(),
          ].filter(Boolean).join("\n\n"),
          jd_quality: "snippet",
        }),
      );
    }
  }
  return { jobs: out, pageCount: results.pageCount ?? 1 };
}

// ---------------------------------------------------------------- Built In (HTML cards)
/**
 * Built In's search (`/jobs?search=&country=IND`) has no embedded job data
 * beyond a name/url/summary ItemList, so the cards are read: title link,
 * company, work mode, location (or a tooltip list), age, level, summary and
 * skills. Senior and Expert/Leader cards are dropped here (the search
 * targets early-career roles). Kept: a place in India, or remote with none.
 */
export function parseBuiltIn(html: string, now = new Date()): { jobs: JobPosting[]; cards: number } {
  const cards = html.split(/<div id="job-card-/).slice(1);
  const listed = /"@type":"ItemList"[^]*?"numberOfItems":([1-9]\d*)/.test(html) || /href="\/job\/[^"]+\/\d+"/.test(html);
  if (!cards.length && listed) throw new LayoutChangedError("Built In page lists jobs but has no job-card divs");
  const out: JobPosting[] = [];
  let read = 0;
  for (const c of cards) {
    const a = c.match(/<a href="(\/job\/[^"]+\/(\d+))"[^>]*data-id="job-card-title"[^>]*>([\s\S]*?)<\/a>/);
    if (!a) continue;
    read++;
    const span = (icon: string) => c.match(new RegExp(`${icon}[^"]*"[^>]*></i></div>\\s*<span class="font-barlow text-gray-04">([^<]*)</span>`))?.[1]?.trim() ?? "";
    const company = c.match(/data-id="company-title"[^>]*>\s*<span>([\s\S]*?)<\/span>/)?.[1] ?? "";
    const mode = span("fa-house-building");
    const level = span("fa-trophy");
    const tip = c.match(/aria-label="Job locations" data-bs-title="([^"]*)"/)?.[1];
    const places = tip
      ? [...decodeEntities(tip).matchAll(/<div[^>]*>([^<]*)<\/div>/g)].map((m) => m[1].trim())
      : [c.match(/fa-location-dot[^"]*"[^>]*><\/i><\/div>\s*<div><span class="font-barlow text-gray-04">([^<]*)<\/span>/)?.[1]?.trim() ?? ""].filter(Boolean);
    const age = c.match(/fa-clock[^"]*"[^>]*><\/i>([^<]*)<\/span>/)?.[1] ?? "";
    const summary = c.match(/<div class="fs-sm fw-regular mb-md text-gray-04">([\s\S]*?)<\/div>/)?.[1] ?? "";
    const skills = [...c.matchAll(/<span class="fs-xs text-gray-04 mx-sm">([^<]*)<\/span>/g)].map((m) => decodeEntities(m[1]).trim());
    const industries = c.match(/<div class="mb-md fs-xs fw-bold">([^<]*)<\/div>/)?.[1] ?? "";
    if (/^(senior level|expert\/leader)$/i.test(level)) continue;
    // Tooltip places are escaped twice ("Mah&#x101;r&#x101;shtra"), so decode again.
    const india = places.map((p) => normalizeSpace(decodeEntities(p))).filter((p) => /\bIND\b|\bindia\b/i.test(p)).map((p) => p.replace(/\bIND\b/g, "India"));
    const remoteMode = /remote/i.test(mode);
    if (!india.length && !(remoteMode && !places.length)) continue;
    const posted = relativeDate(age, now);
    if (!within(posted, now, WINDOW_DAYS)) continue;
    out.push(
      job({
        source: "builtin",
        source_job_id: a[2],
        company: normalizeSpace(htmlToText(company)) || "Unknown",
        title: normalizeSpace(htmlToText(a[3])),
        location: india.join("; ") || "Remote",
        remote: /^remote$/i.test(mode) ? "remote" : /remote|hybrid/i.test(mode) ? "hybrid" : /office/i.test(mode) ? "onsite" : "unknown",
        url: `https://builtin.com${a[1]}`,
        posted_date: posted,
        salary: "",
        jd_text: lines(mode && `Work mode: ${mode}`, level && `Level: ${level}`, industries && decodeEntities(industries), htmlToText(summary), skills.length && `Top skills: ${skills.join(", ")}`),
        jd_quality: "snippet",
      }),
    );
  }
  if (cards.length && !read) throw new LayoutChangedError("Built In job cards have no title link (data-id=job-card-title)");
  return { jobs: out, cards: cards.length };
}

// ---------------------------------------------------------------- Internshala (HTML cards, jobs section)
/**
 * Internshala's jobs section (`/jobs/<category>-jobs/`, not internships):
 * each card is a `div.individual_internship` with `employment_type="job"`,
 * title link, company, locations, salary, experience, a one-line summary,
 * skills and an age label. Internships (employment_type other than job) are
 * skipped.
 */
export function parseInternshala(html: string, now = new Date()): JobPosting[] {
  const cards = html.split(/<div class="container-fluid individual_internship/).slice(1);
  if (!cards.length) throw new LayoutChangedError("Internshala page has no individual_internship cards");
  const out: JobPosting[] = [];
  let read = 0;
  for (const c of cards) {
    const id = c.match(/internshipId="(\d+)"/)?.[1];
    const a = c.match(/<a class="job-title-href"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/);
    if (!id || !a) continue;
    read++;
    if ((c.match(/employment_type="([^"]*)"/)?.[1] ?? "job") !== "job") continue;
    const company = c.match(/<p class="company-name">([\s\S]*?)<\/p>/)?.[1] ?? "";
    const locBlock = c.match(/<p class="row-1-item\s+locations">([\s\S]*?)<\/p>/)?.[1] ?? "";
    const places = [...locBlock.matchAll(/<a[^>]*>([^<]*)<\/a>/g)].map((m) => normalizeSpace(m[1])).filter(Boolean);
    const salary = c.match(/ic-16-money"><\/i>\s*<span class="desktop">([^<]*)<\/span>/)?.[1] ?? "";
    const exp = c.match(/ic-16-briefcase"><\/i>\s*<span>([^<]*)<\/span>/)?.[1]?.trim() ?? "";
    const about = c.match(/<div class="about_job">[\s\S]*?<div class="text">([\s\S]*?)<\/div>/)?.[1] ?? "";
    const skills = [...c.matchAll(/<div class='job_skill'>([^<]*)<\/div>/g)].map((m) => decodeEntities(m[1]).trim());
    const age = c.match(/ic-16-reschedule"><\/i><span>([^<]*)<\/span>/)?.[1] ?? "";
    const posted = relativeDate(age, now);
    if (!within(posted, now, SLOW_WINDOW_DAYS)) continue;
    const wfh = places.some((p) => REMOTE_WORDS.test(p)) || /work from home/i.test(locBlock);
    const cities = places.filter((p) => !REMOTE_WORDS.test(p));
    const sal = normalizeSpace(decodeEntities(salary));
    out.push(
      job({
        source: "internshala",
        source_job_id: id,
        company: normalizeSpace(htmlToText(company)) || "Unknown",
        title: normalizeSpace(htmlToText(a[2])),
        location: [...cities, ...(wfh ? ["India (remote)"] : [])].join(", ") || "India",
        remote: wfh && !cities.length ? "remote" : wfh ? "hybrid" : "onsite",
        url: `https://internshala.com${a[1]}`,
        posted_date: posted,
        // The listing shows a yearly CTC range ("₹ 3,00,000 - 5,00,000"); say so for the CTC parser.
        salary: sal && /\d/.test(sal) ? `${sal} per year` : "",
        jd_text: lines(exp && `Experience: ${exp}`, expLine(exp), htmlToText(about), skills.length && `Skills: ${skills.join(", ")}`),
        jd_quality: "snippet",
      }),
    );
  }
  if (!read) throw new LayoutChangedError("Internshala cards have no internshipId/job-title-href");
  return out;
}

// ---------------------------------------------------------------- Foundit (internal JSON API)
interface FounditJob {
  jobId?: number;
  id?: string;
  title?: string;
  companyName?: string;
  locations?: string;
  minimumExperience?: { years?: number };
  exp?: string;
  salary?: string;
  hideSalary?: number;
  createdAt?: number;
  skills?: string;
  functions?: string[];
  employmentTypes?: string[];
  jdUrl?: string;
  seoJdUrl?: string;
  applyUrl?: string;
  redirectUrl?: string;
}

/**
 * `/middleware/jobsearch` (the search page's own API): 15 jobs a page with
 * skills but no description. Many are re-posts from other boards; dedupe
 * matches them on company + title + city.
 */
export function parseFoundit(data: { jobSearchResponse?: { data?: FounditJob[] } }, now = new Date()): JobPosting[] {
  const list = data?.jobSearchResponse?.data;
  if (!Array.isArray(list)) throw new LayoutChangedError("Foundit response has no jobSearchResponse.data");
  const out: JobPosting[] = [];
  for (const j of list) {
    const id = j.jobId ?? j.id;
    const path = j.seoJdUrl || j.jdUrl;
    if (!id || !j.title || !path) continue;
    const posted = j.createdAt ? isoDate(j.createdAt) : "";
    if (!within(posted, now, WINDOW_DAYS)) continue;
    const loc = normalizeSpace(j.locations ?? "");
    const url = `https://www.foundit.in${path}`;
    const salary = !j.hideSalary && j.salary && !/^0-0\b/.test(j.salary) ? j.salary : "";
    out.push(
      job({
        source: "foundit",
        source_job_id: String(id),
        company: normalizeSpace(j.companyName ?? "") || "Unknown",
        title: normalizeSpace(j.title),
        location: loc || "India",
        remote: REMOTE_WORDS.test(loc) ? "remote" : "unknown",
        url,
        apply_url: j.applyUrl || j.redirectUrl || url,
        posted_date: posted,
        salary,
        jd_text: lines(j.title, j.companyName, j.exp && `Experience: ${j.exp}`, expLine(j.minimumExperience?.years), j.employmentTypes?.length && `Type: ${j.employmentTypes.join(", ")}`, j.functions?.length && `Function: ${j.functions.join(", ")}`, j.skills && `Skills: ${j.skills}`),
        jd_quality: "snippet",
      }),
    );
  }
  if (list.length && !list.some((j) => (j.jobId ?? j.id) && j.title && (j.seoJdUrl || j.jdUrl))) throw new LayoutChangedError("Foundit jobs have no jobId/title/jdUrl");
  return out;
}

// ---------------------------------------------------------------- sources
const q = encodeURIComponent;
const get = (url: string, opts?: Req["opts"]): Req => ({ url, opts });

/** Instahyre matches jobs to years of experience: comfortable_years, or the hard limit if that is lower (or the only one set). */
const instahyreYears = (s: Config["search"]) => Math.min(s.comfortable_years, s.max_years_required);
function instahyrePage(url: string): Req {
  return {
    url,
    next: (b) => {
      const next = (JSON.parse(b) as { meta?: { next?: string | null } }).meta?.next;
      return next ? instahyrePage(new URL(next, "https://www.instahyre.com").toString()) : undefined;
    },
  };
}
/** Instahyre: skills from search.terms, 35 a page, following meta.next. */
export const instahyreSource: Source = {
  name: "instahyre",
  run: (ctx) =>
    walk(
      ctx,
      instahyreSkills(ctx.terms).map((s) => instahyrePage(`https://www.instahyre.com/api/v1/job_search?skills=${q(s)}&years=${instahyreYears(ctx.config.search)}&offset=0`)),
      (b) => parseInstahyre(JSON.parse(b)),
    ),
};

/** YC: the software-engineer role pages for India and Remote (YC has no keyword search). */
export const ycSource: Source = {
  name: "yc",
  run: (ctx) => walk(ctx, ["india", "remote"].map((l) => get(`https://www.ycombinator.com/jobs/role/software-engineer/${l}`)), (b) => parseYc(b)),
};

/** Arc.dev: category pages (no keyword search, no paging); the newest ~30 remote jobs each. */
export const ARC_CATEGORIES = ["ai", "generative-ai", "machine-learning", "python", "back-end"];
export const arcdevSource: Source = {
  name: "arcdev",
  run: (ctx) => walk(ctx, ARC_CATEGORIES.map((c) => get(`https://arc.dev/remote-jobs/${c}`)), (b) => parseArc(b)),
};

/** Cutshort: skill hub pages seen linked from the site itself (50 newest each, ~1.3 MB a page). */
export const CUTSHORT_PAGES = ["artificial-intelligence-ai-jobs", "machine-learning-ml-jobs", "python-jobs", "remote-python-jobs"];
export const cutshortSource: Source = {
  name: "cutshort",
  run: (ctx) => walk(ctx, CUTSHORT_PAGES.map((p) => get(`https://cutshort.io/jobs/${p}`)), (b) => parseCutshort(b)),
};

/** Wellfound: role pages for India, `?page=N` up to max_pages or the page count. */
export const WELLFOUND_ROLES = ["artificial-intelligence-engineer", "machine-learning-engineer", "software-engineer", "backend-engineer"];
function wellfoundPage(role: string, page = 1): Req {
  return {
    url: `https://wellfound.com/role/l/${role}/india${page > 1 ? `?page=${page}` : ""}`,
    next: (b) => (parseWellfound(b).pageCount > page ? wellfoundPage(role, page + 1) : undefined),
  };
}
export const wellfoundSource: Source = {
  name: "wellfound",
  run: (ctx) => walk(ctx, WELLFOUND_ROLES.map((r) => wellfoundPage(r)), (b) => parseWellfound(b).jobs),
};

/** Built In: keyword search limited to India, 25 a page. */
function builtInPage(term: string, page = 1): Req {
  return {
    url: `https://builtin.com/jobs?search=${q(term)}&country=IND&allLocations=true${page > 1 ? `&page=${page}` : ""}`,
    next: (b) => (parseBuiltIn(b).cards >= 25 ? builtInPage(term, page + 1) : undefined),
  };
}
export const builtinSource: Source = {
  name: "builtin",
  run: (ctx) => walk(ctx, ctx.terms.map((t) => builtInPage(t)), (b) => parseBuiltIn(b).jobs),
};

/** Internshala: the jobs (not internships) category pages for AI and Python. */
export const INTERNSHALA_PAGES = ["artificial-intelligence-ai-jobs", "python-django-jobs"];
export const internshalaSource: Source = {
  name: "internshala",
  run: (ctx) => walk(ctx, INTERNSHALA_PAGES.map((p) => get(`https://internshala.com/jobs/${p}/`)), (b) => parseInternshala(b)),
};

/**
 * Foundit: keyword search in India, 15 a page. The API answered 400
 * ("content negotiation failed") to a plain request and 200 with
 * the search page's own parameters, a browser User-Agent and a Referer.
 */
const FOUNDIT_SIZE = 15;
function founditPage(term: string, start = 0): Req {
  const referer = `https://www.foundit.in/srp/results?query=${q(term)}&locations=India`;
  return {
    url: `https://www.foundit.in/middleware/jobsearch?start=${start}&sort=1&limit=${FOUNDIT_SIZE}&query=${q(term)}&locations=India&queryDerived=true&countries=India`,
    opts: { browserUA: true, headers: { referer } },
    next: (b) => ((JSON.parse(b)?.jobSearchResponse?.data?.length ?? 0) >= FOUNDIT_SIZE ? founditPage(term, start + FOUNDIT_SIZE) : undefined),
  };
}
export const founditSource: Source = {
  name: "foundit",
  run: (ctx) => walk(ctx, ctx.terms.map((t) => founditPage(t)), (b) => parseFoundit(JSON.parse(b))),
};

export const SCRAPER_SOURCES: Source[] = [instahyreSource, ycSource, arcdevSource, cutshortSource, wellfoundSource, builtinSource, internshalaSource, founditSource];
