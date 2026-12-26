/**
 * Keyword sources (job APIs, remote boards, JobSpy, scrapers): anything that
 * isn't one board per company. Each is a `Source` registered in
 * registry.ts; `runSource` gives it a context with its config, a counting,
 * block-detecting HTTP helper and a time budget, and turns whatever happens
 * (done, blocked, out of time, crashed) into jobs + errors + calls.
 */
import type { Config, SourceConfig } from "../config";
import { BlockedError, fetchText, sleep, type FetchOpts } from "../http";
import type { SearchSourceName } from "../schema";
import type { JobPosting } from "./types";

export interface SourceRunResult {
  jobs: JobPosting[];
  errors: string[];
  /** Requests sent. The runner also counts ctx.http calls and keeps the larger number. */
  calls: number;
}

export interface SourceCtx {
  name: SearchSourceName;
  /** This source's entry in config.yaml `sources:`. */
  cfg: SourceConfig;
  /** The whole config (e.g. cfg.adzuna for Adzuna's own settings). */
  config: Config;
  /** search.terms and search.query_locations. */
  terms: string[];
  locations: string[];
  /**
   * HTTP that counts every request, throws BlockedError on a block (don't
   * catch it: let it stop the source), and stops at the time budget or the
   * monthly cap. detectBlocks is on; pass browserUA: true if a site needs it.
   */
  http: {
    text(url: string, opts?: FetchOpts): Promise<string>;
    json<T>(url: string, opts?: FetchOpts): Promise<T>;
  };
  /** Count requests made outside ctx.http (e.g. a JobSpy subprocess). */
  countCalls(n: number): void;
  /** Hand over jobs as each page comes in, so a block or timeout keeps them. */
  keep(jobs: JobPosting[]): void;
  /** Random pause in cfg.delay_ms (cut short at the deadline). Call between requests. */
  pause(): Promise<void>;
  /** Check between pages; stop when true. */
  expired(): boolean;
  timeLeftMs(): number;
  /** Aborted at the deadline; pass to anything long-running (subprocesses). */
  signal: AbortSignal;
  log(msg: string): void;
}

export interface Source {
  name: SearchSourceName;
  run(ctx: SourceCtx): Promise<SourceRunResult>;
}

export class TimeBudgetError extends Error {
  constructor(readonly seconds: number) {
    super(`time budget of ${seconds} s used up`);
  }
}
export class QuotaError extends Error {
  constructor() {
    super("monthly cap reached");
  }
}

/** Errors that should end a source's run, not just one page or query. */
export function isStopError(e: unknown, ctx?: Pick<SourceCtx, "signal">): boolean {
  return e instanceof BlockedError || e instanceof TimeBudgetError || e instanceof QuotaError || !!ctx?.signal.aborted;
}

export interface RunOpts {
  cfg: SourceConfig;
  config: Config;
  /** Requests left this month (from shouldRun), if capped. */
  maxCalls?: number;
  log?: (msg: string) => void;
  /** Extra time after the deadline before the run is abandoned (a source should stop itself first). */
  graceMs?: number;
  /** Override the HTTP function (tests). */
  fetch?: typeof fetchText;
}

export async function runSource(src: Source, o: RunOpts): Promise<SourceRunResult & { stopped?: "blocked" | "time" | "quota" | "error" }> {
  const budgetMs = o.cfg.time_budget_s * 1000;
  const deadline = Date.now() + budgetMs;
  const ac = new AbortController();
  const budgetTimer = setTimeout(() => ac.abort(new TimeBudgetError(o.cfg.time_budget_s)), budgetMs);
  const doFetch = o.fetch ?? fetchText;
  const log = o.log ?? ((m: string) => console.log(`  ${src.name}: ${m}`));
  let calls = 0;
  const kept: JobPosting[] = [];
  const check = () => {
    if (Date.now() >= deadline || ac.signal.aborted) throw new TimeBudgetError(o.cfg.time_budget_s);
    if (o.maxCalls !== undefined && calls >= o.maxCalls) throw new QuotaError();
  };
  const text = (url: string, f: FetchOpts = {}) => {
    check();
    return doFetch(url, {
      detectBlocks: true,
      ...f,
      // A capped source never retries: a retry is another request off the quota.
      retries: o.maxCalls !== undefined ? 0 : f.retries,
      signal: ac.signal,
      onRequest: () => {
        calls++;
        f.onRequest?.();
      },
    });
  };
  const ctx: SourceCtx = {
    name: src.name,
    cfg: o.cfg,
    config: o.config,
    terms: o.config.search.terms,
    locations: o.config.search.query_locations,
    http: { text, json: async <T>(url: string, f?: FetchOpts) => JSON.parse(await text(url, f)) as T },
    countCalls: (n) => (calls += n),
    keep: (jobs) => kept.push(...jobs),
    pause: async () => {
      const [lo, hi] = o.cfg.delay_ms;
      const ms = Math.min(lo + Math.random() * (hi - lo), Math.max(0, deadline - Date.now()));
      if (ms > 0) await sleep(ms);
    },
    expired: () => Date.now() >= deadline,
    timeLeftMs: () => Math.max(0, deadline - Date.now()),
    signal: ac.signal,
    log,
  };

  let hardTimer: ReturnType<typeof setTimeout> | undefined;
  const hardStop = new Promise<"timeout">((r) => (hardTimer = setTimeout(() => r("timeout"), budgetMs + (o.graceMs ?? 10_000))));
  const running = src.run(ctx);
  running.catch(() => {}); // it may settle after we've given up on it
  const prefix = (e: string) => (e.startsWith(`${src.name}`) ? e : `${src.name}: ${e}`);
  try {
    const out = await Promise.race([running, hardStop]);
    if (out === "timeout") {
      return { jobs: unique(kept), errors: [`${src.name}: stopped at its ${o.cfg.time_budget_s} s time budget; kept ${unique(kept).length} job(s)`], calls, stopped: "time" };
    }
    return { jobs: unique([...kept, ...out.jobs]), errors: out.errors.map(prefix), calls: Math.max(calls, out.calls) };
  } catch (e: any) {
    const jobs = unique(kept);
    if (e instanceof BlockedError) return { jobs, errors: [`${src.name}: blocked today (${e.reason})`], calls, stopped: "blocked" };
    if (e instanceof QuotaError) return { jobs, errors: [`${src.name}: stopped at its monthly cap`], calls, stopped: "quota" };
    if (e instanceof TimeBudgetError || ac.signal.aborted) {
      return { jobs, errors: [`${src.name}: stopped at its ${o.cfg.time_budget_s} s time budget; kept ${jobs.length} job(s)`], calls, stopped: "time" };
    }
    return { jobs, errors: [prefix(e?.message ?? String(e))], calls, stopped: "error" };
  } finally {
    clearTimeout(budgetTimer);
    clearTimeout(hardTimer);
  }
}

/** Jobs kept page by page and returned at the end may overlap; keep one of each. */
function unique(jobs: JobPosting[]): JobPosting[] {
  const seen = new Set<string>();
  return jobs.filter((j) => {
    const k = `${j.source}:${j.source_job_id}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
