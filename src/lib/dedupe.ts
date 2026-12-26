/**
 * Job identity and de-duplication across sources and across runs.
 *
 * Two postings are the same job when they have the same source id, or the
 * same company + a very similar title + an overlapping city. Seniority words
 * are kept on purpose: "Senior Backend Engineer" is NOT "Backend Engineer"
 * (applyr's rule).
 */
import { createHash } from "node:crypto";
import type { JobPosting } from "./sources/types";

const COMPANY_NOISE = /\b(private|pvt|limited|ltd|inc|llc|llp|corp|corporation|co|company|technologies|technology|tech|labs|india|software|solutions|services|group|holdings)\b/g;

export function normalizeCompany(name: string): string {
  return name.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9 ]/g, " ").replace(COMPANY_NOISE, " ").replace(/\s+/g, " ").trim();
}

// Words that describe the posting rather than the role.
const TITLE_NOISE = new Set(["remote", "hybrid", "onsite", "on", "site", "wfh", "india", "bangalore", "bengaluru", "pune", "mumbai", "hyderabad", "m", "f", "d", "x", "all", "genders", "immediate", "joiner", "joiners"]);

export function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    // Parentheses often carry the specialisation ("(NetSuite Developer)"), so keep
    // their words; work-mode words inside them are dropped as noise below.
    .replace(/\bsr\.?(?=\s|$)/g, "senior")
    .replace(/\bjr\.?(?=\s|$)/g, "junior")
    .replace(/\bsde\b/g, "software development engineer")
    .replace(/\b(full|front|back)[\s-]+(stack|end)\b/g, "$1$2")
    .replace(/[^a-z0-9+# ]/g, " ")
    .split(/\s+/)
    .filter((t) => t && !TITLE_NOISE.has(t))
    .join(" ");
}

const CITY_ALIASES: Record<string, string> = {
  bangalore: "bengaluru", gurgaon: "gurugram", bombay: "mumbai", madras: "chennai", calcutta: "kolkata",
  "new delhi": "delhi", "navi mumbai": "mumbai", noida: "delhi ncr", "delhi ncr": "delhi ncr",
};

/** Set of normalised place tokens in a location string ("Bengaluru, India; Remote" -> {bengaluru, india, remote}). */
export function placeSet(location: string): Set<string> {
  const out = new Set<string>();
  for (const part of location.toLowerCase().split(/[;,/|()-]|\bor\b/)) {
    const p = part.replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim();
    if (!p) continue;
    out.add(CITY_ALIASES[p] ?? p);
  }
  return out;
}

// Country/region words that appear in nearly every location; they only count
// when a location has nothing more specific.
const GENERIC_PLACES = new Set(["india", "in", "ind", "remote", "anywhere", "worldwide", "global", "apac", "asia", "hybrid", "onsite", "on site"]);

/** Specific places (cities) if any, otherwise the generic ones. */
export function specificPlaces(location: string): Set<string> {
  const all = placeSet(location);
  const specific = new Set([...all].filter((p) => !GENERIC_PLACES.has(p)));
  return specific.size ? specific : all;
}

function locationsOverlap(a: string, b: string): boolean {
  if (!a || !b) return true; // unknown location: don't let it block a match
  const A = specificPlaces(a);
  const B = specificPlaces(b);
  for (const x of A) if (B.has(x)) return true;
  return false;
}

/** Sørensen–Dice similarity on character bigrams, 0..1. */
export function similarity(a: string, b: string): number {
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;
  const grams = (s: string) => {
    const m = new Map<string, number>();
    for (let i = 0; i < s.length - 1; i++) m.set(s.slice(i, i + 2), (m.get(s.slice(i, i + 2)) ?? 0) + 1);
    return m;
  };
  const A = grams(a);
  const B = grams(b);
  let overlap = 0;
  for (const [g, n] of A) overlap += Math.min(n, B.get(g) ?? 0);
  return (2 * overlap) / (a.length - 1 + (b.length - 1));
}

export const TITLE_SIMILARITY_THRESHOLD = 0.96;

export function jobId(company: string, title: string, location: string): string {
  const firstPlace = [...specificPlaces(location)].sort()[0] ?? "";
  const key = `${normalizeCompany(company)}|${normalizeTitle(title)}|${firstPlace}`;
  return "j_" + createHash("sha1").update(key).digest("hex").slice(0, 10);
}

/** Minimal identity of a job already in the sheet. */
export interface KnownJob {
  id: string;
  source: string;
  source_job_id: string;
  company: string;
  title: string;
  location: string;
}

export function isSameJob(a: KnownJob | JobPosting, b: KnownJob | JobPosting): boolean {
  if (a.source && a.source === b.source && a.source_job_id && a.source_job_id === b.source_job_id) return true;
  if (normalizeCompany(a.company) !== normalizeCompany(b.company)) return false;
  return titlesMatch(a.title, b.title) && locationsOverlap(a.location, b.location);
}

/**
 * Same role title: identical word sets after normalisation, or a near-identical
 * spelling (hyphenation, typos). An extra word like "SRE" or "Payments" makes
 * it a different role.
 */
export function titlesMatch(a: string, b: string): boolean {
  const na = normalizeTitle(a);
  const nb = normalizeTitle(b);
  const sa = new Set(na.split(" "));
  const sb = new Set(nb.split(" "));
  if (sa.size === sb.size && [...sa].every((t) => sb.has(t))) return true;
  return similarity(na, nb) >= TITLE_SIMILARITY_THRESHOLD;
}

/**
 * Removes postings already known (in the sheet) and duplicates within the
 * batch. When two new postings are the same job, the one with the full JD
 * wins over an Adzuna snippet.
 */
export function dedupe(fresh: JobPosting[], known: KnownJob[]): { unique: (JobPosting & { id: string })[]; duplicates: number } {
  const byCompany = new Map<string, (KnownJob | JobPosting)[]>();
  const add = (j: KnownJob | JobPosting) => {
    const k = normalizeCompany(j.company);
    byCompany.set(k, [...(byCompany.get(k) ?? []), j]);
  };
  known.forEach(add);
  const knownIds = new Set(known.map((k) => k.id));
  const bySourceId = new Set(known.map((k) => `${k.source}:${k.source_job_id}`));

  // Full JDs first, so a snippet duplicate of the same job is the one dropped.
  const ordered = [...fresh].sort((a, b) => (a.jd_quality === b.jd_quality ? 0 : a.jd_quality === "full" ? -1 : 1));
  const unique: (JobPosting & { id: string })[] = [];
  let duplicates = 0;
  for (const job of ordered) {
    const id = jobId(job.company, job.title, job.location);
    const peers = byCompany.get(normalizeCompany(job.company)) ?? [];
    if (knownIds.has(id) || bySourceId.has(`${job.source}:${job.source_job_id}`) || peers.some((p) => isSameJob(p, job))) {
      duplicates++;
      continue;
    }
    unique.push({ ...job, id });
    knownIds.add(id);
    add(job);
  }
  return { unique, duplicates };
}
