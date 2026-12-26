/**
 * The materials step of a pipeline run, shared by `npm run daily`,
 * `npm run materials` and the on-demand GitHub Action:
 *   - tailored resume + cover letter + screening answers for shortlisted jobs
 *     at/above the apply threshold (or for explicitly requested ids)
 *   - learning plans for the quick-learn skills of prep_first jobs
 */
import type { Config } from "../config";
import { finalScore } from "../jobs";
import { isLlmUnavailable, type LLM } from "../llm";
import type { Profile } from "../profile";
import type { Row } from "../schema";
import type { Sheet } from "../sheets";
import { holdBrowser } from "./browser";
import { jobLearningDoc, produceLearningPlans, produceMaterials, rerenderResume } from "./index";

export interface PassOptions {
  ids?: string[];
  instructions?: string;
  /** Re-render stored resume.json only (after hand edits); no LLM calls. */
  renderOnly?: boolean;
  limit?: number;
  actor: string;
}

export function eligibleForMaterials(r: Row, cfg: Config): boolean {
  return r.status === "shortlisted" && r.liveness !== "closed" && r.eligibility !== "no" && finalScore(r) >= cfg.scoring.apply_threshold && (!r.materials_status || r.materials_status === "none");
}

type PassInput = {
  sheet: Sheet;
  jobs: Row[];
  jdById: Map<string, string>;
  skills: Row[];
  cfg: Config;
  profile: Profile;
  llm: LLM | null;
  opts: PassOptions;
};

export async function materialsPass(o: PassInput): Promise<{ done: number; errors: string[] }> {
  // One browser for every resume in the pass (hybrid template); none is
  // launched unless something renders.
  return holdBrowser(() => runPass(o));
}

async function runPass(o: PassInput): Promise<{ done: number; errors: string[] }> {
  const { sheet, cfg, profile, opts } = o;
  const errors: string[] = [];
  let done = 0;
  const learning = o.skills.filter((s) => s.status === "learning" || s.status === "learned").map((s) => s.skill);
  const log = (m: string) => console.log(`    ${m}`);

  const targets = opts.ids?.length
    ? o.jobs.filter((r) => opts.ids!.includes(r.id))
    : o.jobs.filter((r) => eligibleForMaterials(r, cfg)).sort((a, b) => finalScore(b) - finalScore(a)).slice(0, opts.limit ?? cfg.materials.max_per_run);

  for (const row of targets) {
    console.log(`  Materials: ${row.company} — ${row.title}`);
    try {
      let values: Row;
      if (opts.renderOnly) values = await rerenderResume({ profile, cfg }, row);
      else {
        if (!o.llm) throw new Error("no LLM configured");
        const jd = o.jdById.get(row.id) ?? "";
        if (!jd.trim()) throw new Error("no JD text in the jd tab");
        await sheet.updateByKey("jobs", [{ key: row.id, values: { materials_status: "generating", last_updated: new Date().toISOString() } }]);
        values = await produceMaterials({ llm: o.llm, profile, cfg, learning, log }, row, jd, opts.instructions);
      }
      await sheet.updateByKey("jobs", [{ key: row.id, values }]);
      await sheet.append("history", [{ ts: new Date().toISOString(), job_id: row.id, actor: opts.actor, field: "materials_status", old: row.materials_status, new: values.materials_status }]);
      Object.assign(row, values);
      done++;
    } catch (e: any) {
      errors.push(`materials ${row.id} (${row.company}): ${e.message}`);
      console.error(`    ERROR: ${String(e.message).split("\n")[0]}`);
      // Usage limit or login: not this job's fault. It keeps its old materials
      // (or goes back to none, so the next run picks it up) and the pass stops.
      const stop = isLlmUnavailable(e);
      const back = ["", "queued", "generating"].includes(row.materials_status) ? "none" : row.materials_status;
      await sheet.updateByKey("jobs", [{ key: row.id, values: { materials_status: stop ? back : "failed", last_updated: new Date().toISOString() } }]).catch(() => {});
      if (stop) return { done, errors };
    }
  }

  // Learning plans for prep_first jobs (skipped for explicit --ids/--render-only runs).
  if (!opts.ids?.length && !opts.renderOnly && o.llm) {
    const prep = o.jobs.filter((r) => r.status === "prep_first");
    const planned = new Map(o.skills.filter((s) => s.learning_plan_link).map((s) => [s.skill, s.learning_plan_link]));
    const wanted = new Map<string, string[]>();
    for (const r of prep) {
      for (const s of r.quick_learn_skills.split(";").map((x) => x.trim().toLowerCase()).filter(Boolean)) {
        if (!planned.has(s)) wanted.set(s, [...(wanted.get(s) ?? []), `${r.title} at ${r.company}`]);
      }
    }
    const batch = [...wanted.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, cfg.materials.max_learning_plans_per_run);
    if (batch.length) {
      try {
        const links = await produceLearningPlans({ llm: o.llm, profile, cfg, learning, log }, batch.map(([skill, jobs]) => ({ skill, jobs })));
        await sheet.updateByKey("skills", [...links].map(([skill, link]) => ({ key: skill, values: { learning_plan_link: link } })), "skill");
        links.forEach((l, s) => planned.set(s, l));
      } catch (e: any) {
        errors.push(`learning plans: ${e.message}`);
      }
    }
    // Per-job prep doc linking the skill plans.
    const updates: { key: string; values: Row }[] = [];
    for (const r of prep.filter((r) => !r.learning_plan_link)) {
      try {
        updates.push({ key: r.id, values: { learning_plan_link: await jobLearningDoc(r, planned, cfg.materials.max_learning_plans_per_run > 0), last_updated: new Date().toISOString() } });
      } catch (e: any) {
        errors.push(`prep doc ${r.id}: ${e.message}`);
      }
    }
    if (updates.length) await sheet.updateByKey("jobs", updates);
  }
  return { done, errors };
}
