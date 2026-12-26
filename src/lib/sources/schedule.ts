/**
 * When a keyword source may run: its weekdays, and its monthly request cap.
 * Pure, so the quota maths is unit-tested (one wrong count burns indianapi's
 * month). Days and months are IST: the daily cron runs at 07:40 IST, which is
 * still the previous day in UTC.
 */
import type { SourceConfig, Weekday } from "../config";
import type { Row } from "../schema";

const IST_OFFSET_MS = 330 * 60_000; // UTC+5:30, no daylight saving
const DAY_NAMES: Weekday[] = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

/** The date in IST as YYYY-MM-DD and its weekday. */
export function istDay(date: Date): { ymd: string; month: string; weekday: Weekday } {
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  const ymd = ist.toISOString().slice(0, 10);
  return { ymd, month: ymd.slice(0, 7), weekday: DAY_NAMES[ist.getUTCDay()] };
}

export function isScheduledToday(cfg: Pick<SourceConfig, "days">, date: Date): boolean {
  return cfg.days === "daily" || cfg.days.includes(istDay(date).weekday);
}

/** Parses a runs.source_calls cell. Anything malformed counts as no calls, never an error. */
export function parseSourceCalls(cell: string | undefined): Record<string, number> {
  if (!cell?.trim()) return {};
  try {
    const v = JSON.parse(cell);
    if (!v || typeof v !== "object" || Array.isArray(v)) return {};
    return Object.fromEntries(Object.entries(v).filter(([, n]) => typeof n === "number" && Number.isFinite(n) && n > 0)) as Record<string, number>;
  } catch {
    return {};
  }
}

/** Requests `source` sent in runs started in the same IST month as `date`. */
export function callsThisMonth(runs: Row[], source: string, date: Date): number {
  const month = istDay(date).month;
  let total = 0;
  for (const r of runs) {
    const started = new Date(r.started ?? "");
    if (Number.isNaN(started.getTime()) || istDay(started).month !== month) continue;
    total += parseSourceCalls(r.source_calls)[source] ?? 0;
  }
  return total;
}

export interface RunDecision {
  run: boolean;
  reason: string;
  /** Requests left this month, when the source has a cap. */
  maxCalls?: number;
  /** Worth a line in runs.errors (a skip the owner should know about), not just the console. */
  note?: boolean;
}

/**
 * Whether a source runs this time. `runs` is null when this month's calls
 * can't be counted (dry run, or the runs tab lacks source_calls): capped
 * sources are then skipped rather than risk the quota. `--only <name>`
 * overrides `enabled` and `days`, never the cap.
 */
export function shouldRun(a: { name: string; cfg: SourceConfig | undefined; date: Date; runs: Row[] | null; only?: string }): RunDecision {
  const forced = a.only === a.name;
  if (a.only && !forced) return { run: false, reason: "not selected (--only)" };
  if (!a.cfg) return { run: false, reason: "not in config.yaml sources", note: forced };
  if (!a.cfg.enabled && !forced) return { run: false, reason: "disabled" };
  if (!forced && !isScheduledToday(a.cfg, a.date)) return { run: false, reason: `not scheduled today (days: ${(a.cfg.days as string[]).join(", ")})` };
  const cap = a.cfg.monthly_cap;
  if (cap === undefined) return { run: true, reason: forced ? "selected (--only)" : "scheduled" };
  if (!a.runs) return { run: false, reason: "skipped (monthly_cap set, but this month's calls can't be counted: dry run, or runs.source_calls missing; run npm run sheet:setup)", note: true };
  const used = callsThisMonth(a.runs, a.name, a.date);
  if (used >= cap) return { run: false, reason: `skipped (monthly cap reached: ${used}/${cap} this month)`, note: true };
  return { run: true, reason: `${used}/${cap} used this month`, maxCalls: cap - used };
}
