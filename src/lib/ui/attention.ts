/**
 * The Today inbox: what needs doing now,
 * in priority order. Pure: rows, thresholds and the clock all come from the
 * caller, so tests are exact.
 */
import { followUpsDue, finalOf, overloadedCompanies } from "../dashboard/logic";
import { daysUntil } from "../govt/logic";
import type { Row } from "../schema";
import { plural } from "./format";
import type { Tone } from "./status";

export type AttentionKind = "needs_me" | "govt_deadline" | "materials_ready" | "follow_up" | "materials_stuck" | "overloaded" | "run_errors";

/** One run of text in the summary; the `entity` run is the bold link to `href`. */
export interface SummaryPart {
  text: string;
  entity?: boolean;
}

export type AttentionMeta =
  | { type: "text"; text: string }
  /** "Queued 3 h ago": a label before a relative time. */
  | { type: "since"; label: string; when: string }
  | { type: "deadline"; days: number; date: string };

export type AttentionAction =
  | { type: "link"; label: string; href: string; external?: boolean }
  /** Submits `markFollowedUp` for this job. */
  | { type: "follow_up"; label: string; id: string };

export interface AttentionItem {
  kind: AttentionKind;
  key: string;
  tone: Tone;
  summary: SummaryPart[];
  href: string;
  meta?: AttentionMeta;
  action: AttentionAction;
}

export interface AttentionOptions {
  /** YYYY-MM-DD, the same "today" the Sheet's dates are written in. */
  today: string;
  now: Date;
  followUpDays: number;
  maxFollowUps: number;
  maxActivePerCompany: number;
}

export const ATTENTION_LIMIT = 8;
/** A materials run that hasn't finished after this long has probably died. */
export const STUCK_AFTER_MS = 2 * 60 * 60 * 1000;
const DEADLINE_DAYS = 3;

/** Statuses a government notice can be in while you still haven't applied. */
const GOVT_OPEN = ["", "new", "shortlisted", "ready_to_apply", "applying", "needs_me"];
/** Once applied (or out of the running), materials no longer need you. */
const MATERIALS_MOOT = ["excluded", "rejected", "applied", "interview", "offer"];

const SAFE = /^https?:\/\//i;

/** The errors of a `runs` row, one per entry (the pipeline joins them with " | "). */
export function splitErrors(errors: string | undefined): string[] {
  return (errors ?? "").split(" | ").map((e) => e.trim()).filter(Boolean);
}

/** The newest run. Rows are appended, but a slow run can finish after a later one, so sort by start time. */
export function latestRun(runs: readonly Row[]): Row | undefined {
  return runs.reduce<Row | undefined>((best, r) => (!best || (r.started ?? "") >= (best.started ?? "") ? r : best), undefined);
}

/** "CDAC Project Engineer (+2 more)": the organization and its first post. */
export function govtName(r: Row): string {
  const posts = (r.post_names ?? "").split(";").map((p) => p.trim()).filter(Boolean);
  const post = posts[0] ?? r.title ?? "";
  const more = posts.length > 1 ? ` (+${posts.length - 1} more)` : "";
  const org = (r.organization ?? "").trim();
  return org ? `${org} · ${post}${more}` : `${post}${more}`;
}

const jobName = (r: Row) => `${r.company} · ${r.title}`;
const byScore = (a: Row, b: Row) => (finalOf(b) ?? -1) - (finalOf(a) ?? -1);

/** The outside page to act on, or the dashboard page when the row has no usable address. */
function outside(label: string, urls: (string | undefined)[], fallback: { label: string; href: string }): AttentionAction {
  const url = urls.map((u) => (u ?? "").trim()).find((u) => SAFE.test(u));
  return url ? { type: "link", label, href: url, external: true } : { type: "link", ...fallback };
}

export function attentionItems(jobs: readonly Row[], govt: readonly Row[], runs: readonly Row[], o: AttentionOptions): AttentionItem[] {
  const out: AttentionItem[] = [];
  const list = [...jobs];

  // 1. The apply agent is stuck.
  for (const r of list.filter((j) => j.status === "needs_me").sort(byScore)) {
    const href = `/jobs/${r.id}`;
    out.push({
      kind: "needs_me",
      key: `needs_me:${r.id}`,
      tone: "attention",
      summary: [{ text: r.company, entity: true }, { text: ` needs you: ${r.needs_me_reason || "check the notes"}` }],
      href,
      meta: { type: "text", text: r.title },
      action: outside("Open apply page", [r.apply_url, r.url], { label: "Open job", href }),
    });
  }
  for (const r of govt.filter((g) => g.status === "needs_me")) {
    const href = `/govt/${r.id}`;
    const days = daysUntil(r.application_end, o.today);
    out.push({
      kind: "needs_me",
      key: `needs_me:${r.id}`,
      tone: "attention",
      summary: [{ text: govtName(r), entity: true }, { text: ` needs you: ${r.needs_me_reason || "check the notes"}` }],
      href,
      meta: days === null ? undefined : { type: "deadline", days, date: r.application_end },
      action: outside("Open apply page", [r.apply_url, r.official_url], { label: "Open notice", href }),
    });
  }

  // 2. Eligible government notices about to close. A needs_me one is already above, with its deadline.
  const closing = govt
    .filter((r) => r.eligibility === "yes" && r.status !== "needs_me" && GOVT_OPEN.includes(r.status ?? "") && !r.applied_date)
    .map((r) => ({ r, days: daysUntil(r.application_end, o.today) }))
    .filter((x): x is { r: Row; days: number } => x.days !== null && x.days >= 0 && x.days <= DEADLINE_DAYS)
    .sort((a, b) => a.days - b.days);
  for (const { r, days } of closing) {
    const href = `/govt/${r.id}`;
    out.push({
      kind: "govt_deadline",
      key: `govt_deadline:${r.id}`,
      tone: "danger",
      summary: [{ text: govtName(r), entity: true }, { text: " · you're eligible" }],
      href,
      meta: { type: "deadline", days, date: r.application_end },
      action: { type: "link", label: "Open notice", href },
    });
  }

  // 3. Materials waiting for review.
  const live = list.filter((r) => !MATERIALS_MOOT.includes(r.status) && r.liveness !== "closed");
  for (const r of live.filter((j) => j.materials_status === "ready").sort(byScore)) {
    const href = `/jobs/${r.id}?tab=materials`;
    out.push({
      kind: "materials_ready",
      key: `materials_ready:${r.id}`,
      tone: "attention",
      summary: [{ text: "Materials ready for " }, { text: jobName(r), entity: true }],
      href,
      action: { type: "link", label: "Review", href },
    });
  }

  // 4. Follow-ups that are due.
  for (const r of followUpsDue(list, o.today, o.followUpDays, o.maxFollowUps)) {
    // Days from the applied date to today.
    const ago = r.applied_date ? daysUntil(o.today, r.applied_date) : null;
    out.push({
      kind: "follow_up",
      key: `follow_up:${r.id}`,
      tone: "info",
      summary: [{ text: "Follow up with " }, { text: r.company, entity: true }],
      href: `/jobs/${r.id}`,
      meta: { type: "text", text: ago === null || ago < 0 ? r.title : `${r.title} · applied ${ago === 0 ? "today" : `${plural(ago, "day")} ago`}` },
      action: { type: "follow_up", label: "Mark followed up", id: r.id },
    });
  }

  // 5. Materials that failed, or have been queued or generating for too long.
  for (const r of live.sort(byScore)) {
    const failed = r.materials_status === "failed";
    const waiting = r.materials_status === "queued" || r.materials_status === "generating";
    // An unreadable timestamp gives NaN, which is never "too long": don't cry wolf.
    const stuck = waiting && o.now.getTime() - Date.parse(r.last_updated ?? "") > STUCK_AFTER_MS;
    if (!failed && !stuck) continue;
    const href = `/jobs/${r.id}?tab=materials`;
    out.push({
      kind: "materials_stuck",
      key: `materials_stuck:${r.id}`,
      tone: failed ? "danger" : "warning",
      summary: failed
        ? [{ text: "Materials failed for " }, { text: jobName(r), entity: true }]
        : [{ text: "Materials look stuck for " }, { text: jobName(r), entity: true }],
      href,
      meta: stuck ? { type: "since", label: r.materials_status === "queued" ? "Queued" : "Started", when: r.last_updated } : undefined,
      action: { type: "link", label: "Try again", href },
    });
  }

  // 6. Too many live applications at one company.
  for (const c of overloadedCompanies(list, o.maxActivePerCompany).sort((a, b) => b.active - a.active)) {
    if (!c.company) continue;
    const href = `/jobs?company=${encodeURIComponent(c.company)}`;
    out.push({
      kind: "overloaded",
      key: `overloaded:${c.company}`,
      tone: "warning",
      summary: [{ text: `${plural(c.active, "active application")} at ` }, { text: c.company, entity: true }, { text: ` (limit ${o.maxActivePerCompany})` }],
      href,
      meta: { type: "text", text: "Recruiters see every application. Consider focusing on the best role." },
      action: { type: "link", label: "See jobs", href },
    });
  }

  // 7. The last run failed or had errors.
  const run = latestRun(runs);
  const errors = splitErrors(run?.errors);
  if (run && errors.length) {
    const stopped = errors.some((e) => e.startsWith("run stopped:"));
    out.push({
      kind: "run_errors",
      key: `run_errors:${run.run_id}`,
      tone: "danger",
      summary: [{ text: "The " }, { text: "last run", entity: true }, { text: stopped ? " stopped early" : ` had ${plural(errors.length, "error")}` }],
      href: "#runs",
      meta: { type: "since", label: "Started", when: run.started },
      action: { type: "link", label: "See errors", href: "#runs" },
    });
  }

  return out;
}
