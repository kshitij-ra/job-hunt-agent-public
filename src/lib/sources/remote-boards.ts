/**
 * Remote job boards with a public API, feed or listing page: Himalayas,
 * Remotive, Jobicy, Remote OK, We Work Remotely (RSS), Working Nomads and
 * NoDesk. Each is its own keyword `Source` (see framework.ts).
 *
 * Every parser is pure and tested against a trimmed real response in
 * test/fixtures. Three things apply to all of them:
 *  - Location: these boards list jobs for the whole world, and most are
 *    limited to the US or Europe. `remoteLocation` keeps only jobs open to
 *    Worldwide / Anywhere / India / APAC / Asia (strict, tested).
 *  - Window: jobs older than WINDOW_DAYS are dropped here. Dedupe makes a
 *    repeat harmless and a missed day loses nothing, so a week is enough.
 *  - Attribution: `url` is the board's own page for the job (the boards'
 *    terms ask for a link back), `apply_url` is the same page.
 */
import { htmlToText, isoDate, normalizeSpace } from "../text";
import type { FetchOpts } from "../http";
import { isStopError, type Source, type SourceCtx } from "./framework";
import type { JobPosting } from "./types";

export const WINDOW_DAYS = 7;

// ---------------------------------------------------------------- location
const INDIA_ASIA = /\b(india|apac|asia[- ]?pacific|asia|indian subcontinent|south asia)\b/i;
const SOUTHEAST_ONLY = /south[- ]?east(ern)? asia|\bsea\b|east asia/i;
const WORLDWIDE = /\b(worldwide|world[- ]?wide|anywhere|global(ly)?|everywhere|international|any ?location|the world)\b/i;
const OTHER_REGION =
  /\b(us|usa|u\.s\.a?|united states|america|americas|north america|latam|latin america|canada|uk|united kingdom|europe|european|eu|emea|germany|france|spain|poland|portugal|brazil|mexico|argentina|australia|new zealand|africa|middle east|cet|est|pst|pdt|edt|cst|gmt|utc)\b/i;

/**
 * Whether one piece of a location ("India", "Anywhere in the World",
 * "Anywhere in the US") is open to someone in India.
 */
function partOpen(part: string): boolean {
  const p = part.trim();
  if (!p) return false;
  if (INDIA_ASIA.test(p)) return !SOUTHEAST_ONLY.test(p) || /\bindia\b/i.test(p);
  if (WORLDWIDE.test(p)) return !OTHER_REGION.test(p) || /\bworld/i.test(p);
  return false;
}

export interface RemoteLocation {
  ok: boolean;
  /** "Worldwide" for open-to-all, else the board's own text (kept so scoring can read it). */
  location: string;
}

/**
 * Strict location filter for remote boards. Accepts a free-text location or a
 * list of regions. Empty means "no restriction stated" and is accepted (the
 * boards use it for worldwide jobs). Pure.
 */
export function remoteLocation(loc: string | string[] | null | undefined): RemoteLocation {
  const parts = (Array.isArray(loc) ? loc : [loc ?? ""])
    .flatMap((l) => String(l).split(/[,;/|]|\bor\b|\band\b/i))
    .map((s) => normalizeSpace(s))
    .filter(Boolean);
  const text = parts.join(", ");
  if (!parts.length) return { ok: true, location: "Worldwide" };
  // A lone "Remote" says nothing about the region (accepted; scoring checks eligibility), but in a
  // list ("Brazil, Remote") it only qualifies the other places.
  if (parts.length === 1 && /^remote$/i.test(parts[0])) return { ok: true, location: "Remote" };
  // "Anywhere in the US" must be judged as a whole phrase, not as pieces split on "in".
  if (parts.some(partOpen)) {
    const worldwide = parts.some((p) => WORLDWIDE.test(p) && partOpen(p)) && !parts.some((p) => /\bindia\b/i.test(p));
    return { ok: true, location: worldwide ? "Worldwide" : parts.filter(partOpen).join(", ") };
  }
  return { ok: false, location: text };
}

function recent(postedDate: string, now: Date): boolean {
  if (!postedDate) return true;
  const age = (now.getTime() - new Date(`${postedDate}T00:00:00Z`).getTime()) / 86_400_000;
  return age <= WINDOW_DAYS;
}

type Mapped = Omit<JobPosting, "remote" | "deadline" | "apply_url"> & { apply_url?: string };
function finish(j: Mapped, loc: RemoteLocation, now: Date): JobPosting | null {
  if (!loc.ok || !j.title || !j.url || !recent(j.posted_date, now)) return null;
  return { ...j, location: loc.location, remote: "remote", deadline: "", apply_url: j.apply_url ?? j.url };
}

const money = (min?: number | null, max?: number | null, cur?: string | null, per?: string | null) =>
  min || max ? `${cur ?? "USD"} ${min ?? "?"}-${max ?? "?"}${per ? ` ${per}` : ""}`.trim() : "";

// ---------------------------------------------------------------- Himalayas
interface HimalayasJob {
  title: string;
  companyName?: string;
  employmentType?: string;
  minSalary?: number | null;
  maxSalary?: number | null;
  salaryPeriod?: string | null;
  currency?: string | null;
  locationRestrictions?: string[];
  description?: string;
  excerpt?: string;
  pubDate?: number;
  applicationLink?: string;
  guid?: string;
}

export function parseHimalayas(data: { jobs?: HimalayasJob[] }, now = new Date()): JobPosting[] {
  const out: JobPosting[] = [];
  for (const j of data.jobs ?? []) {
    const url = j.guid || j.applicationLink || "";
    const job = finish(
      {
        source: "himalayas",
        source_job_id: url,
        company: normalizeSpace(j.companyName ?? "Unknown"),
        title: normalizeSpace(j.title ?? ""),
        location: "",
        url,
        posted_date: j.pubDate ? isoDate(j.pubDate * 1000) : "",
        salary: money(j.minSalary, j.maxSalary, j.currency, j.salaryPeriod),
        jd_text: htmlToText(j.description ?? j.excerpt ?? ""),
        jd_quality: j.description ? "full" : "snippet",
      },
      remoteLocation(j.locationRestrictions),
      now,
    );
    if (job) out.push(job);
  }
  return out;
}

// ---------------------------------------------------------------- Remotive
interface RemotiveJob {
  id: number;
  url: string;
  title: string;
  company_name?: string;
  publication_date?: string;
  candidate_required_location?: string;
  salary?: string;
  description?: string;
}

export function parseRemotive(data: { jobs?: RemotiveJob[] }, now = new Date()): JobPosting[] {
  const out: JobPosting[] = [];
  for (const j of data.jobs ?? []) {
    const job = finish(
      {
        source: "remotive",
        source_job_id: String(j.id),
        company: normalizeSpace(j.company_name ?? "Unknown"),
        title: normalizeSpace(j.title ?? ""),
        location: "",
        url: j.url,
        posted_date: isoDate(j.publication_date ? `${j.publication_date}Z` : ""),
        salary: normalizeSpace(j.salary ?? ""),
        jd_text: htmlToText(j.description ?? ""),
        jd_quality: "full",
      },
      remoteLocation(j.candidate_required_location),
      now,
    );
    if (job) out.push(job);
  }
  return out;
}

// ---------------------------------------------------------------- Jobicy
interface JobicyJob {
  id: number;
  url: string;
  jobTitle: string;
  companyName?: string;
  jobGeo?: string;
  jobDescription?: string;
  jobExcerpt?: string;
  pubDate?: string;
  salaryMin?: number | null;
  salaryMax?: number | null;
  salaryCurrency?: string | null;
  salaryPeriod?: string | null;
}

export function parseJobicy(data: { jobs?: JobicyJob[] }, now = new Date()): JobPosting[] {
  const out: JobPosting[] = [];
  for (const j of data.jobs ?? []) {
    const job = finish(
      {
        source: "jobicy",
        source_job_id: String(j.id),
        company: normalizeSpace(j.companyName ?? "Unknown"),
        title: normalizeSpace(htmlToText(j.jobTitle ?? "")),
        location: "",
        url: j.url,
        posted_date: isoDate(j.pubDate),
        salary: money(j.salaryMin, j.salaryMax, j.salaryCurrency, j.salaryPeriod),
        jd_text: htmlToText(j.jobDescription ?? j.jobExcerpt ?? ""),
        jd_quality: j.jobDescription ? "full" : "snippet",
      },
      remoteLocation(j.jobGeo),
      now,
    );
    if (job) out.push(job);
  }
  return out;
}

// ---------------------------------------------------------------- Remote OK
interface RemoteOkJob {
  id?: string;
  epoch?: number;
  date?: string;
  company?: string;
  position?: string;
  description?: string;
  location?: string;
  url?: string;
  apply_url?: string;
  salary_min?: number;
  salary_max?: number;
  tags?: string[];
}

/** The first array item is a legal notice, not a job; it has no `position`. */
export function parseRemoteOk(data: RemoteOkJob[], now = new Date()): JobPosting[] {
  const out: JobPosting[] = [];
  for (const j of Array.isArray(data) ? data : []) {
    if (!j?.position || !j.id) continue;
    const url = j.url || j.apply_url || "";
    const job = finish(
      {
        source: "remoteok",
        source_job_id: String(j.id),
        company: normalizeSpace(j.company ?? "Unknown"),
        title: normalizeSpace(htmlToText(j.position)),
        location: "",
        url,
        posted_date: j.epoch ? isoDate(j.epoch * 1000) : isoDate(j.date),
        salary: money(j.salary_min, j.salary_max, "USD", "yearly"),
        jd_text: [htmlToText(j.description ?? ""), j.tags?.length ? `Tags: ${j.tags.join(", ")}` : ""].filter(Boolean).join("\n\n"),
        jd_quality: "full",
      },
      remoteLocation(j.location),
      now,
    );
    if (job) out.push(job);
  }
  return out;
}

// ---------------------------------------------------------------- We Work Remotely (RSS)
const xmlTag = (item: string, tag: string) => {
  const m = item.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, "i"));
  if (!m) return "";
  return m[1].replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, "$1").trim();
};

export function parseWeWorkRemotely(xml: string, now = new Date()): JobPosting[] {
  const out: JobPosting[] = [];
  for (const [, item] of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    // "Company: Job title"
    const raw = normalizeSpace(htmlToText(xmlTag(item, "title")));
    const colon = raw.indexOf(": ");
    const company = colon > 0 ? raw.slice(0, colon) : "Unknown";
    const title = colon > 0 ? raw.slice(colon + 2) : raw;
    const url = htmlToText(xmlTag(item, "link")) || htmlToText(xmlTag(item, "guid"));
    const job = finish(
      {
        source: "weworkremotely",
        source_job_id: htmlToText(xmlTag(item, "guid")) || url,
        company,
        title,
        location: "",
        url,
        posted_date: isoDate(xmlTag(item, "pubDate")),
        salary: "",
        jd_text: htmlToText(xmlTag(item, "description")),
        jd_quality: "full",
      },
      remoteLocation(htmlToText(xmlTag(item, "region"))),
      now,
    );
    if (job) out.push(job);
  }
  return out;
}

// ---------------------------------------------------------------- Working Nomads
interface WorkingNomadsJob {
  url: string;
  title: string;
  description?: string;
  company_name?: string;
  category_name?: string;
  tags?: string;
  location?: string;
  pub_date?: string;
}

export function parseWorkingNomads(data: WorkingNomadsJob[], now = new Date()): JobPosting[] {
  const out: JobPosting[] = [];
  for (const j of Array.isArray(data) ? data : []) {
    const job = finish(
      {
        source: "workingnomads",
        source_job_id: j.url,
        company: normalizeSpace(j.company_name ?? "Unknown"),
        title: normalizeSpace(j.title ?? ""),
        location: "",
        url: j.url,
        posted_date: isoDate(j.pub_date),
        salary: "",
        jd_text: [htmlToText(j.description ?? ""), j.tags ? `Tags: ${j.tags}` : ""].filter(Boolean).join("\n\n"),
        jd_quality: "full",
      },
      remoteLocation(j.location),
      now,
    );
    if (job) out.push(job);
  }
  return out;
}

// ---------------------------------------------------------------- NoDesk (HTML)
/**
 * NoDesk's listing page has no API and no JSON-LD: each job is a card
 * (`<li class="dt-s dt-ns …">`) with a title link, a company link, a
 * "Remote: <region>" line, pay and tags. The card has no description, so
 * these jobs are snippets. If the markup changes and no card parses, that is
 * an error (see `nodeskSource`), not an empty result.
 */
export function parseNodesk(html: string, now = new Date(), base = "https://nodesk.co"): JobPosting[] {
  const out: JobPosting[] = [];
  for (const card of html.split(/<li class="dt-s dt-ns/).slice(1)) {
    const a = card.match(/<h2[^>]*><a [^>]*href="?(\/remote-jobs\/[a-z0-9-]+\/)"?[^>]*>([\s\S]*?)<\/a><\/h2>/);
    if (!a) continue;
    // The company is a link on most cards and plain text on a few.
    const company = card.match(/<h3[^>]*>(?:<a [^>]*>)?([\s\S]*?)(?:<\/a>)?<\/h3>/)?.[1] ?? "";
    const region = card.match(/<h4[^>]*>\s*Remote:\s*<\/h4>\s*<h5[^>]*>([\s\S]*?)<\/h5>/)?.[1] ?? "";
    const datetime = card.match(/<time[^>]*datetime="?([^">\s]+)"?/)?.[1] ?? "";
    // Plain-text <h4>s are "Remote:" and the pay (job types and categories are links).
    const pay = [...card.matchAll(/<h4[^>]*>([^<]*)<\/h4>/g)].map((m) => m[1].trim()).find((t) => t && t !== "Remote:") ?? "";
    const tags = [...card.matchAll(/<span class="dib link bg-indigo-\d+[^"]*">([^<]*)<\/span>/g)].map((m) => normalizeSpace(htmlToText(m[1])));
    const types = [...card.matchAll(/href="?\/remote-jobs\/(full-time|part-time|contract|freelance|internship)\/"?[^>]*>([^<]*)</g)].map((m) => m[2]);
    const url = `${base}${a[1]}`;
    const title = normalizeSpace(htmlToText(a[2]));
    const jd = [title, normalizeSpace(htmlToText(company)), types.length ? `Type: ${[...new Set(types)].join(", ")}` : "", tags.length ? `Tags: ${tags.join(", ")}` : ""].filter(Boolean).join("\n");
    const job = finish(
      {
        source: "nodesk",
        source_job_id: a[1].split("/")[2],
        company: normalizeSpace(htmlToText(company)) || "Unknown",
        title,
        location: "",
        url,
        // datetime has no zone ("2026-11-04T08:00:00"): read it as UTC, we only need the day.
        posted_date: isoDate(datetime && !/[zZ]|[+-]\d\d:?\d\d$/.test(datetime) ? `${datetime}Z` : datetime),
        salary: normalizeSpace(htmlToText(pay)),
        jd_text: jd,
        jd_quality: "snippet",
      },
      remoteLocation(htmlToText(region)),
      now,
    );
    if (job) out.push(job);
  }
  return out;
}

// ---------------------------------------------------------------- running them
export interface Req {
  url: string;
  /** The page after this one, from this page's body, or undefined at the end. */
  next?: (body: string) => Req | undefined;
  /** Per-request options (browser User-Agent, headers) for sites that need them. */
  opts?: FetchOpts;
}

/**
 * Walks each request chain (at most ctx.cfg.max_pages pages per chain),
 * pausing between requests; a block or the time budget stops the source, any
 * other error only that chain. `parse` gets the response body.
 */
export async function walk(ctx: SourceCtx, chains: Req[], parse: (body: string) => JobPosting[]) {
  const errors: string[] = [];
  let first = true;
  for (const start of chains) {
    let req: Req | undefined = start;
    for (let page = 1; req && page <= ctx.cfg.max_pages; page++) {
      const { url, next, opts }: Req = req;
      if (ctx.expired()) return { jobs: [], errors, calls: 0 };
      if (!first) await ctx.pause();
      first = false;
      try {
        const body = await ctx.http.text(url, opts);
        ctx.keep(parse(body));
        req = next?.(body);
      } catch (e: any) {
        if (isStopError(e, ctx)) throw e;
        errors.push(`${url}: ${e.message}`);
        break;
      }
    }
  }
  // Jobs went to ctx.keep page by page; calls are counted by ctx.http.
  return { jobs: [], errors, calls: 0 };
}

const q = encodeURIComponent;
const get = (url: string): Req => ({ url });

/** A chain of numbered pages that ends when a page comes back with fewer than `size` items. */
function paged(url: (page: number) => string, count: (body: string) => number, size: number, page = 1): Req {
  return { url: url(page), next: (body) => (count(body) >= size ? paged(url, count, size, page + 1) : undefined) };
}

export const himalayasSource: Source = {
  name: "himalayas",
  // The search endpoint takes a term and a country; results come 20 to a page. Per term:
  // jobs open to India (max_pages pages), then the newest ones with any restriction (1 page;
  // worldwide jobs have an empty restriction list and pass the location filter).
  run: (ctx) =>
    walk(
      ctx,
      ctx.terms.flatMap((t) => {
        const count = (b: string) => (JSON.parse(b) as { jobs?: unknown[] }).jobs?.length ?? 0;
        const base = (page: number, extra = "") => `https://himalayas.app/jobs/api/search?q=${q(t)}&sort=recent${extra}&page=${page}`;
        return [paged((p) => base(p, "&country=India"), count, 20), get(base(1))];
      }),
      (b) => parseHimalayas(JSON.parse(b)),
    ),
};

export const remotiveSource: Source = {
  name: "remotive",
  run: (ctx) => walk(ctx, ctx.terms.map((t) => get(`https://remotive.com/api/remote-jobs?search=${q(t)}&limit=50`)), (b) => parseRemotive(JSON.parse(b))),
};

export const jobicySource: Source = {
  name: "jobicy",
  // Jobicy filters by region slug, not a free term: jobs open to anywhere, then APAC ones.
  run: (ctx) => walk(ctx, ["anywhere", "apac"].map((geo) => get(`https://jobicy.com/api/v2/remote-jobs?count=50&geo=${geo}`)), (b) => parseJobicy(JSON.parse(b))),
};

export const remoteOkSource: Source = {
  name: "remoteok",
  // The newest ~100 of all kinds, plus the ai and python tags (~100 each).
  run: (ctx) => walk(ctx, ["", "?tag=ai", "?tag=python"].map((tag) => get(`https://remoteok.com/api${tag}`)), (b) => parseRemoteOk(JSON.parse(b))),
};

export const weWorkRemotelySource: Source = {
  name: "weworkremotely",
  run: (ctx) =>
    walk(
      ctx,
      ["remote-jobs.rss", "categories/remote-programming-jobs.rss", "categories/remote-back-end-programming-jobs.rss", "categories/remote-full-stack-programming-jobs.rss"].map((f) => get(`https://weworkremotely.com/${f}`)),
      parseWeWorkRemotely,
    ),
};

export const workingNomadsSource: Source = {
  name: "workingnomads",
  run: (ctx) => walk(ctx, [get("https://www.workingnomads.com/api/exposed_jobs/")], (b) => parseWorkingNomads(JSON.parse(b))),
};

export const nodeskSource: Source = {
  name: "nodesk",
  run: (ctx) =>
    walk(
      ctx,
      ["engineering", "ai"].map((c) => get(`https://nodesk.co/remote-jobs/${c}/`)),
      (html) => {
        const jobs = parseNodesk(html);
        // Job links on the page but no card parsed: the markup changed. Say so, don't return "no jobs".
        if (!jobs.length && !html.includes('<li class="dt-s dt-ns') && /<h2[^>]*><a [^>]*href="?\/remote-jobs\/[a-z0-9-]+\/>/.test(html)) {
          throw new Error("page layout changed: job links found but no job cards parsed");
        }
        return jobs;
      },
    ),
};
