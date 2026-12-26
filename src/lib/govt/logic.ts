/** Pure functions behind the dashboard's government-jobs pages (unit-tested). */
import type { GovtStatus, Row } from "../schema";

export interface GovtFilters {
  q?: string;
  status?: string;
  eligibility?: string;
  level?: string;
  category?: string;
  /** Only notices whose last date is within this many days. */
  due?: string;
  sort?: string;
}

const DONE = ["excluded", "missed", "rejected", "selected"];

export function daysUntil(date: string, today: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  return Math.round((new Date(`${date}T00:00:00Z`).getTime() - new Date(`${today}T00:00:00Z`).getTime()) / 86_400_000);
}

export function filterGovt(rows: Row[], f: GovtFilters, today: string): Row[] {
  const q = f.q?.trim().toLowerCase();
  const due = f.due ? Number(f.due) : null;
  const out = rows.filter((r) => {
    if (q && !`${r.title} ${r.organization} ${r.post_names} ${r.notes}`.toLowerCase().includes(q)) return false;
    if (f.status === "active" ? DONE.includes(r.status) : f.status && r.status !== f.status) return false;
    if (f.eligibility && r.eligibility !== f.eligibility) return false;
    if (f.level && r.level !== f.level) return false;
    if (f.category && r.role_category !== f.category) return false;
    if (due !== null) {
      const d = daysUntil(r.application_end, today);
      if (d === null || d < 0 || d > due) return false;
    }
    return true;
  });
  return sortGovt(out, f.sort || "deadline", today);
}

/** deadline: soonest open deadline first (unknown last); relevance: best first; found: newest first. */
export function sortGovt(rows: Row[], key: string, today: string): Row[] {
  const dl = (r: Row) => {
    const d = daysUntil(r.application_end, today);
    return d === null ? 99_999 : d < 0 ? 100_000 + -d : d;
  };
  const by: Record<string, (a: Row, b: Row) => number> = {
    deadline: (a, b) => dl(a) - dl(b) || Number(b.relevance || 0) - Number(a.relevance || 0),
    relevance: (a, b) => Number(b.relevance || 0) - Number(a.relevance || 0) || dl(a) - dl(b),
    found: (a, b) => (b.date_found || "").localeCompare(a.date_found || ""),
  };
  return [...rows].sort(by[key] ?? by.deadline);
}

/** Open notices you could still act on, closing within `days`. */
export function deadlinesSoon(rows: Row[], today: string, days = 7): Row[] {
  return sortGovt(
    rows.filter((r) => ["new", "shortlisted", "ready_to_apply", "applying", "needs_me"].includes(r.status) && r.eligibility !== "no").filter((r) => {
      const d = daysUntil(r.application_end, today);
      return d !== null && d >= 0 && d <= days;
    }),
    "deadline",
    today,
  );
}

/** Side effects of a govt status change: applied -> applied_date; leaving needs_me clears its reason. */
export function govtStatusValues(row: Row, status: GovtStatus, today: string, extra: { reason?: string; applicationNo?: string }): Row {
  const v: Row = { status };
  if (status === "applied" && !row.applied_date) v.applied_date = today;
  if (extra.applicationNo) v.application_no = extra.applicationNo;
  if (status === "excluded") v.excluded_reason = extra.reason || row.excluded_reason || "excluded from dashboard";
  else if (row.excluded_reason && !["missed"].includes(status)) v.excluded_reason = "";
  if (status === "needs_me") v.needs_me_reason = extra.reason || row.needs_me_reason || "see notes";
  else if (row.needs_me_reason && status !== "applying") v.needs_me_reason = "";
  return v;
}

export function govtStats(rows: Row[], today: string) {
  const count = (p: (r: Row) => boolean) => rows.filter(p).length;
  return {
    total: rows.length,
    newToday: count((r) => r.date_found === today),
    eligible: count((r) => r.eligibility === "yes" && !DONE.includes(r.status)),
    maybe: count((r) => r.eligibility === "maybe" && !DONE.includes(r.status)),
    shortlisted: count((r) => r.status === "shortlisted"),
    ready: count((r) => r.status === "ready_to_apply"),
    applied: count((r) => ["applied", "exam_scheduled", "selected"].includes(r.status) || !!r.applied_date),
    dueThisWeek: deadlinesSoon(rows, today, 7).length,
    unreadable: count((r) => ["unreachable", "no_link", "scanned"].includes(r.doc_status) && !DONE.includes(r.status)),
  };
}
