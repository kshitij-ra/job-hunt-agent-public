/**
 * Produces and stores all materials for one job, and returns the sheet
 * values to write: resume PDF + DOCX + resume.json, cover letter and screening
 * answers (Google Docs), all in the job's Drive folder ("Job Hunt/Jobs/...").
 * Local copies go to out/<job id>/ (git-ignored) for inspection.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Config } from "../config";
import { ensureFolder, folderLink, jobFolder, readFileText, rootFolder, upsertFile, upsertMarkdownDoc } from "../drive";
import { rowToPosting } from "../jobs";
import type { LLM } from "../llm";
import { REPO_ROOT } from "../paths";
import type { Profile } from "../profile";
import type { Row } from "../schema";
import { learningPlanMarkdown, writeLearningPlan } from "./learning";
import { coverLetterMarkdown, screeningMarkdown, writeCoverLetter, writeScreeningAnswers } from "./letters";
import { materialBaseName, type ResumeRecord } from "./model";
import { generateResume, renderRecord, truthSummary, type ResumeResult } from "./resume";

export const PDF = "application/pdf";
export const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

function saveLocal(jobId: string, files: Record<string, Buffer | string>) {
  const dir = join(REPO_ROOT, "out", jobId);
  mkdirSync(dir, { recursive: true });
  for (const [name, data] of Object.entries(files)) writeFileSync(join(dir, name), data);
}

/** Uploads resume files and returns the resume-related sheet values. */
export async function storeResume(folder: string, result: ResumeResult, profileName: string): Promise<Row> {
  const { record } = result;
  const base = materialBaseName(profileName, record.company, record.title);
  // Sequential on purpose: three small files, and it keeps runs deterministic.
  const pdf = await upsertFile(folder, `${base}.pdf`, PDF, result.pdf);
  const docx = await upsertFile(folder, `${base}.docx`, DOCX, result.docx);
  await upsertFile(folder, "resume.json", "application/json", JSON.stringify(record, null, 2));
  saveLocal(record.job_id, { [`${base}.pdf`]: result.pdf, [`${base}.docx`]: result.docx, "resume.json": JSON.stringify(record, null, 2) });
  return {
    resume_pdf_link: pdf.link,
    resume_docx_link: docx.link,
    resume_ats_score: String(record.ats.score),
    ats_missing_keywords: record.ats.missing.join("; "),
    truth_check: truthSummary(record),
  };
}

export async function loadResumeRecord(folder: string): Promise<ResumeRecord | null> {
  const text = await readFileText(folder, "resume.json");
  return text ? (JSON.parse(text) as ResumeRecord) : null;
}

export interface MaterialsContext {
  llm: LLM;
  profile: Profile;
  cfg: Config;
  /** Skills the candidate marked learning/learned (cover letters may mention them). */
  learning: string[];
  log?: (msg: string) => void;
}

/** Full materials run for one job row. Throws on failure; the caller records it. */
export async function produceMaterials(ctx: MaterialsContext, row: Row, jd: string, instructions = ""): Promise<Row> {
  const log = ctx.log ?? (() => {});
  const job = rowToPosting(row, jd);
  const folder = await jobFolder(job);
  const previous = await loadResumeRecord(folder);
  const resume = await generateResume({ llm: ctx.llm, job, profile: ctx.profile, cfg: ctx.cfg, instructions, previousVersion: previous?.version, log });
  const resumeValues = await storeResume(folder, resume, ctx.profile.facts.name);

  const cover = await writeCoverLetter(ctx.llm, job, ctx.profile, { near_matches: row.near_matches, quick_learn_skills: row.quick_learn_skills, learning: ctx.learning });
  const coverMd = coverLetterMarkdown(cover, job);
  const coverLink = await upsertMarkdownDoc(folder, `Cover letter – ${job.company} – ${job.title}`, coverMd);
  log(`cover letter${cover.issues.length ? ` (${cover.issues.length} fact-check note(s))` : ""}`);

  const screening = await writeScreeningAnswers(ctx.llm, job, ctx.profile);
  const screeningMd = screeningMarkdown(screening, job);
  const screeningLink = await upsertMarkdownDoc(folder, `Screening answers – ${job.company} – ${job.title}`, screeningMd);
  saveLocal(job.id, { "cover-letter.md": coverMd, "screening-answers.md": screeningMd });
  log(`screening answers (${screening.filter((q) => q.source === "needs_you").length} need you)`);

  const coverP0 = cover.issues.some((i) => i.severity === "P0");
  return {
    ...resumeValues,
    truth_check: coverP0 && resumeValues.truth_check === "pass" ? "flagged: cover letter" : resumeValues.truth_check,
    cover_letter_link: coverLink,
    screening_answers_link: screeningLink,
    drive_folder_link: await folderLink(folder),
    materials_status: "ready",
    last_updated: new Date().toISOString(),
  };
}

/** Re-renders a job's stored (possibly edited) resume.json without LLM calls. */
export async function rerenderResume(ctx: Pick<MaterialsContext, "profile" | "cfg">, row: Row, edited?: ResumeRecord): Promise<Row> {
  const folder = await jobFolder({ id: row.id, company: row.company, title: row.title });
  const record = edited ?? (await loadResumeRecord(folder));
  if (!record) throw new Error(`no resume.json for ${row.id}; generate materials first`);
  const result = await renderRecord(record, ctx.profile, ctx.cfg.materials.max_pages, ctx.cfg.materials.template, { accent: ctx.cfg.materials.accent });
  return { ...(await storeResume(folder, result, ctx.profile.facts.name)), materials_status: "ready", last_updated: new Date().toISOString() };
}

/** Learning plan Doc per skill, in "Job Hunt/Learning plans". Returns skill -> link. */
export async function produceLearningPlans(ctx: MaterialsContext, skills: { skill: string; jobs: string[] }[]): Promise<Map<string, string>> {
  const folder = await ensureFolder("Learning plans", await rootFolder());
  const links = new Map<string, string>();
  for (const s of skills) {
    const plan = await writeLearningPlan(ctx.llm, s.skill, ctx.profile, { jobs: s.jobs });
    const md = learningPlanMarkdown(plan);
    links.set(s.skill, await upsertMarkdownDoc(folder, `Learning plan – ${s.skill}`, md));
    saveLocal("learning-plans", { [`${s.skill.replace(/[^\w.-]+/g, "_")}.md`]: md });
    ctx.log?.(`learning plan: ${s.skill}`);
  }
  return links;
}

/** A short per-job Doc that links the plans for that job's quick-learn skills. */
/** `plansOn` false (materials.max_learning_plans_per_run: 0): list the skills only, with no "plan pending" promise. */
export async function jobLearningDoc(row: Row, skillLinks: Map<string, string>, plansOn = true): Promise<string> {
  const folder = await jobFolder({ id: row.id, company: row.company, title: row.title });
  const skills = row.quick_learn_skills.split(";").map((s) => s.trim().toLowerCase()).filter(Boolean);
  const md = [
    `# Prep before applying: ${row.title} at ${row.company}`,
    `This job scored ${row.final_score || row.ai_score}. It's a strong fit except for skills you can learn quickly. Learn these, mark them learned in the dashboard, and the job is re-scored.`,
    ...skills.map((s) => `- **${s}**${skillLinks.get(s) ? `: [learning plan](${skillLinks.get(s)})` : plansOn ? ": plan pending (next run)" : ""}`),
    row.near_matches ? `\n**Near-matches to address in your cover letter/interview:** ${row.near_matches}` : "",
  ].join("\n");
  return upsertMarkdownDoc(folder, `Prep plan – ${row.company} – ${row.title}`, md);
}
