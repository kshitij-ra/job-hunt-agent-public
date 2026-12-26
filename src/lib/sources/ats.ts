/**
 * Greenhouse, Lever, Ashby, Workable, SmartRecruiters, Recruitee and Breezy
 * public job-board APIs. No auth, no scraping.
 * Each `parse*` function is pure (tested against fixtures in test/fixtures);
 * each `fetch*` function does the network call.
 */
import type { Company } from "../config";
import { fetchJson, fetchText, mapLimit } from "../http";
import { htmlToText, isoDate, normalizeSpace } from "../text";
import type { JobPosting } from "./types";

/** Infers remote/hybrid/onsite from an explicit field or the location text. */
export function inferRemote(explicit: string | undefined | null, location: string, title = ""): JobPosting["remote"] {
  const e = (explicit ?? "").toLowerCase().replace(/[^a-z]/g, "");
  if (e === "remote") return "remote";
  if (e === "hybrid") return "hybrid";
  if (e === "onsite" || e === "inoffice") return "onsite";
  const t = `${location} ${title}`.toLowerCase();
  if (/\bremote\b|work from home|\bwfh\b|anywhere/.test(t)) return "remote";
  if (/\bhybrid\b/.test(t)) return "hybrid";
  return location ? "onsite" : "unknown";
}

// ---------------- Greenhouse ----------------
interface GhJob {
  id: number | string;
  title: string;
  absolute_url: string;
  location?: { name?: string };
  first_published?: string;
  updated_at?: string;
  application_deadline?: string | null;
  content?: string;
  company_name?: string;
}

export function parseGreenhouse(data: { jobs: GhJob[] }, company: Company): JobPosting[] {
  return (data.jobs ?? []).map((j) => {
    const location = normalizeSpace(j.location?.name ?? "");
    return {
      source: "greenhouse",
      source_job_id: String(j.id),
      company: company.name,
      title: normalizeSpace(j.title),
      location,
      remote: inferRemote(null, location, j.title),
      url: j.absolute_url,
      apply_url: j.absolute_url,
      posted_date: isoDate(j.first_published ?? j.updated_at),
      deadline: isoDate(j.application_deadline),
      salary: "",
      jd_text: htmlToText(j.content ?? ""),
      jd_quality: "full",
    };
  });
}

export async function fetchGreenhouse(company: Company): Promise<JobPosting[]> {
  const data = await fetchJson<{ jobs: GhJob[] }>(
    `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(company.token!)}/jobs?content=true`,
  );
  return parseGreenhouse(data, company);
}

// ---------------- Lever ----------------
interface LeverJob {
  id: string;
  text: string;
  hostedUrl: string;
  applyUrl?: string;
  createdAt?: number;
  workplaceType?: string;
  categories?: { location?: string; allLocations?: string[]; commitment?: string };
  descriptionPlain?: string;
  lists?: { text: string; content: string }[];
  additionalPlain?: string;
  salaryRange?: { currency?: string; interval?: string; min?: number; max?: number };
}

export function parseLever(data: LeverJob[], company: Company): JobPosting[] {
  return (data ?? []).map((j) => {
    const locs = j.categories?.allLocations?.length ? j.categories.allLocations : [j.categories?.location ?? ""];
    const location = normalizeSpace(locs.filter(Boolean).join("; "));
    const jd = [
      j.descriptionPlain ?? "",
      ...(j.lists ?? []).map((l) => `${l.text}\n${htmlToText(l.content)}`),
      j.additionalPlain ?? "",
    ]
      .map((s) => s.trim())
      .filter(Boolean)
      .join("\n\n");
    const s = j.salaryRange;
    return {
      source: "lever",
      source_job_id: j.id,
      company: company.name,
      title: normalizeSpace(j.text),
      location,
      remote: inferRemote(j.workplaceType, location, j.text),
      url: j.hostedUrl,
      apply_url: j.applyUrl ?? j.hostedUrl,
      posted_date: isoDate(j.createdAt),
      deadline: "",
      salary: s && (s.min || s.max) ? `${s.currency ?? ""} ${s.min ?? "?"}-${s.max ?? "?"} ${s.interval ?? ""}`.trim() : "",
      jd_text: jd,
      jd_quality: "full",
    };
  });
}

export async function fetchLever(company: Company): Promise<JobPosting[]> {
  const t = encodeURIComponent(company.token!);
  // Most boards are on the global API; EU-hosted boards 404 there and live on api.eu.lever.co.
  try {
    return parseLever(await fetchJson<LeverJob[]>(`https://api.lever.co/v0/postings/${t}?mode=json`), company);
  } catch (e: any) {
    if (e?.status !== 404) throw e;
    return parseLever(await fetchJson<LeverJob[]>(`https://api.eu.lever.co/v0/postings/${t}?mode=json`), company);
  }
}

// ---------------- Ashby ----------------
interface AshbyJob {
  id: string;
  title: string;
  location?: string;
  secondaryLocations?: { location?: string }[];
  isRemote?: boolean;
  workplaceType?: string;
  publishedAt?: string;
  jobUrl: string;
  applyUrl?: string;
  descriptionPlain?: string;
  descriptionHtml?: string;
  isListed?: boolean;
  compensation?: { compensationTierSummary?: string | null; scrapeableCompensationSalarySummary?: string | null };
}

export function parseAshby(data: { jobs: AshbyJob[] }, company: Company): JobPosting[] {
  return (data.jobs ?? [])
    .filter((j) => j.isListed !== false)
    .map((j) => {
      const location = normalizeSpace(
        [j.location ?? "", ...(j.secondaryLocations ?? []).map((l) => l.location ?? "")].filter(Boolean).join("; "),
      );
      return {
        source: "ashby",
        source_job_id: j.id,
        company: company.name,
        title: normalizeSpace(j.title),
        location,
        remote: j.isRemote ? "remote" : inferRemote(j.workplaceType, location, j.title),
        url: j.jobUrl,
        apply_url: j.applyUrl ?? j.jobUrl,
        posted_date: isoDate(j.publishedAt),
        deadline: "",
        salary: j.compensation?.scrapeableCompensationSalarySummary ?? j.compensation?.compensationTierSummary ?? "",
        jd_text: (j.descriptionPlain ?? htmlToText(j.descriptionHtml ?? "")).trim(),
        jd_quality: "full",
      };
    });
}

export async function fetchAshby(company: Company): Promise<JobPosting[]> {
  const data = await fetchJson<{ jobs: AshbyJob[] }>(
    `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(company.token!)}?includeCompensation=true`,
  );
  return parseAshby(data, company);
}

// ---------------- Workable ----------------
// The widget API (www.workable.com/api/accounts/<slug>?details=true) returns the whole
// board with full descriptions in ONE request. apply.workable.com's v3 list API pages
// 10 at a time and has no descriptions, so a board would need 1 + N requests there.
interface WorkableJob {
  title: string;
  shortcode: string;
  employment_type?: string;
  telecommuting?: boolean;
  department?: string;
  url?: string;
  shortlink?: string;
  application_url?: string;
  published_on?: string;
  country?: string;
  city?: string;
  state?: string;
  experience?: string;
  locations?: { country?: string; city?: string; region?: string; hidden?: boolean }[];
  description?: string;
}

export function parseWorkable(data: { jobs?: WorkableJob[] }, company: Company): JobPosting[] {
  return (data.jobs ?? []).map((j) => {
    const places = (j.locations ?? []).filter((l) => !l.hidden).map((l) => [l.city, l.country].filter(Boolean).join(", "));
    const location = normalizeSpace((places.length ? places : [[j.city, j.country].filter(Boolean).join(", ")]).filter(Boolean).join("; "));
    const url = j.url ?? j.shortlink ?? `https://apply.workable.com/j/${j.shortcode}`;
    return {
      source: "workable",
      source_job_id: j.shortcode,
      company: company.name,
      title: normalizeSpace(j.title),
      location,
      remote: j.telecommuting ? "remote" : inferRemote(null, location, j.title),
      url,
      apply_url: j.application_url ?? url,
      posted_date: isoDate(j.published_on),
      deadline: "",
      salary: "",
      jd_text: htmlToText(j.description ?? ""),
      jd_quality: "full",
    } satisfies JobPosting;
  });
}

export async function fetchWorkable(company: Company): Promise<JobPosting[]> {
  const data = await fetchJson<{ jobs?: WorkableJob[] }>(`https://www.workable.com/api/accounts/${encodeURIComponent(company.token!)}?details=true`, { timeoutMs: 60_000 });
  return parseWorkable(data, company);
}

// ---------------- SmartRecruiters ----------------
// The list has no descriptions; each posting's detail is another request. So the fetcher
// takes details only for postings in India or marked remote (the only ones the filters
// can keep), newest first, at most SR_MAX_DETAILS a run; other postings are not returned.
interface SrLocation { city?: string; region?: string; country?: string; remote?: boolean; hybrid?: boolean; fullLocation?: string }
interface SrPosting {
  id: string;
  name: string;
  releasedDate?: string;
  location?: SrLocation;
  typeOfEmployment?: { label?: string };
  postingUrl?: string;
  applyUrl?: string;
  compensation?: { min?: number; max?: number; currency?: string; period?: string };
  jobAd?: { sections?: Record<string, { title?: string; text?: string } | undefined> };
}

export const SR_MAX_DETAILS = 30;
const SR_SECTIONS = ["companyDescription", "jobDescription", "qualifications", "additionalInformation"];

/** Postings the filters could keep: located in India, or remote. */
export function srRelevant(p: SrPosting): boolean {
  const l = p.location;
  return l?.country?.toLowerCase() === "in" || !!l?.remote;
}

export function parseSmartRecruiters(postings: SrPosting[], company: Company): JobPosting[] {
  return postings.map((p) => {
    const l = p.location ?? {};
    // Some companies (ServiceNow) send fullLocation as bare commas; fall back to the parts then.
    const tidy = (s: string) => normalizeSpace(s.replace(/(,\s*)+/g, ", ")).replace(/^[,\s]+|[,\s]+$/g, "");
    const location = tidy(l.fullLocation ?? "") || tidy([l.city, l.region, l.country?.toUpperCase()].filter(Boolean).join(", "));
    const sections = SR_SECTIONS.map((k) => p.jobAd?.sections?.[k]).filter((s) => s?.text);
    const jd = sections.map((s) => `${s!.title ?? ""}\n${htmlToText(s!.text!)}`.trim()).join("\n\n");
    const c = p.compensation;
    const url = p.postingUrl ?? `https://jobs.smartrecruiters.com/${encodeURIComponent(company.token!)}/${p.id}`;
    return {
      source: "smartrecruiters",
      source_job_id: p.id,
      company: company.name,
      title: normalizeSpace(p.name),
      location,
      remote: l.remote ? "remote" : l.hybrid ? "hybrid" : inferRemote(null, location, p.name),
      url,
      apply_url: p.applyUrl ?? url,
      posted_date: isoDate(p.releasedDate),
      deadline: "",
      salary: c && (c.min || c.max) ? `${c.currency ?? ""} ${c.min ?? "?"}-${c.max ?? "?"} ${(c.period ?? "").toLowerCase()}`.trim() : "",
      // Without the detail request there is only the title and place.
      jd_text: jd || `${p.name}\n${location}${p.typeOfEmployment?.label ? `\n${p.typeOfEmployment.label}` : ""}`,
      jd_quality: jd ? "full" : "snippet",
    } satisfies JobPosting;
  });
}

export async function fetchSmartRecruiters(company: Company): Promise<JobPosting[]> {
  const id = encodeURIComponent(company.token!);
  const all: SrPosting[] = [];
  for (let offset = 0, total = Infinity; offset < total; offset += 100) {
    if (offset >= 1000) throw new Error("more than 1000 postings; not fetched (liveness would be wrong)");
    const page = await fetchJson<{ totalFound?: number; content?: SrPosting[] }>(`https://api.smartrecruiters.com/v1/companies/${id}/postings?limit=100&offset=${offset}`);
    all.push(...(page.content ?? []));
    total = page.totalFound ?? 0;
    if (!page.content?.length) break;
  }
  const relevant = all.filter(srRelevant).sort((a, b) => (b.releasedDate ?? "").localeCompare(a.releasedDate ?? ""));
  const detailed = await mapLimit(relevant.slice(0, SR_MAX_DETAILS), 3, async (p) => {
    try {
      return await fetchJson<SrPosting>(`https://api.smartrecruiters.com/v1/companies/${id}/postings/${encodeURIComponent(p.id)}`);
    } catch {
      return p; // keep the posting as a snippet rather than lose it
    }
  });
  return parseSmartRecruiters([...detailed, ...relevant.slice(SR_MAX_DETAILS)], company);
}

// ---------------- Recruitee ----------------
interface RecruiteeOffer {
  id: number;
  title?: string;
  description?: string;
  requirements?: string | null;
  location?: string;
  city?: string;
  country?: string;
  remote?: boolean;
  hybrid?: boolean;
  on_site?: boolean;
  careers_url?: string;
  careers_apply_url?: string;
  published_at?: string;
  status?: string;
  salary?: { min?: number | null; max?: number | null; currency?: string | null; period?: string | null };
  translations?: Record<string, { title?: string; description?: string; requirements?: string | null }>;
}

export function parseRecruitee(data: { offers?: RecruiteeOffer[] }, company: Company): JobPosting[] {
  return (data.offers ?? [])
    .filter((o) => !o.status || o.status === "published")
    .map((o) => {
      const t = o.translations?.en;
      const location = normalizeSpace(o.location ?? [o.city, o.country].filter(Boolean).join(", "));
      const title = o.title ?? t?.title ?? "";
      const url = o.careers_url ?? "";
      const sal = o.salary;
      return {
        source: "recruitee",
        source_job_id: String(o.id),
        company: company.name,
        title: normalizeSpace(title),
        location,
        remote: o.remote ? "remote" : o.hybrid ? "hybrid" : o.on_site ? "onsite" : inferRemote(null, location, title),
        url,
        apply_url: o.careers_apply_url ?? url,
        // "2026-11-03 10:47:22 UTC"
        posted_date: isoDate(o.published_at?.replace(" UTC", "Z").replace(" ", "T")),
        deadline: "",
        salary: sal && (sal.min || sal.max) ? `${sal.currency ?? ""} ${sal.min ?? "?"}-${sal.max ?? "?"} ${sal.period ?? ""}`.trim() : "",
        jd_text: [o.description ?? t?.description, o.requirements ?? t?.requirements].filter(Boolean).map((h) => htmlToText(h!)).join("\n\n"),
        jd_quality: "full",
      } satisfies JobPosting;
    });
}

export async function fetchRecruitee(company: Company): Promise<JobPosting[]> {
  return parseRecruitee(await fetchJson<{ offers?: RecruiteeOffer[] }>(`https://${encodeURIComponent(company.token!)}.recruitee.com/api/offers/`, { timeoutMs: 60_000 }), company);
}

// ---------------- Breezy HR ----------------
// <slug>.breezy.hr/json lists postings (title, place, type, department, salary) but no
// description. Each posting's page carries a schema.org JobPosting with it, so the
// fetcher reads that page for postings in India (or open to anywhere), newest first, at
// most BREEZY_MAX_DETAILS a run; the rest stay snippets.
interface BreezyJob {
  id: string;
  name: string;
  url: string;
  published_date?: string;
  type?: { name?: string };
  location?: { name?: string; country?: { id?: string }; is_remote?: boolean; remote_details?: { value?: string } };
  locations?: { name?: string }[];
  department?: string;
  salary?: string;
}

export const BREEZY_MAX_DETAILS = 20;

/** Postings the filters could keep: in India, or placed "anywhere"/worldwide/APAC/Asia. */
export function breezyRelevant(j: BreezyJob): boolean {
  const place = [j.location?.name, ...(j.locations ?? []).map((l) => l.name)].join(" ");
  return j.location?.country?.id === "IN" || /\b(india|anywhere|worldwide|global|apac|asia)\b/i.test(place);
}

/** The description (HTML) from the JobPosting JSON-LD of a Breezy posting page, or "". */
export function breezyDescription(html: string): string {
  for (const [, body] of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    try {
      const o = JSON.parse(body);
      if (o?.["@type"] === "JobPosting" && typeof o.description === "string") return o.description;
    } catch {
      /* not JSON: try the next block */
    }
  }
  return "";
}

/** `details` maps a posting id to its page's description HTML. */
export function parseBreezy(data: BreezyJob[], company: Company, details: Map<string, string> = new Map()): JobPosting[] {
  return (Array.isArray(data) ? data : []).map((j) => {
    const names = [...new Set([j.location?.name, ...(j.locations ?? []).map((l) => l.name)].filter((n): n is string => !!n))];
    const location = normalizeSpace(names.join("; "));
    const remote = j.location?.remote_details?.value ?? (j.location?.is_remote ? "remote" : "");
    const summary = [j.name, j.department && `Department: ${j.department}`, j.type?.name && `Type: ${j.type.name}`, location && `Location: ${location}`].filter(Boolean).join("\n");
    const description = htmlToText(details.get(j.id) ?? "");
    return {
      source: "breezy",
      source_job_id: j.id,
      company: company.name,
      title: normalizeSpace(j.name),
      location,
      remote: remote === "remote" ? "remote" : remote === "hybrid" ? "hybrid" : inferRemote(null, location, j.name),
      url: j.url,
      apply_url: j.url,
      posted_date: isoDate(j.published_date),
      deadline: "",
      salary: normalizeSpace(j.salary ?? ""),
      jd_text: description ? `${summary}\n\n${description}` : summary,
      jd_quality: description ? "full" : "snippet",
    } satisfies JobPosting;
  });
}

export async function fetchBreezy(company: Company): Promise<JobPosting[]> {
  const list = await fetchJson<BreezyJob[]>(`https://${encodeURIComponent(company.token!)}.breezy.hr/json`);
  const wanted = list.filter(breezyRelevant).sort((a, b) => (b.published_date ?? "").localeCompare(a.published_date ?? "")).slice(0, BREEZY_MAX_DETAILS);
  const details = new Map<string, string>();
  await mapLimit(wanted, 3, async (j) => {
    try {
      details.set(j.id, breezyDescription(await fetchText(j.url, { headers: { accept: "text/html" } })));
    } catch {
      /* keep the posting as a snippet */
    }
  });
  return parseBreezy(list, company, details);
}

/** Application system behind an apply URL; Claude in Chrome uses this to pick its playbook. */
export function detectAtsType(url: string): string {
  let host = "";
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return "unknown";
  }
  const table: [RegExp, string][] = [
    [/greenhouse\.io$/, "greenhouse"],
    [/lever\.co$/, "lever"],
    [/ashbyhq\.com$/, "ashby"],
    [/myworkdayjobs\.com$|workday\.com$/, "workday"],
    [/smartrecruiters\.com$/, "smartrecruiters"],
    [/icims\.com$/, "icims"],
    [/taleo\.net$/, "taleo"],
    [/successfactors\.(com|eu)$|sapsf\./, "successfactors"],
    [/oraclecloud\.com$/, "oracle"],
    [/workable\.com$/, "workable"],
    [/recruitee\.com$/, "recruitee"],
    [/breezy\.hr$/, "breezy"],
    [/darwinbox\.in$|darwinbox\.com$/, "darwinbox"],
    [/keka\.com$/, "keka"],
    [/zohorecruit\.(com|in)$/, "zoho"],
    [/linkedin\.com$/, "linkedin"],
    [/naukri\.com$/, "naukri"],
    [/adzuna\./, "adzuna"],
  ];
  return table.find(([re]) => re.test(host))?.[1] ?? "other";
}
