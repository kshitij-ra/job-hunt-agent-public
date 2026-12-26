/**
 * The CTC step of the daily run (after scoring, before materials):
 *  1. Posted: every job with salary text and no CTC yet is parsed by code.
 *  2. Lookup: shortlisted jobs at or above scoring.apply_threshold with no
 *     posted figure get an estimate, from the ctc tab if a fresh entry exists,
 *     else one web lookup (at most ctc.max_lookups_per_run). The lookup sees
 *     company, title and city only.
 * A usage limit stops the lookups for the run; other errors are per job.
 * Nothing here touches status, scores or materials.
 */
import type { Config } from "./config";
import { checkEstimate, ctcKey, CTC_SYSTEM, CtcEstimateSchema, ctcPrompt, cityOf, estimateValues, isFresh, parseSalary, postedValues, roleFamily } from "./ctc";
import { finalScore } from "./jobs";
import { isLlmUnavailable, type LLM } from "./llm";
import type { Row, TabName } from "./schema";

/** The Sheet methods this step uses (the real Sheet, or a fake in tests). */
export interface CtcSheet {
  read(tab: TabName): Promise<{ headers: string[]; rows: Row[] }>;
  append(tab: TabName, rows: Row[]): Promise<void>;
  updateByKey(tab: TabName, updates: { key: string; values: Row }[], keyColumn?: string): Promise<string[]>;
}

/** Statuses whose jobs are worth a lookup: a match you'd apply to. */
const LOOKUP_STATUSES = new Set(["shortlisted", "ready_to_apply"]);

/** Posted-salary parses for jobs that have no CTC yet. Pure. */
export function postedUpdates(jobs: Row[], usdInr: number): { key: string; values: Row }[] {
  const out: { key: string; values: Row }[] = [];
  for (const r of jobs) {
    if (r.ctc_basis || !r.salary?.trim()) continue;
    const range = parseSalary(r.salary, { usdInr });
    if (range) out.push({ key: r.id, values: postedValues(range, usdInr) });
  }
  return out;
}

/** Jobs that should get an estimate, best first. Pure. */
export function lookupCandidates(jobs: Row[], cfg: Config): Row[] {
  return jobs
    .filter((r) => LOOKUP_STATUSES.has(r.status) && !r.ctc_basis && r.liveness !== "closed" && r.eligibility !== "no" && finalScore(r) >= cfg.scoring.apply_threshold && r.company?.trim() && r.title?.trim())
    .sort((a, b) => finalScore(b) - finalScore(a));
}

export async function ctcPass(o: { sheet: CtcSheet; jobs: Row[]; cfg: Config; llm: LLM | null; today: string; lookups?: boolean }): Promise<{ posted: number; cached: number; looked_up: number; errors: string[] }> {
  const { sheet, jobs, cfg } = o;
  const errors: string[] = [];
  const stats = { posted: 0, cached: 0, looked_up: 0 };
  const stamp = () => new Date().toISOString();

  // 1. Posted figures (code only).
  const posted = postedUpdates(jobs, cfg.ctc.usd_inr);
  if (posted.length) {
    const now = stamp();
    await sheet.updateByKey("jobs", posted.map((u) => ({ key: u.key, values: { ...u.values, last_updated: now } })));
    const byId = new Map(jobs.map((r) => [r.id, r]));
    for (const u of posted) Object.assign(byId.get(u.key) ?? {}, u.values);
    stats.posted = posted.length;
  }

  // 2. Estimates.
  if (o.lookups === false || !cfg.ctc.enabled) return { ...stats, errors };
  const candidates = lookupCandidates(jobs, cfg);
  if (!candidates.length) return { ...stats, errors };

  const tab = await sheet.read("ctc");
  if (!tab.headers.length) return { ...stats, errors: [...errors, "ctc: the ctc tab is missing. Run: npm run sheet:setup"] };
  const cache = new Map(tab.rows.map((r) => [r.key, r]));
  let budget = cfg.ctc.max_lookups_per_run;

  for (const r of candidates) {
    const key = ctcKey(r.company, r.title, r.location, r.remote);
    const hit = cache.get(key);
    let values: Row | null = null;
    if (hit && isFresh(hit.looked_up, o.today, cfg.ctc.cache_days) && hit.min_lpa && hit.max_lpa) {
      values = estimateValues(hit);
      stats.cached++;
    } else {
      if (budget <= 0 || !o.llm) continue; // waits for the next run
      budget--;
      try {
        const { data, model } = await o.llm.generateJSON({ system: CTC_SYSTEM, prompt: ctcPrompt(r), schema: CtcEstimateSchema, label: `ctc ${r.id}`, web: true, maxOutputTokens: 4000 });
        const check = checkEstimate(data);
        stats.looked_up++;
        if (!check.ok) {
          // Not retried for this job; clear ctc_basis in the Sheet to try again.
          values = { ctc_min_lpa: "", ctc_max_lpa: "", ctc_basis: "none", ctc_source: `lookup ${o.today}: ${check.reason}`, ctc_confidence: "" };
          errors.push(`ctc ${r.id} (${r.company}): estimate rejected: ${check.reason}`);
        } else {
          const entry: Row = {
            key, company: r.company, role_family: roleFamily(r.title), city: cityOf(r.location, r.remote), title: r.title,
            min_lpa: String(check.min), max_lpa: String(check.max), confidence: check.confidence, sources: check.sources.join(" "),
            note: check.note, looked_up: o.today, model,
          };
          if (hit) await sheet.updateByKey("ctc", [{ key, values: entry }], "key");
          else await sheet.append("ctc", [entry]);
          cache.set(key, entry);
          values = estimateValues(entry);
        }
      } catch (e: any) {
        if (isLlmUnavailable(e)) {
          errors.push(`ctc lookups stopped: ${e.message}`);
          break;
        }
        errors.push(`ctc ${r.id} (${r.company}): ${String(e.message).split("\n")[0].slice(0, 300)}`);
        continue; // left empty, so the next run tries again
      }
    }
    await sheet.updateByKey("jobs", [{ key: r.id, values: { ...values, last_updated: stamp() } }]);
    Object.assign(r, values);
  }
  return { ...stats, errors };
}
