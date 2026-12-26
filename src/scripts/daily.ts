/**
 * npm run daily            discover + score + skills tab + CTC + materials (resumes, letters, learning plans)
 * npm run discover         discover only (no LLM calls)
 * npm run score            score unscored jobs already in the sheet (+ skills tab)
 *
 * Flags:
 *   --dry-run         no sheet access at all; fetch + filter + (optionally) score a
 *                     few jobs and print the results. Good for trying config changes.
 *   --limit N         max jobs to LLM-score this run (default: scoring.max_llm_jobs_per_run;
 *                     with --dry-run defaults to 3, and 0 skips scoring)
 *   --concurrency N   scoring calls at once (default 4; a PC can take more)
 *   --ids a,b,c       (re)score these job ids even if already scored
 *   --no-discover / --no-score / --no-materials / --no-liveness / --no-govt
 *   --govt-limit N / --govt-listings N   caps for the government-jobs step
 *   --only X[,Y]      discover from the named sources only: a keyword source (e.g. himalayas;
 *                     runs even if disabled or not scheduled today, but never past its
 *                     monthly cap), a board type (greenhouse, ...), or "boards". Skips
 *                     liveness and government jobs.
 *
 * Env: FOUND_BY (default "pipeline"), plus everything in .env.example.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadCompanies, loadConfig, type Config } from "../lib/config";
import { appendFresh, countBySource, filterDedupeRank, groupDropReasons, newJobRow, type FreshJob } from "../lib/discovery";
import { env, loadEnv } from "../lib/env";
import { type Exclusion } from "../lib/filters";
import { aggregateSkills } from "../lib/gaps";
import { mapLimit } from "../lib/http";
import { getLLM, isLlmUnavailable } from "../lib/llm";
import { CACHE_DIR } from "../lib/paths";
import { loadProfile } from "../lib/profile";
import { type Row } from "../lib/schema";
import { PIPELINE_OWNED_STATUSES, scoreJob } from "../lib/scoring";
import { Sheet } from "../lib/sheets";
import { fetchAll, ONLY_VALUES, parseOnly } from "../lib/sources";
import { rowToPosting } from "../lib/jobs";
import { materialsPass } from "../lib/materials/pass";
import { boardLiveness, followUpFixes, urlLiveness } from "../lib/liveness";
import { govtPass } from "../lib/govt/pass";
import { loadGovtProfile } from "../lib/govt/profile";
import { healthNote, sourceHealth } from "../lib/source-health";
import { withPipelineLock } from "../lib/lock";
import { ctcPass } from "../lib/ctc-pass";

const args = process.argv.slice(2);
const flag = (f: string) => args.includes(f);
const opt = (f: string) => {
  const i = args.indexOf(f);
  return i >= 0 ? args[i + 1] : undefined;
};

/** Scoring calls at once (each is a Claude Code process); 4 suits GitHub's small runners. */
const SCORING_CONCURRENCY = Math.max(1, Number(opt("--concurrency")) || 4);

const today = () => new Date().toISOString().slice(0, 10);

async function main() {
  loadEnv();
  const dryRun = flag("--dry-run");
  const doDiscover = !flag("--no-discover");
  const doScore = !flag("--no-score");
  const doMaterials = !flag("--no-materials") && !flag("--no-score") && !dryRun;
  const only = opt("--only");
  for (const v of parseOnly(only)) {
    if (!(ONLY_VALUES as readonly string[]).includes(v)) throw new Error(`--only: unknown source "${v}". One of: ${ONLY_VALUES.join(", ")}`);
  }
  const cfg: Config = loadConfig();
  const profile = loadProfile();
  const foundBy = env("FOUND_BY") ?? "pipeline";
  const runId = `run_${new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14)}`;
  const started = new Date().toISOString();
  const errors: string[] = [];
  const stats = { fetched: 0, by_source: "", passed_filters: 0, new_jobs: 0, duplicates: 0, scored: 0, closed: 0, govt_new: 0, govt_checked: 0 };

  const sheet = dryRun ? null : new Sheet();
  let jobs: (Row & { _row?: string })[] = [];
  let jdById = new Map<string, string>();
  let exclusions: Exclusion[] = [];
  // Past runs, for monthly quotas. null = calls can't be counted, so capped sources are skipped.
  let pastRuns: Row[] | null = null;
  const sourceCalls: Record<string, number> = {};
  if (sheet) {
    let runsTab: { headers: string[]; rows: Row[] };
    [jobs, jdById, exclusions, runsTab] = await Promise.all([
      sheet.read("jobs").then((t) => t.rows),
      sheet.read("jd").then((t) => new Map(t.rows.map((r) => [r.id, r.jd_text]))),
      sheet.read("exclusions").then((t) => t.rows.filter((r) => r.type && r.value) as unknown as Exclusion[]),
      sheet.read("runs"),
    ]);
    // Without the column this run's calls wouldn't be saved either (append maps by header name).
    if (runsTab.headers.includes("source_calls")) pastRuns = runsTab.rows;
    else errors.push("runs tab has no source_calls column: capped sources skipped. Run: npm run sheet:setup");
  }

  // The runs row is written even if a later step throws: it carries this
  // run's source_calls, and a lost count would let a capped source overspend.
  let runLogged = false;
  const logRun = async () => {
    if (!sheet || runLogged) return;
    runLogged = true;
    await sheet.append("runs", [
      { run_id: runId, started, finished: new Date().toISOString(), found_by: foundBy, ...Object.fromEntries(Object.entries(stats).map(([k, v]) => [k, String(v)])), errors: errors.join(" | ").slice(0, 5000), source_calls: Object.keys(sourceCalls).length ? JSON.stringify(sourceCalls) : "" },
    ]);
  };
  try {
    // ---------------- 1. Discover ----------------
    let fresh: FreshJob[] = [];
    if (doDiscover) {
      const companies = loadCompanies();
      console.log(only ? `Fetching from ${only} only…` : `Fetching ${companies.length} company boards + keyword sources…`);
      const { jobs: fetched, errors: fetchErrors, okBoards, calls } = await fetchAll(companies, cfg, { runs: pastRuns, only });
      errors.push(...fetchErrors);
      Object.assign(sourceCalls, calls);
      stats.fetched = fetched.length;
      stats.by_source = countBySource(fetched).text;

      const tail = filterDedupeRank(fetched, { cfg, exclusions, known: jobs, profile });
      const { kept, dropped, duplicates } = tail;
      stats.passed_filters = kept.length;
      stats.duplicates = duplicates;
      fresh = tail.fresh;
      stats.new_jobs = fresh.length;
      console.log(`Fetched ${stats.fetched} (${stats.by_source}); ${kept.length} passed filters; ${duplicates} duplicates; ${fresh.length} new.`);
      console.log("Dropped by:", groupDropReasons(dropped));

      if (sheet && fresh.length) {
        jobs.push(...(await appendFresh(sheet, fresh, foundBy)));
        fresh.forEach((j) => jdById.set(j.id, j.jd_text));
      }

      // ---------------- 1b. Liveness + follow-up dates ----------------
      if (sheet && !flag("--no-liveness") && !only) {
        const updates = [...boardLiveness(jobs, fetched, okBoards ?? new Set()), ...(await urlLiveness(jobs, 30)), ...followUpFixes(jobs, cfg.follow_up.days)];
        if (updates.length) {
          const now = new Date().toISOString();
          await sheet.updateByKey("jobs", updates.map((u) => ({ key: u.key, values: { ...u.values, last_updated: now } })));
          const byId = new Map(jobs.map((r) => [r.id, r]));
          for (const u of updates) Object.assign(byId.get(u.key) ?? {}, u.values);
          stats.closed = updates.filter((u) => u.values.liveness === "closed").length;
        }
        console.log(`Liveness: ${stats.closed} closed; ${updates.length} row update(s).`);
      }
    }

    // ---------------- 2. Score ----------------
    let llm: ReturnType<typeof getLLM> | null = null;
    if (doScore) {
      const ids = opt("--ids")?.split(",").map((s) => s.trim()).filter(Boolean);
      const limit = Number(opt("--limit") ?? (dryRun ? 3 : cfg.scoring.max_llm_jobs_per_run));
      // In dry-run the "sheet" is just this run's fresh jobs.
      const pool: Row[] = dryRun ? fresh.map((j) => newJobRow(j, foundBy, "")) : jobs;
      if (dryRun) fresh.forEach((j) => jdById.set(j.id, j.jd_text));
      const candidates = pool
        .filter((r) =>
          ids?.length
            ? ids.includes(r.id)
            : !r.ai_score && PIPELINE_OWNED_STATUSES.includes(r.status) && (r.prerank === "" || Number(r.prerank) >= cfg.scoring.min_prerank),
        )
        .sort((a, b) => Number(b.prerank || 0) - Number(a.prerank || 0))
        .slice(0, limit);

      if (candidates.length) {
        try {
          llm = getLLM();
        } catch (e: any) {
          if (!dryRun) throw e;
          console.log(`Skipping scoring in dry run: ${e.message}`);
        }
      }
      if (candidates.length && llm) {
        console.log(`Scoring ${candidates.length} job(s) with ${llm.provider}…`);
        const updates: { key: string; values: Row }[] = [];
        const history: Row[] = [];
        const flush = async () => {
          if (!sheet || !updates.length) return;
          const [u, h] = [updates.splice(0), history.splice(0)]; // taken together: calls overlap
          await sheet.updateByKey("jobs", u);
          await sheet.append("history", h);
        };
        const scorer = llm;
        let stopped = false;
        await mapLimit(candidates, SCORING_CONCURRENCY, async (r) => {
          if (stopped) return;
          const jd = jdById.get(r.id) ?? "";
          if (!jd.trim()) {
            errors.push(`${r.id}: no JD text in the jd tab; skipped scoring`);
            return;
          }
          try {
            const s = await scoreJob(scorer, rowToPosting(r, jd), profile, cfg);
            const values: Row = { ...s.values, final_score: r.my_score || String(s.ai_score) };
            // Never override a status that belongs to you or the apply agent.
            if (!PIPELINE_OWNED_STATUSES.includes(r.status)) {
              delete values.status;
              delete values.excluded_reason;
              delete values.prep_needed;
            }
            if (values.status && values.status !== r.status) {
              history.push({ ts: values.last_updated, job_id: r.id, actor: foundBy, field: "status", old: r.status, new: values.status });
            }
            updates.push({ key: r.id, values });
            Object.assign(r, values);
            stats.scored++;
            console.log(`  ${String(s.ai_score).padStart(3)}  ${(values.status ?? r.status).padEnd(12)} ${r.company} — ${r.title}`);
            if (updates.length >= 10) await flush(); // save progress regularly
          } catch (e: any) {
            if (isLlmUnavailable(e)) {
              // Usage limit or login: the rest stay unscored and are picked up next run.
              if (!stopped) {
                errors.push(`scoring stopped: ${e.message}`);
                console.error(`  STOPPED: ${e.message}`);
              }
              stopped = true;
              return;
            }
            errors.push(`${r.id} (${r.company} — ${r.title}): ${e.message}`);
            console.error(`  ERROR ${r.company} — ${r.title}: ${e.message.split("\n")[0]}`);
          }
        });
        await flush();
      } else console.log("Nothing to score.");
    }

    // ---------------- 3. Skills tab, materials, run log ----------------
    if (sheet) {
      const existing = await sheet.read("skills");
      const skills = aggregateSkills(jobs, existing.rows, cfg.scoring.shortlist_threshold);
      await sheet.replaceAll("skills", skills);
      console.log(`Skills tab: ${skills.length} skills.`);
      // CTC: posted figures by code; web lookups (LLM) only when scoring is on.
      try {
        const lookups = doScore && !only;
        if (lookups && cfg.ctc.enabled && !llm) {
          try {
            llm = getLLM();
          } catch (e: any) {
            errors.push(`ctc lookups skipped: ${e.message}`);
          }
        }
        const c = await ctcPass({ sheet, jobs, cfg, llm: lookups ? llm : null, today: today(), lookups });
        errors.push(...c.errors);
        console.log(`CTC: ${c.posted} posted, ${c.cached} from the ctc tab, ${c.looked_up} looked up.`);
      } catch (e: any) {
        errors.push(`ctc: ${e.message}`);
      }
      if (doMaterials) {
        try {
          llm ??= getLLM();
          const m = await materialsPass({ sheet, jobs, jdById, skills, cfg, profile, llm, opts: { actor: foundBy } });
          errors.push(...m.errors);
          console.log(`Materials: ${m.done} job(s).`);
        } catch (e: any) {
          errors.push(`materials: ${e.message}`);
        }
      }
      // Government jobs: a separate tab and flow (src/lib/govt).
      if (cfg.govt.enabled && !flag("--no-govt") && !opt("--ids") && !only) {
        const govt = loadGovtProfile();
        if (!govt) console.log("Govt: skipped (profile/govt.yaml missing).");
        else {
          try {
            if (doScore) llm ??= getLLM();
            const g = await govtPass({ sheet, cfg, profile, govt, llm: doScore ? llm : null, exclusions, opts: {
                discover: doDiscover, check: doScore, kits: doMaterials, actor: foundBy,
                maxChecks: opt("--govt-limit") ? Number(opt("--govt-limit")) : undefined,
                maxListings: opt("--govt-listings") ? Number(opt("--govt-listings")) : undefined,
              } });
            stats.govt_new = g.added;
            stats.govt_checked = g.checked;
            errors.push(...g.errors);
            console.log(`Govt: ${g.added} added, ${g.checked} checked, ${g.kits} kit(s).`);
          } catch (e: any) {
            errors.push(`govt: ${e.message}`);
          }
        }
      }
    } else {
      mkdirSync(CACHE_DIR, { recursive: true });
      const out = join(CACHE_DIR, "dry-run.json");
      writeFileSync(out, JSON.stringify({ stats, errors, source_calls: sourceCalls, jobs: fresh.map(({ jd_text, ...j }) => j) }, null, 2));
      console.log(`Dry run: wrote ${out}`);
    }
    await logRun();
  } catch (e: any) {
    errors.push(`run stopped: ${e?.message ?? e}`);
    throw e;
  } finally {
    // After a crash: still record what ran (without hiding the original error).
    if (!runLogged) await logRun().catch((e: any) => console.error(`Couldn't write the runs row: ${e?.message ?? e}`));
  }
  if (errors.length) console.warn(`\n${errors.length} warning(s):\n- ${errors.join("\n- ")}`);
}

withPipelineLock("daily", main).catch((e) => {
  console.error(e.message ?? e);
  process.exit(1);
});
