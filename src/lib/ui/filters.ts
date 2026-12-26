/**
 * URL state for list pages: sort links,
 * filter chips, status-view counts and the "Showing 1-100 of 1,284" line.
 * Pure. The URL is the state, so everything here is string in, string out.
 */
import { formatCount } from "./format";

export type Params = Record<string, string | undefined>;
export type SortDir = "asc" | "desc";

/** Params that describe a moment, not a view: dropped from every link built here (a toast, a form error, "show more"). */
export const TRANSIENT_PARAMS: readonly string[] = ["msg", "tone", "field", "limit"];

/** `a=1&b=2` from the params that have a value, minus `drop`. Order is kept. */
export function toQuery(params: Params, drop: readonly string[] = TRANSIENT_PARAMS): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v && !drop.includes(k)) q.set(k, v);
  return q.toString();
}

/** `basePath` plus the params with `changes` applied (an empty or undefined change removes the param). */
export function withParams(basePath: string, params: Params, changes: Params = {}, drop: readonly string[] = TRANSIENT_PARAMS): string {
  const merged: Params = { ...params };
  for (const [k, v] of Object.entries(changes)) merged[k] = v;
  const q = toQuery(merged, drop);
  return q ? `${basePath}?${q}` : basePath;
}

/**
 * The direction a column is sorted in, or null when the list isn't sorted by it.
 * `defaultSort` is the column used when the URL has no `sort`.
 */
export function sortState(params: Params, key: string, defaultSort?: string): SortDir | null {
  const active = params.sort ? params.sort === key : key === defaultSort;
  if (!active) return null;
  return params.dir === "asc" ? "asc" : "desc";
}

/**
 * Where a column's sort link goes. A column that is sorted descending flips to
 * ascending; any other column starts in `firstDir` (descending: biggest first).
 * Moving to a new sort drops `limit`, so the list starts at its first page.
 */
export function sortHref(basePath: string, params: Params, key: string, opts: { defaultSort?: string; firstDir?: SortDir } = {}): string {
  return withParams(basePath, params, { sort: key, dir: nextDir(params, key, opts) });
}

/** The direction the column's link sorts in: ascending for a column now sorted descending, else `firstDir`. */
export function nextDir(params: Params, key: string, opts: { defaultSort?: string; firstDir?: SortDir } = {}): SortDir {
  return sortState(params, key, opts.defaultSort) === "desc" ? "asc" : (opts.firstDir ?? "desc");
}

export interface ChipSpec {
  /** Shown before the value: "Status". */
  label: string;
  /** How the value reads: a label for an enum ("shortlisted" becomes "Shortlisted"). Defaults to the raw value. */
  value?: (value: string) => string;
  /** The whole chip, for filters that read better as a phrase: "Score ≥ 70". Wins over `label` and `value`. */
  chip?: (value: string) => string;
}

export interface FilterChip {
  key: string;
  label: string;
  /** A link to this same list without this one filter (the other params stay). */
  removeHref: string;
  /** For the remove button: "Remove filter: Status Shortlisted". */
  removeLabel: string;
}

/** One chip per active filter, in the order of `specs`. Keys with no spec (sort, dir) never show as chips. */
export function activeFilterChips(filters: Params, specs: Record<string, ChipSpec>, basePath = ""): FilterChip[] {
  const chips: FilterChip[] = [];
  for (const [key, spec] of Object.entries(specs)) {
    const v = (filters[key] ?? "").trim();
    if (!v) continue;
    const label = spec.chip ? spec.chip(v) : `${spec.label}: ${spec.value ? spec.value(v) : v}`;
    chips.push({ key, label, removeHref: withParams(basePath, filters, { [key]: undefined }), removeLabel: `Remove filter: ${label.replace(": ", " ")}` });
  }
  return chips;
}

/** The list at a bigger page size ("Show 100 more"). Keeps every other param. */
export function limitHref(basePath: string, params: Params, limit: number): string {
  return withParams(basePath, params, { limit: String(limit) }, TRANSIENT_PARAMS.filter((k) => k !== "limit"));
}

/** A link to the list with every filter in `filterKeys` cleared; sort and direction stay. */
export function clearFiltersHref(basePath: string, params: Params, filterKeys: readonly string[]): string {
  return withParams(basePath, params, Object.fromEntries(filterKeys.map((k) => [k, undefined])));
}

/** How many of `keys` have a value: the number on the "More filters" button. */
export function countActive(params: Params, keys: readonly string[]): number {
  return keys.filter((k) => (params[k] ?? "").trim() !== "").length;
}

export type StatusCounts = Record<string, number> & { all: number; active: number };

/**
 * Counts for the status views ("Active 212 · Shortlisted 18 ..."). An empty
 * status counts as `new`. `active` is everything except the closed statuses.
 */
export function statusCounts(rows: readonly { status?: string }[], closed: readonly string[] = ["excluded", "rejected"]): StatusCounts {
  const counts: StatusCounts = { all: rows.length, active: 0 };
  for (const r of rows) {
    const s = (r.status || "new").trim() || "new";
    counts[s] = (counts[s] ?? 0) + 1;
    if (!closed.includes(s)) counts.active += 1;
  }
  return counts;
}

/** "Showing 1–100 of 1,284"; "Nothing to show" for an empty list. */
export function showingLabel(shown: number, total: number): string {
  if (total <= 0 || shown <= 0) return "Nothing to show";
  return `Showing 1–${formatCount(Math.min(shown, total))} of ${formatCount(total)}`;
}

/** The page size a URL asks for: at least one page, and never NaN from a hand-edited `limit`. */
export function parseLimit(raw: string | undefined, page: number): number {
  const n = Math.floor(Number(raw));
  return Number.isFinite(n) && n > page ? n : page;
}

/**
 * The status view a list URL means. No `status` is "active": closed jobs stay
 * out of the way until asked for. `all` exists only in the dashboard's URLs.
 */
export function statusView(status: string | undefined): string {
  return (status ?? "").trim() || "active";
}

/** The `status` value `filterJobs` (and the CSV export) needs for a view: none for "all". */
export function statusFilter(view: string): string | undefined {
  return view === "all" ? undefined : view;
}

/** The statuses "Exclude their companies" leaves alone (`bulkAction` in actions.ts). */
const KEPT_BY_COMPANY_EXCLUDE: readonly string[] = ["applied", "interview", "offer", "rejected", "excluded"];

/** How many jobs of each company "Exclude their companies" would mark excluded. */
export function excludableByCompany(rows: readonly Record<string, string>[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const r of rows) counts.set(r.company, (counts.get(r.company) ?? 0) + (KEPT_BY_COMPANY_EXCLUDE.includes(r.status) ? 0 : 1));
  return counts;
}
