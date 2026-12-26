/**
 * npm run materials                          materials for all eligible jobs (same as the daily step)
 * npm run materials -- --ids j_abc,j_def     (re)generate for these jobs, even if already done
 * npm run materials -- --ids j_abc --instructions "emphasize backend work"
 * npm run materials -- --ids j_abc --render-only   re-render the stored (edited) resume.json, no LLM
 * npm run materials -- --local j_abc         generate into out/<id>/ only (no Drive), for testing
 *
 * Env: ACTOR (default "pipeline") is recorded in the history tab.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../lib/config";
import { env, loadEnv } from "../lib/env";
import { rowToPosting } from "../lib/jobs";
import { getLLM } from "../lib/llm";
import { coverLetterMarkdown, screeningMarkdown, writeCoverLetter, writeScreeningAnswers } from "../lib/materials/letters";
import { materialBaseName } from "../lib/materials/model";
import { materialsPass } from "../lib/materials/pass";
import { generateResume } from "../lib/materials/resume";
import { REPO_ROOT } from "../lib/paths";
import { loadProfile } from "../lib/profile";
import { Sheet } from "../lib/sheets";
import { withPipelineLock } from "../lib/lock";

const args = process.argv.slice(2);
const opt = (f: string) => {
  const i = args.indexOf(f);
  return i >= 0 ? args[i + 1] : undefined;
};

async function main() {
  loadEnv();
  const cfg = loadConfig();
  const profile = loadProfile();
  const sheet = new Sheet();
  const [jobsTab, jdTab, skillsTab] = await Promise.all([sheet.read("jobs"), sheet.read("jd"), sheet.read("skills")]);
  const jdById = new Map(jdTab.rows.map((r) => [r.id, r.jd_text]));

  const local = opt("--local");
  if (local) {
    // Local test path: no Drive, no sheet writes.
    const row = jobsTab.rows.find((r) => r.id === local);
    if (!row) throw new Error(`job ${local} not found`);
    const job = rowToPosting(row, jdById.get(local) ?? "");
    const llm = getLLM();
    const res = await generateResume({ llm, job, profile, cfg, instructions: opt("--instructions"), log: (m) => console.log("  " + m) });
    const cover = await writeCoverLetter(llm, job, profile, { near_matches: row.near_matches, quick_learn_skills: row.quick_learn_skills, learning: [] });
    const screening = await writeScreeningAnswers(llm, job, profile);
    const dir = join(REPO_ROOT, "out", local);
    mkdirSync(dir, { recursive: true });
    const base = materialBaseName(profile.facts.name, job.company, job.title);
    writeFileSync(join(dir, `${base}.pdf`), res.pdf);
    writeFileSync(join(dir, `${base}.docx`), res.docx);
    writeFileSync(join(dir, "resume.json"), JSON.stringify(res.record, null, 2));
    writeFileSync(join(dir, "cover-letter.md"), coverLetterMarkdown(cover, job));
    writeFileSync(join(dir, "screening-answers.md"), screeningMarkdown(screening, job));
    console.log(`Wrote ${dir} (ATS ${res.record.ats.score}, truth ${res.record.truth.pass ? "pass" : "flagged"})`);
    return;
  }

  const renderOnly = args.includes("--render-only");
  const result = await materialsPass({
    sheet,
    jobs: jobsTab.rows,
    jdById,
    skills: skillsTab.rows,
    cfg,
    profile,
    llm: renderOnly ? null : getLLM(),
    opts: {
      ids: opt("--ids")?.split(",").map((s) => s.trim()).filter(Boolean),
      instructions: opt("--instructions") ?? "",
      renderOnly,
      limit: opt("--limit") ? Number(opt("--limit")) : undefined,
      actor: env("ACTOR") ?? "pipeline",
    },
  });
  console.log(`Done: ${result.done} job(s).`);
  if (result.errors.length) {
    console.error(result.errors.join("\n"));
    process.exitCode = 1;
  }
}

withPipelineLock("materials", main).catch((e) => {
  console.error(e.message ?? e);
  process.exit(1);
});
