/** Fetches jobs from every configured source, collecting errors instead of crashing. */
import { ATS_TYPES, type Company, type Config } from "../config";
import { mapLimit } from "../http";
import { boardKey } from "../liveness";
import { SEARCH_SOURCES, type Row } from "../schema";
import { fetchAshby, fetchBreezy, fetchGreenhouse, fetchLever, fetchRecruitee, fetchSmartRecruiters, fetchWorkable } from "./ats";
import { fetchCareersPage } from "./careers-page";
import { runSource, type Source } from "./framework";
import { SEARCH_SOURCE_LIST } from "./registry";
import { shouldRun } from "./schedule";
import type { JobPosting, SourceResult } from "./types";

export type { JobPosting } from "./types";

const FETCHERS: Record<Company["ats"], (c: Company) => Promise<JobPosting[]>> = {
  greenhouse: fetchGreenhouse,
  lever: fetchLever,
  ashby: fetchAshby,
  workable: fetchWorkable,
  smartrecruiters: fetchSmartRecruiters,
  recruitee: fetchRecruitee,
  breezy: fetchBreezy,
  careers_page: fetchCareersPage,
};

/** What `--only` accepts: "boards", a board type (greenhouse, ...), or a keyword source. */
export const ONLY_VALUES = ["boards", ...ATS_TYPES, ...SEARCH_SOURCES] as const;

/** `--only` takes one value or a comma-separated list (e.g. "himalayas,remotive,ashby"). */
export function parseOnly(only: string | undefined): string[] {
  return (only ?? "").split(",").map((v) => v.trim()).filter(Boolean);
}

export interface FetchAllOpts {
  /** This month's runs rows, for quotas; null when they can't be counted (dry run, or no source_calls column). */
  runs: Row[] | null;
  only?: string;
  now?: Date;
  /** Override the registered keyword sources (tests). */
  sources?: Source[];
  log?: (msg: string) => void;
}

export async function fetchAll(companies: Company[], cfg: Config, opts: FetchAllOpts = { runs: null }): Promise<SourceResult & { calls: Record<string, number> }> {
  const errors: string[] = [];
  const okBoards = new Set<string>();
  const log = opts.log ?? console.log;
  const only = opts.only;
  const onlyList = parseOnly(only);
  const boardsWanted = !only || onlyList.some((v) => v === "boards" || (ATS_TYPES as readonly string[]).includes(v));
  const boards = !boardsWanted ? [] : !only || onlyList.includes("boards") ? companies : companies.filter((c) => onlyList.includes(c.ats));
  // 5 boards at a time keeps us polite and finishes ~25 companies in seconds.
  const perCompany = await mapLimit(boards, 5, async (c) => {
    try {
      const jobs = await FETCHERS[c.ats](c);
      okBoards.add(boardKey(c.ats, c.name));
      return jobs;
    } catch (e: any) {
      const hint = e?.status === 404 ? " (board not found — check the token in companies.yaml)" : "";
      errors.push(`${c.name} [${c.ats}]: ${e.message}${hint}`);
      return [];
    }
  });

  // Keyword sources, after the boards. Different sites, so a few at once is
  // still polite; each is paced and time-boxed on its own.
  const calls: Record<string, number> = {};
  const now = opts.now ?? new Date();
  const registered = opts.sources ?? SEARCH_SOURCE_LIST;
  for (const v of onlyList) {
    if ((SEARCH_SOURCES as readonly string[]).includes(v) && !registered.some((s) => s.name === v)) errors.push(`${v}: not built yet (see src/lib/sources/registry.ts)`);
  }
  const fromSources = await mapLimit(registered, 3, async (src) => {
    const decision = shouldRun({ name: src.name, cfg: cfg.sources[src.name], date: now, runs: opts.runs, only: !only ? undefined : onlyList.includes(src.name) ? src.name : "(other)" });
    if (!decision.run) {
      if (decision.note) errors.push(`${src.name}: ${decision.reason}`);
      else if (!only) log(`  ${src.name}: ${decision.reason}`);
      return [];
    }
    log(`  ${src.name}: running (${decision.reason})`);
    try {
      const r = await runSource(src, { cfg: cfg.sources[src.name]!, config: cfg, maxCalls: decision.maxCalls, log: (m) => log(`  ${src.name}: ${m}`) });
      if (r.calls) calls[src.name] = r.calls;
      errors.push(...r.errors);
      log(`  ${src.name}: ${r.jobs.length} job(s), ${r.calls} request(s)`);
      return r.jobs;
    } catch (e: any) {
      // runSource catches the source's own errors; this is a last guard.
      errors.push(`${src.name}: ${e?.message ?? e}`);
      return [];
    }
  });
  return { jobs: [...perCompany.flat(), ...fromSources.flat()], errors, okBoards, calls };
}
