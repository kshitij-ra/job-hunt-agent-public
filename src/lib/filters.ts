/**
 * Hard filters from config.yaml + the sheet's exclusions tab. These run
 * before any LLM call, so they must be cheap and predictable.
 */
import type { Config } from "./config";
import type { JobPosting } from "./sources/types";
import { containsTerm } from "./text";
import { normalizeCompany } from "./dedupe";

export interface Exclusion {
  type: "company" | "keyword" | "title" | "location";
  value: string;
}

export interface FilterResult {
  kept: JobPosting[];
  dropped: { job: JobPosting; reason: string }[];
}

/**
 * Lowest "N years" of experience a JD asks for, or null. Looks for
 * "3+ years", "3-5 years", "minimum 4 yrs" followed closely by "experience".
 */
export function yearsRequired(jd: string): number | null {
  const re = /(?:minimum|min\.?|at least|over)?\s*(\d{1,2})\s*(?:\+|plus)?\s*(?:(?:-|–|to)\s*\d{1,2}\s*\+?)?\s*(?:years?|yrs?)(?:'|’)?\b[^.\n]{0,40}?\bexperience/gi;
  const found = [...jd.matchAll(re)].map((m) => Number(m[1])).filter((n) => n > 0 && n < 30);
  return found.length ? Math.min(...found) : null;
}

function ageDays(isoDate: string, today: Date): number | null {
  if (!isoDate) return null;
  return (today.getTime() - new Date(isoDate + "T00:00:00Z").getTime()) / 86_400_000;
}

export function locationAccepted(job: JobPosting, s: Config["search"]): boolean {
  const loc = job.location;
  if (s.locations.some((l) => containsTerm(loc, l))) return true;
  if (job.remote === "remote" && s.remote_ok) {
    // "Remote" with no region is ambiguous; keep it and let scoring judge eligibility.
    const regionless = !loc || /^\s*(remote|anywhere|worldwide)\s*$/i.test(loc);
    return regionless || s.remote_regions.some((r) => containsTerm(loc, r));
  }
  // No location at all (some careers pages): keep, scoring will check.
  return !loc;
}

export function applyFilters(jobs: JobPosting[], cfg: Config, exclusions: Exclusion[] = [], today = new Date()): FilterResult {
  const s = cfg.search;
  const ex = (t: Exclusion["type"]) => exclusions.filter((e) => e.type === t).map((e) => e.value);
  const excludedCompanies = new Set([...s.exclude_companies, ...ex("company")].map(normalizeCompany));
  const excludedKeywords = [...s.exclude_keywords, ...ex("keyword")];
  const excludedTitles = [...s.title_exclude, ...ex("title")];
  const excludedLocations = ex("location");

  const kept: JobPosting[] = [];
  const dropped: FilterResult["dropped"] = [];
  for (const job of jobs) {
    const reason = ((): string | null => {
      if (!job.title || !job.url) return "missing title or url";
      if (excludedCompanies.has(normalizeCompany(job.company))) return `excluded company`;
      if (!s.title_keywords.some((k) => containsTerm(job.title, k))) return "title does not match title_keywords";
      const badTitle = excludedTitles.find((k) => containsTerm(job.title, k));
      if (badTitle) return `title contains "${badTitle}"`;
      const badKw = excludedKeywords.find((k) => containsTerm(job.title, k) || containsTerm(job.jd_text, k));
      if (badKw) return `contains excluded keyword "${badKw}"`;
      const badLoc = excludedLocations.find((l) => containsTerm(job.location, l));
      if (badLoc) return `excluded location "${badLoc}"`;
      if (!locationAccepted(job, s)) return `location "${job.location}" not in search.locations`;
      const age = ageDays(job.posted_date, today);
      if (age !== null && age > s.max_age_days) return `posted ${Math.round(age)} days ago (> max_age_days)`;
      const yrs = job.min_years ?? yearsRequired(job.jd_text);
      if (yrs !== null && yrs > s.max_years_required) return `asks for ${yrs}+ years (> max_years_required)`;
      return null;
    })();
    if (reason) dropped.push({ job, reason });
    else kept.push(job);
  }
  return { kept, dropped };
}
