/**
 * Pure functions behind the dashboard: stats, filters, sorting, follow-ups,
 * calibration, CSV. No I/O here, so it's all unit-tested.
 */
import type { Row, Status } from "../schema";

export const ACTIVE_APPLICATION: Status[] = ["applying", "applied", "interview"];
const RESPONDED: Status[] = ["interview", "offer", "rejected"];

export const num = (s: string | undefined): number | null => {
  const n = Number(s);
  return s === undefined || s === "" || !Number.isFinite(n) ? null : n;
};
export const finalOf = (r: Row): number | null => num(r.final_score) ?? num(r.my_score) ?? num(r.ai_score);

function daysBetween(a: string, b: string): number {
  return Math.round((new Date(b + "T00:00:00Z").getTime() - new Date(a + "T00:00:00Z").getTime()) / 86_400_000);
}
export function addDays(date: string, days: number): string {
  const d = new Date(date + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export interface Stats {
  total: number;
  foundToday: number;
  foundThisWeek: number;
  scored: number;
  byStatus: Record<string, number>;
  funnel: { label: string; count: number }[];
  bySource: { label: string; count: number }[];
  applied: number;
  responded: number;
  responseRate: number | null;
  followUpsDue: number;
  avgScoreShortlisted: number | null;
}

export function computeStats(jobs: Row[], today: string, followUpDays = 7): Stats {
  const count = (pred: (r: Row) => boolean) => jobs.filter(pred).length;
  const byStatus: Record<string, number> = {};
  for (const r of jobs) byStatus[r.status || "new"] = (byStatus[r.status || "new"] ?? 0) + 1;
  const everApplied = (r: Row) => !!r.applied_date;
  const applied = count((r) => !!r.applied_date);
  const responded = count((r) => !!r.applied_date && (RESPONDED.includes(r.status as Status) || !!r.response_date));
  const bySource: Record<string, number> = {};
  for (const r of jobs) bySource[r.source || "unknown"] = (bySource[r.source || "unknown"] ?? 0) + 1;
  const shortlistedScores = jobs.filter((r) => ["shortlisted", "ready_to_apply"].includes(r.status)).map(finalOf).filter((n): n is number => n !== null);
  return {
    total: jobs.length,
    foundToday: count((r) => r.date_found === today),
    foundThisWeek: count((r) => !!r.date_found && daysBetween(r.date_found, today) < 7),
    scored: count((r) => finalOf(r) !== null),
    byStatus,
    funnel: [
      { label: "Found", count: jobs.length },
      { label: "Scored", count: count((r) => finalOf(r) !== null) },
      { label: "Shortlisted+", count: count((r) => ["shortlisted", "prep_first", "ready_to_apply", "applying", "applied", "needs_me", "interview", "offer"].includes(r.status) || !!r.applied_date) },
      { label: "Applied", count: count(everApplied) },
      { label: "Interview", count: count((r) => r.status === "interview" || r.status === "offer") },
      { label: "Offer", count: count((r) => r.status === "offer") },
    ],
    bySource: Object.entries(bySource).map(([label, c]) => ({ label, count: c })).sort((a, b) => b.count - a.count),
    applied,
    responded,
    responseRate: applied ? Math.round((responded / applied) * 100) : null,
    followUpsDue: followUpsDue(jobs, today, followUpDays).length,
    avgScoreShortlisted: shortlistedScores.length ? Math.round(shortlistedScores.reduce((a, b) => a + b, 0) / shortlistedScores.length) : null,
  };
}

/** Applied jobs with no response whose follow-up date has arrived. */
export function followUpsDue(jobs: Row[], today: string, followUpDays = 7, maxFollowUps = 2): Row[] {
  return jobs
    .filter((r) => r.status === "applied" && !r.response_date && Number(r.follow_up_count || 0) < maxFollowUps)
    .filter((r) => {
      const due = r.follow_up_date || (r.applied_date ? addDays(r.applied_date, followUpDays) : "");
      return !!due && due <= today;
    })
    .sort((a, b) => (a.follow_up_date || a.applied_date).localeCompare(b.follow_up_date || b.applied_date));
}

/** Response rate per score band: does a higher score actually predict callbacks? */
export function calibration(jobs: Row[]): { band: string; applied: number; responded: number; rate: number | null }[] {
  const bands = [
    { band: "< 60", lo: -Infinity, hi: 60 },
    { band: "60–69", lo: 60, hi: 70 },
    { band: "70–79", lo: 70, hi: 80 },
    { band: "80–89", lo: 80, hi: 90 },
    { band: "90+", lo: 90, hi: Infinity },
  ];
  return bands.map(({ band, lo, hi }) => {
    const inBand = jobs.filter((r) => r.applied_date && (finalOf(r) ?? -1) >= lo && (finalOf(r) ?? -1) < hi);
    const responded = inBand.filter((r) => RESPONDED.includes(r.status as Status) || !!r.response_date).length;
    return { band, applied: inBand.length, responded, rate: inBand.length ? Math.round((responded / inBand.length) * 100) : null };
  });
}

/** Companies with more active applications than the configured cap. */
export function overloadedCompanies(jobs: Row[], cap: number): { company: string; active: number }[] {
  const m = new Map<string, number>();
  for (const r of jobs) if (ACTIVE_APPLICATION.includes(r.status as Status)) m.set(r.company, (m.get(r.company) ?? 0) + 1);
  return [...m].filter(([, n]) => n > cap).map(([company, active]) => ({ company, active }));
}

export function activeAtCompany(jobs: Row[], company: string): number {
  return jobs.filter((r) => r.company === company && ACTIVE_APPLICATION.includes(r.status as Status)).length;
}

// ---------------------------------------------------------------- filtering
export interface JobFilters {
  q?: string;
  status?: string;
  source?: string;
  company?: string;
  remote?: string;
  min?: string;
  max?: string;
  prep?: string;
  from?: string;
  to?: string;
  sort?: string;
  dir?: string;
  materials?: string;
}

export function filterJobs(jobs: Row[], f: JobFilters): Row[] {
  const q = f.q?.trim().toLowerCase();
  const min = num(f.min);
  const max = num(f.max);
  let out = jobs.filter((r) => {
    if (q && !`${r.title} ${r.company} ${r.location} ${r.matched_skills} ${r.missing_skills} ${r.notes}`.toLowerCase().includes(q)) return false;
    if (f.status) {
      if (f.status === "active" ? ["excluded", "rejected"].includes(r.status) : (r.status || "new") !== f.status) return false;
    }
    if (f.source && r.source !== f.source) return false;
    if (f.company && r.company !== f.company) return false;
    if (f.remote && r.remote !== f.remote) return false;
    if (f.prep && r.prep_needed !== f.prep) return false;
    if (f.materials && (r.materials_status || "none") !== f.materials) return false;
    const s = finalOf(r);
    if (min !== null && (s === null || s < min)) return false;
    if (max !== null && (s === null || s > max)) return false;
    if (f.from && (r.date_found || "") < f.from) return false;
    if (f.to && (r.date_found || "") > f.to) return false;
    return true;
  });
  out = sortJobs(out, f.sort || "score", f.dir === "asc" ? "asc" : "desc");
  return out;
}

export const SORTS: Record<string, (r: Row) => string | number> = {
  score: (r) => finalOf(r) ?? -1,
  date: (r) => r.date_found || "",
  posted: (r) => r.posted_date || "",
  company: (r) => r.company.toLowerCase(),
  title: (r) => r.title.toLowerCase(),
  prerank: (r) => num(r.prerank) ?? -1,
  ats: (r) => num(r.resume_ats_score) ?? -1,
  deadline: (r) => r.deadline || "9999",
  updated: (r) => r.last_updated || "",
};

export function sortJobs(rows: Row[], key: string, dir: "asc" | "desc"): Row[] {
  const get = SORTS[key] ?? SORTS.score;
  const sign = dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = get(a);
    const y = get(b);
    return (x < y ? -1 : x > y ? 1 : 0) * sign;
  });
}

/** Apply queue: ready_to_apply jobs, best first, with deadlines pulled forward. */
export function applyQueue(jobs: Row[], today: string): Row[] {
  return jobs
    .filter((r) => r.status === "ready_to_apply")
    .sort((a, b) => {
      const urgent = (r: Row) => (r.deadline && daysBetween(today, r.deadline) <= 3 ? 1 : 0);
      return urgent(b) - urgent(a) || (finalOf(b) ?? 0) - (finalOf(a) ?? 0);
    });
}

export function postingAgeDays(r: Row, today: string): number | null {
  return r.posted_date ? daysBetween(r.posted_date, today) : null;
}

// ---------------------------------------------------------------- mutations
/**
 * Side effects of a status change, decided in one place:
 * applied -> applied_date + follow_up_date; a response -> response_date.
 */
export function statusChangeValues(row: Row, status: Status, today: string, followUpDays: number): Row {
  const v: Row = { status };
  if (status === "applied") {
    if (!row.applied_date) v.applied_date = today;
    if (!row.follow_up_date) v.follow_up_date = addDays(row.applied_date || today, followUpDays);
  }
  if ((status === "interview" || status === "offer" || status === "rejected") && row.applied_date && !row.response_date) v.response_date = today;
  if (status !== "excluded" && row.excluded_reason) v.excluded_reason = "";
  return v;
}

/** my_score override: final_score follows it, or falls back to ai_score when cleared. */
export function myScoreValues(row: Row, myScore: string): Row {
  const n = num(myScore);
  if (myScore.trim() !== "" && (n === null || n < 0 || n > 100)) throw new Error("my_score must be 0-100");
  const my = n === null ? "" : String(Math.round(n));
  return { my_score: my, final_score: my || row.ai_score || "" };
}

// ---------------------------------------------------------------- CSV
export function toCsv(rows: Row[], headers: string[]): string {
  const esc = (v: string) => {
    let s = v ?? "";
    // Neutralise spreadsheet formula injection when the CSV is opened in Excel/Sheets.
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [headers.join(","), ...rows.map((r) => headers.map((h) => esc(String(r[h] ?? ""))).join(","))].join("\n");
}
