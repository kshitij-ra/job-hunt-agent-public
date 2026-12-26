/** URL state of the government jobs list: params, status views, chips and links. Pure. */
import { filterGovt, type GovtFilters } from "../govt/logic";
import type { Row } from "../schema";
import { withParams, type ChipSpec, type Params } from "./filters";
import { plural } from "./format";
import { categoryLabel, levelLabel } from "./labels";
import { statusMeta } from "./status";

export const GOVT_PAGE_SIZE = 100;
export const GOVT_SORTS = { deadline: "Closing soonest", relevance: "Most relevant", found: "Newest first" } as const;

/** Filters inside "More filters"; its button counts them. */
export const GOVT_MORE_KEYS = ["eligibility", "level", "category", "due"] as const;
/** Everything "Clear all" removes. The status view and the sort stay. */
export const GOVT_FILTER_KEYS = ["q", ...GOVT_MORE_KEYS] as const;
const KEYS = [...GOVT_FILTER_KEYS, "status", "sort", "limit"] as const;

export type RawParams = Record<string, string | string[] | undefined>;

/**
 * The list's own params, cleaned: unknown keys go, a repeated key keeps its first value, and the default
 * view (active) leaves the URL. An empty `status` in an old link meant "any", which is now `all`.
 */
export function govtParams(sp: RawParams): Params {
  const out: Params = {};
  for (const k of KEYS) {
    const v = [sp[k]].flat()[0]?.trim();
    if (v) out[k] = v;
    else if (k === "status" && v === "") out[k] = "all";
  }
  if (out.status === "active") delete out.status;
  return out;
}

/** What `filterGovt` expects: "active" by default, "" for every status. */
export function toGovtFilters(p: Params): GovtFilters {
  const { limit: _, ...rest } = p;
  return { ...rest, status: !p.status ? "active" : p.status === "all" ? "" : p.status };
}

/** A row starts without a status; it counts as new everywhere in the dashboard. */
export const withStatus = (rows: readonly Row[]): Row[] => rows.map((r) => (r.status ? r : { ...r, status: "new" }));

export interface GovtView {
  label: string;
  href: string;
  count: number;
  active: boolean;
}

const MAIN_VIEWS = ["active", "new", "shortlisted", "ready_to_apply", "applied"];
const REST_VIEWS = ["applying", "needs_me", "exam_scheduled", "selected", "rejected", "missed"];

/** The status views. Each count is what the view shows with the other filters as they are; the rarer statuses appear once they hold something. */
export function govtViews(rows: readonly Row[], p: Params, today: string): GovtView[] {
  const current = p.status || "active";
  const view = (status: string): GovtView => ({
    label: status === "active" ? "Active" : status === "all" ? "All" : statusMeta("govt", status).label,
    href: withParams("/govt", p, { status: status === "active" ? undefined : status }),
    count: filterGovt([...rows], toGovtFilters({ ...p, status }), today).length,
    active: status === current,
  });
  return [...MAIN_VIEWS.map(view), ...REST_VIEWS.map(view).filter((v) => v.count > 0 || v.active), view("excluded"), view("all")];
}

export const GOVT_CHIPS: Record<string, ChipSpec> = {
  q: { label: "Search", chip: (v) => `“${v}”` },
  eligibility: { label: "Eligibility", chip: (v) => statusMeta("eligibility", v).label },
  level: { label: "Employer", value: levelLabel },
  category: { label: "Work", value: categoryLabel },
  due: { label: "Closing", chip: (v) => (Number(v) >= 0 ? `Closing within ${plural(Number(v), "day")}` : "Closing soon") },
};

/** How many of each organization's notices "Exclude their organizations" would mark (the same rule as `govtBulk`). */
export function excludableByOrg(rows: readonly Row[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const r of rows) if (r.organization && ["", "new", "shortlisted"].includes(r.status)) out.set(r.organization, (out.get(r.organization) ?? 0) + 1);
  return out;
}

/** A notice's page, with the list it was opened from. */
export const noticeHref = (id: string, listUrl: string): string => `/govt/${encodeURIComponent(id)}?back=${encodeURIComponent(listUrl)}`;

/** The list to go back to. Only the government list is accepted, so a crafted link can't point elsewhere. */
export function govtBack(raw: string | string[] | undefined): string {
  const v = [raw].flat()[0] ?? "";
  return /^\/govt(\?|$)/.test(v) ? v : "/govt";
}
