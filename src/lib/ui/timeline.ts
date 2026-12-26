/**
 * Groups the `history` tab into timeline entries:
 * consecutive changes by the same actor within a minute become one entry.
 * Pure.
 */
import { humanize } from "./status";

export interface HistoryRow {
  ts: string;
  actor: string;
  field: string;
  old: string;
  new: string;
}

export interface TimelineChange {
  field: string;
  old: string;
  new: string;
}

export interface TimelineEntry {
  /** The newest timestamp in the group. */
  ts: string;
  actor: string;
  changes: TimelineChange[];
}

export const GROUP_WINDOW_MS = 60_000;

/** Newest first. Rows with an unreadable timestamp sort last and never group. */
export function groupHistory(rows: readonly HistoryRow[], windowMs = GROUP_WINDOW_MS): TimelineEntry[] {
  const time = (r: HistoryRow) => {
    const t = Date.parse(r.ts);
    return Number.isNaN(t) ? -Infinity : t;
  };
  const sorted = [...rows].sort((a, b) => time(b) - time(a));
  const out: TimelineEntry[] = [];
  let last = Infinity;
  for (const r of sorted) {
    const t = time(r);
    const head = out[out.length - 1];
    if (head && head.actor === r.actor && Number.isFinite(t) && last - t <= windowMs) {
      head.changes.push({ field: r.field, old: r.old, new: r.new });
    } else {
      out.push({ ts: r.ts, actor: r.actor, changes: [{ field: r.field, old: r.old, new: r.new }] });
    }
    last = t;
  }
  return out;
}

/** The field names that reach the screen ("my_score" reads "Your score"); anything else is humanized. */
const FIELD_LABELS: Record<string, string> = {
  status: "Status",
  my_score: "Your score",
  ai_score: "AI score",
  final_score: "Score",
  notes: "Notes",
  excluded_reason: "Reason for excluding",
  needs_me_reason: "What the apply agent needs",
  materials_status: "Materials",
  follow_up_date: "Follow-up date",
  follow_up_count: "Follow-ups sent",
  applied_date: "Applied on",
  response_date: "Heard back on",
  liveness: "Posting",
};

export function fieldLabel(field: string): string {
  return Object.hasOwn(FIELD_LABELS, field) ? FIELD_LABELS[field] : humanize(field);
}
