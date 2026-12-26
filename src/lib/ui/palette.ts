/**
 * The command palette's data: the compact index GET /api/palette returns, the
 * search over it, and the "Recent" list. Pure.
 *
 * The search is our own (not cmdk's) because it must find "acme iam" in any
 * order, and only the best few matches may render: the index has up to 2,000
 * entries.
 */
import { finalOf } from "../dashboard/logic";
import type { Row } from "../schema";

export interface PaletteJob {
  id: string;
  title: string;
  company: string;
  status: string;
  score: number | null;
}
export interface PaletteGovt {
  id: string;
  org: string;
  post: string;
  status: string;
}
export interface PaletteIndex {
  jobs: PaletteJob[];
  govt: PaletteGovt[];
}

export const MAX_ENTRIES = 2000;
const MAX_GOVT = 500;

/** Rows you're done with go last, so a cap drops them first. */
const CLOSED = new Set(["excluded", "rejected", "missed"]);
const clip = (s: string | undefined, n: number) => (s ?? "").trim().slice(0, n);

export function buildPaletteIndex(jobs: Row[], govt: Row[]): PaletteIndex {
  const govtOut = govt
    .filter((r) => r.id)
    .sort((a, b) => Number(CLOSED.has(a.status)) - Number(CLOSED.has(b.status)))
    .slice(0, MAX_GOVT)
    .map((r) => ({ id: r.id, org: clip(r.organization, 120), post: clip(r.post_names || r.title, 200), status: r.status || "new" }));
  const jobsOut = jobs
    .filter((r) => r.id)
    .map((r) => ({ id: r.id, title: clip(r.title, 160), company: clip(r.company, 120), status: r.status || "new", score: finalOf(r) }))
    .sort((a, b) => Number(CLOSED.has(a.status)) - Number(CLOSED.has(b.status)) || (b.score ?? -1) - (a.score ?? -1))
    .slice(0, MAX_ENTRIES - govtOut.length);
  return { jobs: jobsOut, govt: govtOut };
}

/** 0 = no match. Every word of the query must appear; words that start a word count for more. */
export function matchScore(text: string, query: string): number {
  const hay = ` ${text.toLowerCase()}`;
  let score = 0;
  for (const word of query.toLowerCase().split(/\s+/).filter(Boolean)) {
    if (!hay.includes(word)) return 0;
    score += hay.includes(` ${word}`) ? 2 : 1;
  }
  return score;
}

/** The best `limit` matches, keeping the given order among equals. An empty query matches nothing. */
export function search<T>(items: readonly T[], query: string, text: (item: T) => string, limit: number): T[] {
  return items
    .map((item) => ({ item, score: matchScore(text(item), query) }))
    .filter((m) => m.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((m) => m.item);
}

export interface RecentEntry {
  href: string;
  title: string;
  sub: string;
}
export const MAX_RECENT = 5;

/** Reads what localStorage holds; anything unexpected (old shape, hand edits) is dropped. Only in-app links survive. */
export function parseRecent(raw: string | null | undefined): RecentEntry[] {
  try {
    const list: unknown = JSON.parse(raw || "[]");
    if (!Array.isArray(list)) return [];
    return list
      .filter((e): e is RecentEntry => !!e && typeof e.href === "string" && /^\/(?!\/)/.test(e.href) && typeof e.title === "string" && typeof e.sub === "string")
      .slice(0, MAX_RECENT);
  } catch {
    return [];
  }
}

/** Newest first, one entry per page. */
export function addRecent(list: RecentEntry[], entry: RecentEntry): RecentEntry[] {
  return [entry, ...list.filter((e) => e.href !== entry.href)].slice(0, MAX_RECENT);
}
