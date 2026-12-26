/**
 * Display formatting for the dashboard. Pure: every
 * function takes the clock and the time zone as arguments, so tests are exact.
 * The time zone comes from `dashboard.timezone` in config.yaml.
 */

const COUNT = new Intl.NumberFormat("en-IN");
const PLURALS = new Intl.PluralRules("en");
// en-IN joins without the Oxford comma: "Acme, Foo and Bar".
const LIST = new Intl.ListFormat("en-IN", { style: "long", type: "conjunction" });

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DASH = "—";
const DAY_MS = 86_400_000;

/** 1284 -> "1,284"; 128400 -> "1,28,400". */
export function formatCount(n: number): string {
  return Number.isFinite(n) ? COUNT.format(n) : DASH;
}

/** "1 job", "0 jobs", "1,284 jobs". `other` defaults to `one` + "s". */
export function plural(n: number, one: string, other?: string): string {
  const word = PLURALS.select(n) === "one" ? one : (other ?? `${one}s`);
  return `${formatCount(n)} ${word}`;
}

/** A whole-number percentage; "—" when the denominator is 0 (or anything isn't a number). */
export function formatPercent(part: number, whole: number): string {
  if (!Number.isFinite(part) || !Number.isFinite(whole) || whole === 0) return DASH;
  return `${Math.round((part / whole) * 100)}%`;
}

/** "Acme, Foo and Bar"; more than `max` names become "Acme, Foo and 2 more". */
export function listFormat(names: readonly string[], max = 3): string {
  const list = names.filter(Boolean);
  if (list.length <= max) return LIST.format(list);
  const shown = list.slice(0, Math.max(1, max - 1));
  return LIST.format([...shown, `${list.length - shown.length} more`]);
}

// ---------------------------------------------------------------- time zones

interface Day {
  y: number;
  m: number;
  d: number;
}
interface Zoned extends Day {
  hh: number;
  mm: number;
  /** Whole days since 1970-01-01 of the calendar day in the zone. */
  dayNumber: number;
}

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;
const formatters = new Map<string, Intl.DateTimeFormat>();

function zoned(date: Date, tz: string): Zoned {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", hourCycle: "h23" });
    formatters.set(tz, f);
  }
  const p: Record<string, number> = {};
  for (const part of f.formatToParts(date)) if (part.type !== "literal") p[part.type] = Number(part.value);
  return { y: p.year, m: p.month, d: p.day, hh: p.hour % 24, mm: p.minute, dayNumber: Math.round(Date.UTC(p.year, p.month - 1, p.day) / DAY_MS) };
}

/** Today's date (YYYY-MM-DD) in the zone. */
export function todayIso(now: Date, tz: string): string {
  const z = zoned(now, tz);
  return `${z.y}-${String(z.m).padStart(2, "0")}-${String(z.d).padStart(2, "0")}`;
}

/** Reads a Sheet value: a plain date ("2026-10-28", a calendar day with no zone) or a timestamp. */
function parse(iso: string, tz: string): { day: Zoned; time: boolean } | null {
  const s = (iso ?? "").trim();
  const m = DATE_ONLY.exec(s);
  if (m) {
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    return { day: { y, m: mo, d, hh: 0, mm: 0, dayNumber: Math.round(Date.UTC(y, mo - 1, d) / DAY_MS) }, time: false };
  }
  const t = new Date(s);
  if (!s || Number.isNaN(t.getTime())) return null;
  return { day: zoned(t, tz), time: true };
}

const dayMonth = (z: Day) => `${z.d} ${MONTHS[z.m - 1]}`;

export type DateStyle = "short" | "long" | "datetime";

/**
 * "28 Oct" (short), "Wed, 28 Oct" (long) or "28 Oct, 14:03" (datetime, 24 h) in
 * the zone. A plain date has no time, so it never shifts with the zone.
 * `withYear` appends the year ("28 Oct 2025").
 */
export function formatDate(iso: string, tz: string, style: DateStyle = "short", withYear = false): string {
  const p = parse(iso, tz);
  if (!p) return DASH;
  const z = p.day;
  let out = dayMonth(z);
  if (withYear) out += ` ${z.y}`;
  if (style === "long") out = `${WEEKDAYS[new Date(Date.UTC(z.y, z.m - 1, z.d)).getUTCDay()]}, ${out}`;
  if (style === "datetime" && p.time) out += `, ${String(z.hh).padStart(2, "0")}:${String(z.mm).padStart(2, "0")}`;
  return out;
}

/**
 * "just now", "12 min ago", "3 h ago", "yesterday", "3 days ago", then "12 Oct"
 * (with the year when it isn't this year). Calendar days are counted in the zone.
 * A plain date counts whole days: "today", "yesterday", ...
 */
export function relativeTime(iso: string, now: Date, tz: string): string {
  const p = parse(iso, tz);
  if (!p) return DASH;
  const today = zoned(now, tz);
  const days = today.dayNumber - p.day.dayNumber;

  if (p.time) {
    const secs = (now.getTime() - new Date(iso).getTime()) / 1000;
    if (secs < 60) return secs > -60 ? "just now" : formatDate(iso, tz, "short", p.day.y !== today.y);
    if (secs < 3600) return `${Math.floor(secs / 60)} min ago`;
    if (secs < 86_400) return `${Math.floor(secs / 3600)} h ago`;
  } else if (days === 0) {
    return "today";
  } else if (days < 0) {
    return formatDate(iso, tz, "short", p.day.y !== today.y);
  }
  if (days === 1) return "yesterday";
  if (days >= 2 && days < 7) return `${days} days ago`;
  return formatDate(iso, tz, "short", p.day.y !== today.y);
}

/** "Closes today", "Closes tomorrow", "Closes in 5 days", "Closed yesterday", "Closed 3 days ago". */
export function daysLeftLabel(days: number | null): string {
  if (days === null || !Number.isFinite(days)) return "No deadline";
  if (days === 0) return "Closes today";
  if (days === 1) return "Closes tomorrow";
  if (days > 1) return `Closes in ${plural(days, "day")}`;
  if (days === -1) return "Closed yesterday";
  return `Closed ${plural(-days, "day")} ago`;
}
