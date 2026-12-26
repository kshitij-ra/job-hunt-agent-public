/**
 * Data shaping for the Today tiles and charts. Pure: the
 * components only draw what these return.
 */
import { addDays } from "../dashboard/logic";

export interface FunnelStage {
  label: string;
  value: number;
  /** Percent of the previous stage; null for the first stage or after an empty one. */
  conversion: number | null;
}

export function funnelWithConversion(funnel: readonly { label: string; count: number }[]): FunnelStage[] {
  return funnel.map((s, i) => {
    const prev = i ? funnel[i - 1].count : 0;
    return { label: s.label, value: s.count, conversion: prev > 0 ? Math.round((s.count / prev) * 100) : null };
  });
}

/** One entry per day, oldest first, ending today; days with nothing are 0. */
export function perDay(rows: readonly { date_found?: string }[], today: string, days = 30): { date: string; value: number }[] {
  const counts = new Map<string, number>();
  for (const r of rows) {
    const d = (r.date_found ?? "").slice(0, 10);
    if (d) counts.set(d, (counts.get(d) ?? 0) + 1);
  }
  return Array.from({ length: days }, (_, i) => {
    const date = addDays(today, i - days + 1);
    return { date, value: counts.get(date) ?? 0 };
  });
}

export interface Bin {
  from: number;
  /** Inclusive: the last bin ends at `max` itself. */
  to: number;
  mid: number;
  label: string;
  count: number;
}

/** Equal bins over 0..max. Missing values are skipped, out-of-range ones go to the end bins. */
export function histogram(values: readonly (number | null | undefined)[], size = 10, max = 100): Bin[] {
  const n = Math.ceil(max / size);
  const bins: Bin[] = Array.from({ length: n }, (_, i) => {
    const from = i * size;
    const to = i === n - 1 ? max : from + size - 1;
    return { from, to, mid: from + size / 2, label: `${from}–${to}`, count: 0 };
  });
  for (const v of values) {
    if (v === null || v === undefined || !Number.isFinite(v)) continue;
    bins[Math.min(n - 1, Math.max(0, Math.floor(v / size)))].count++;
  }
  return bins;
}

/** Fewer applications than this and a response rate says nothing. */
export const LOW_N = 3;

export function calibrationBars(cal: readonly { band: string; applied: number; responded: number; rate: number | null }[]) {
  return cal.map((b) => ({ label: b.band, value: b.rate ?? 0, rate: b.rate, applied: b.applied, responded: b.responded, lowN: b.applied < LOW_N }));
}

/** Counts under their display names (two enum values can share one), largest first. */
export function sourceBars(bySource: readonly { label: string; count: number }[], name: (value: string) => string): { label: string; value: number }[] {
  const m = new Map<string, number>();
  for (const s of bySource) m.set(name(s.label), (m.get(name(s.label)) ?? 0) + s.count);
  return [...m].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
}

/** At most `max` bars: the smallest become one "Other" bar, so a long tail doesn't make a long chart. */
export function foldTail(bars: readonly { label: string; value: number }[], max = 8): { label: string; value: number }[] {
  if (bars.length <= max) return [...bars];
  const tail = bars.slice(max - 1);
  return [...bars.slice(0, max - 1), { label: `Other (${tail.length})`, value: tail.reduce((sum, b) => sum + b.value, 0) }];
}

/** Rows dated in the last 7 days (today included), against the 7 days before. */
export function weekDelta(rows: readonly Record<string, string>[], today: string, column = "date_found") {
  const start = addDays(today, -6);
  const before = addDays(today, -13);
  let current = 0;
  let previous = 0;
  for (const r of rows) {
    const d = (r[column] ?? "").slice(0, 10);
    if (!d || d > today) continue;
    if (d >= start) current++;
    else if (d >= before) previous++;
  }
  return { current, previous, change: current - previous };
}

/** `runs.by_source` ("greenhouse=120 lever=40") as pairs; anything else is skipped. */
export function parseBySource(text: string | undefined): { source: string; count: number }[] {
  return (text ?? "").split(/\s+/).flatMap((part) => {
    const m = /^([^=]+)=(\d+)$/.exec(part);
    return m ? [{ source: m[1], count: Number(m[2]) }] : [];
  });
}
