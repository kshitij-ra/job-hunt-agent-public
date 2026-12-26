/**
 * The tail of discovery, shared by the daily run and `npm run import:gemini`:
 * filters (config + exclusions tab) → dedupe against the Sheet → prerank →
 * new `jobs` rows and `jd` rows. Pure except `appendFresh`. One copy, so an
 * imported job goes through exactly what a fetched one does.
 */
import type { Config } from "./config";
import { dedupe, type KnownJob } from "./dedupe";
import { applyFilters, type Exclusion } from "./filters";
import { buildIdf, prerank, profileSkills } from "./prerank";
import type { Profile } from "./profile";
import { JD_MAX_CHARS, type Row } from "./schema";
import type { Sheet } from "./sheets";
import type { JobPosting } from "./sources";
import { detectAtsType } from "./sources/ats";

export type FreshJob = JobPosting & { id: string; prerank: number; /** Written to the notes column (the Gemini import puts its remarks here). */ notes?: string };

export function newJobRow(j: FreshJob, foundBy: string, now: string): Row {
  return {
    id: j.id, title: j.title, company: j.company, location: j.location, remote: j.remote, source: j.source,
    source_job_id: j.source_job_id, url: j.url, apply_url: j.apply_url, ats_type: detectAtsType(j.apply_url),
    date_found: new Date().toISOString().slice(0, 10), posted_date: j.posted_date, deadline: j.deadline, salary: j.salary, jd_quality: j.jd_quality,
    prerank: String(j.prerank), status: "new", materials_status: "none", liveness: "live", follow_up_count: "0",
    found_by: foundBy, last_updated: now,
    ...(j.notes ? { notes: j.notes } : {}),
  };
}

/** Counts per source: { himalayas: 12, ... } and the "himalayas=12 ..." log string. */
export function countBySource(jobs: Pick<JobPosting, "source">[]): { counts: Record<string, number>; text: string } {
  const counts: Record<string, number> = {};
  for (const j of jobs) counts[j.source] = (counts[j.source] ?? 0) + 1;
  return { counts, text: Object.entries(counts).map(([k, v]) => `${k}=${v}`).join(" ") };
}

/** Groups similar drop reasons ("posted 61 days ago" and "posted 300 days ago" count together). */
export function groupDropReasons(dropped: { reason: string }[]): Record<string, number> {
  const reasons: Record<string, number> = {};
  for (const d of dropped) {
    const key = d.reason.replace(/"[^"]*"/g, '"…"').replace(/\d+/g, "N");
    reasons[key] = (reasons[key] ?? 0) + 1;
  }
  return reasons;
}

export interface DiscoveryTail {
  kept: JobPosting[];
  dropped: { reason: string }[];
  duplicates: number;
  fresh: FreshJob[];
}

export function filterDedupeRank(
  fetched: JobPosting[],
  o: { cfg: Config; exclusions: Exclusion[]; known: Row[]; profile: Pick<Profile, "resume" | "experienceBank"> },
): DiscoveryTail {
  const { kept, dropped } = applyFilters(fetched, o.cfg, o.exclusions);
  const known: KnownJob[] = o.known.map((r) => ({ id: r.id, source: r.source, source_job_id: r.source_job_id, company: r.company, title: r.title, location: r.location }));
  const { unique, duplicates } = dedupe(kept, known);
  const idf = buildIdf(kept);
  const skills = profileSkills(o.profile.resume, o.profile.experienceBank);
  const fresh = unique.map((j) => ({ ...j, prerank: prerank(j, o.cfg.search.title_keywords, skills, idf) }));
  return { kept, dropped, duplicates, fresh };
}

/** Appends the new rows to `jobs` and `jd`; returns the rows (for the caller's in-memory copy). */
export async function appendFresh(sheet: Sheet, fresh: FreshJob[], foundBy: string): Promise<Row[]> {
  if (!fresh.length) return [];
  const now = new Date().toISOString();
  const rows = fresh.map((j) => newJobRow(j, foundBy, now));
  await sheet.append("jobs", rows);
  await sheet.append("jd", fresh.map((j) => ({ id: j.id, jd_text: j.jd_text.slice(0, JD_MAX_CHARS) })));
  return rows;
}
