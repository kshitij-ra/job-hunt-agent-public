/**
 * Source health: which keyword sources keep failing. Computed from the
 * `runs` tab (its `errors` column), so a source that stopped working shows
 * up as one line in the next run's `runs.errors`, with no schema change.
 * Pure, so it is unit-tested.
 */
import type { Row } from "./schema";
import { SEARCH_SOURCES } from "./schema";

export type Problem = "blocked" | "layout changed" | "skipped" | "stopped" | "error";

/**
 * The problem an `errors` entry reports, if it starts with a source name
 * ("jobspy_naukri: blocked today (HTTP 429)"). Not problems: a monthly cap
 * reached (by design), the health line itself, and import notes.
 */
export function classifyError(entry: string): { source: string; problem: Problem } | null {
  const m = entry.trim().match(/^([a-z_]+):\s*(.*)$/is);
  if (!m || !(SEARCH_SOURCES as readonly string[]).includes(m[1])) return null;
  const msg = m[2];
  if (/monthly cap/i.test(msg)) return null;
  if (/blocked/i.test(msg)) return { source: m[1], problem: "blocked" };
  if (/layout changed/i.test(msg)) return { source: m[1], problem: "layout changed" };
  if (/^skipped|not built yet/i.test(msg)) return { source: m[1], problem: "skipped" };
  if (/time budget|^stopped/i.test(msg)) return { source: m[1], problem: "stopped" };
  return { source: m[1], problem: "error" };
}

/** Problems per source in one runs row. A source counts once per run per problem. */
export function runProblems(errors: string | undefined): Map<string, Set<Problem>> {
  const out = new Map<string, Set<Problem>>();
  for (const entry of (errors ?? "").split(" | ")) {
    const c = classifyError(entry);
    if (!c) continue;
    if (!out.has(c.source)) out.set(c.source, new Set());
    out.get(c.source)!.add(c.problem);
  }
  return out;
}

/** Daily-style runs: the pipeline's own (not imports), and not a bare rescore that discovered nothing. */
function isDiscoveryRun(r: Row): boolean {
  return /^run_/.test(r.run_id ?? "") && (Number(r.fetched || 0) > 0 || !!(r.errors ?? "").trim());
}

export interface HealthIssue {
  source: string;
  problem: Problem;
  runs: number;
  of: number;
}

/**
 * Sources with the same problem in `minRuns` or more of the last `window`
 * discovery runs. `runs` may include the current run's row (not yet written).
 */
export function sourceHealth(runs: Row[], o: { window?: number; minRuns?: number } = {}): HealthIssue[] {
  const window = o.window ?? 7;
  const minRuns = o.minRuns ?? 3;
  const recent = runs
    .filter(isDiscoveryRun)
    .sort((a, b) => (a.started ?? "").localeCompare(b.started ?? ""))
    .slice(-window);
  const counts = new Map<string, number>();
  for (const r of recent) {
    for (const [source, problems] of runProblems(r.errors)) {
      for (const p of problems) counts.set(`${source}|${p}`, (counts.get(`${source}|${p}`) ?? 0) + 1);
    }
  }
  return [...counts]
    .filter(([, n]) => n >= minRuns)
    .map(([k, n]) => ({ source: k.split("|")[0], problem: k.split("|")[1] as Problem, runs: n, of: recent.length }))
    .sort((a, b) => b.runs - a.runs || a.source.localeCompare(b.source));
}

/** One line for `runs.errors`, or "" when every source is fine. */
export function healthNote(issues: HealthIssue[]): string {
  if (!issues.length) return "";
  return `source health: ${issues.map((i) => `${i.source} ${i.problem} in ${i.runs} of the last ${i.of} runs`).join("; ")}`;
}
