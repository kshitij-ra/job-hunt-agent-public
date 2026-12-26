/**
 * Is a posting still open? Checked daily for jobs you might still apply to.
 *
 * - Greenhouse / Lever / Ashby / Workable / SmartRecruiters / Recruitee / Breezy: if this run fetched the company's board
 *   successfully and the posting id is no longer on it, it's closed. Exact and
 *   free (the board was fetched anyway).
 * - Everything else (Adzuna, careers pages, Gemini, manual): a light GET of the
 *   posting URL. 404/410 means closed; other failures change nothing.
 */
import { addDays } from "./dashboard/logic";
import { fetchText, HttpError, mapLimit } from "./http";
import type { Row } from "./schema";
import type { JobPosting } from "./sources";
import { robotsAllows } from "./sources/careers-page";

/** Statuses worth checking: anything you could still apply to. */
export const LIVENESS_STATUSES = ["new", "shortlisted", "prep_first", "ready_to_apply", "needs_me"];
const BOARD_SOURCES = new Set(["greenhouse", "lever", "ashby", "workable", "smartrecruiters", "recruitee", "breezy"]);

export const boardKey = (source: string, company: string) => `${source}|${company.trim().toLowerCase()}`;

export interface LivenessUpdate {
  key: string;
  values: Row;
}

/** Pure: liveness changes for board-sourced rows, given what this run fetched. */
export function boardLiveness(rows: Row[], fetched: JobPosting[], okBoards: Set<string>): LivenessUpdate[] {
  const seen = new Set(fetched.map((j) => `${boardKey(j.source, j.company)}|${j.source_job_id}`));
  const out: LivenessUpdate[] = [];
  for (const r of rows) {
    if (!BOARD_SOURCES.has(r.source) || !LIVENESS_STATUSES.includes(r.status)) continue;
    const board = boardKey(r.source, r.company);
    if (!okBoards.has(board)) continue; // board failed this run: don't guess
    const liveness = seen.has(`${board}|${r.source_job_id}`) ? "live" : "closed";
    if (liveness !== (r.liveness || "live")) out.push({ key: r.id, values: { liveness } });
  }
  return out;
}

/** HTTP check for rows the boards can't vouch for. At most `limit` URLs per run. */
export async function urlLiveness(rows: Row[], limit: number): Promise<LivenessUpdate[]> {
  const todo = rows
    .filter((r) => !BOARD_SOURCES.has(r.source) && LIVENESS_STATUSES.includes(r.status) && r.liveness !== "closed" && /^https?:\/\//.test(r.url || r.apply_url))
    .slice(0, limit);
  const results = await mapLimit(todo, 4, async (r): Promise<LivenessUpdate | null> => {
    const url = r.url || r.apply_url;
    try {
      if (r.source !== "adzuna" && !(await robotsAllows(url))) return null;
      await fetchText(url, { timeoutMs: 15_000, retries: 0, headers: { accept: "text/html" } });
      return r.liveness === "live" ? null : { key: r.id, values: { liveness: "live" } };
    } catch (e) {
      if (e instanceof HttpError && (e.status === 404 || e.status === 410)) return { key: r.id, values: { liveness: "closed" } };
      return null;
    }
  });
  return results.filter((u): u is LivenessUpdate => u !== null);
}

/**
 * Applied jobs need a follow_up_date. The dashboard sets it, but a status
 * typed straight into the Sheet doesn't, so fill the gaps.
 */
export function followUpFixes(rows: Row[], followUpDays: number): LivenessUpdate[] {
  return rows
    .filter((r) => r.status === "applied" && r.applied_date && !r.follow_up_date && !r.response_date)
    .map((r) => ({ key: r.id, values: { follow_up_date: addDays(r.applied_date, followUpDays) } }));
}

