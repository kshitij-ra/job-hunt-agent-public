/**
 * Tailored resume pipeline for one job:
 *   draft -> review -> truth check (-> repair -> drop what still fails)
 *   -> render PDF -> trim to the page limit -> DOCX -> ATS check
 */
import type { Config } from "../config";
import { parseExperienceBank, type ExperienceEntry } from "../experience";
import type { LLM } from "../llm";
import type { Profile } from "../profile";
import type { JobPosting } from "../sources/types";
import { atsCheck } from "./ats";
import { buildResumeDoc, type ProjectInfo, type ResumeDoc, type ResumeRecord, type Tailored } from "./model";
import { withBrowser } from "./browser";
import { pdfText, renderDocx, renderPdf, type RenderOptions } from "./render";
import { applyEdits, draftResume, repairResume, reviewResume } from "./tailor";
import { dropFailing, truthCheck } from "./truth-check";

export function projectNames(bank: ExperienceEntry[]): Map<string, ProjectInfo> {
  return new Map(
    bank
      .filter((e) => e.section === "projects" || e.section === "learned")
      .map((e) => [e.id, { name: e.title, link: e.link, period: e.period, tech: e.skills }]),
  );
}

/** The master resume's own summary/headline: the fallback when a tailored one fails the truth check. */
export function masterFallback(profile: Profile): { summary: string; headline: string } {
  const summary = profile.resume.match(/^##\s*(professional\s+)?summary[^\n]*\n([\s\S]*?)(?=^##\s|(?![\s\S]))/im)?.[2].trim() ?? "";
  return { summary, headline: profile.facts.employment[0]?.title ?? "" };
}

/**
 * Removes the least important content one piece at a time until the PDF fits.
 * Bullets come from the LLM most-relevant-first, so we always cut from the end
 * (relevance-weighted cutting).
 */
export function trimOnce(t: Tailored): Tailored | null {
  const n = structuredClone(t);
  const projWithExtra = [...n.projects].reverse().find((p) => p.bullets.length > 1);
  if (projWithExtra) return projWithExtra.bullets.pop(), n;
  if (n.projects.length > 1) return n.projects.pop(), n;
  const olderRole = [...n.experience.slice(1)].reverse().find((e) => e.bullets.length > 2);
  if (olderRole) return olderRole.bullets.pop(), n;
  if (n.experience[0] && n.experience[0].bullets.length > 3) return n.experience[0].bullets.pop(), n;
  if (n.skills.length > 3) return n.skills.pop(), n;
  if (n.projects.length) return n.projects.pop(), n;
  return null;
}

/** Most renders per resume: Typst takes milliseconds, a browser print about a second. */
export const MAX_RENDERS = { typst: 30, browser: 12 } as const;

export async function renderFitted(profile: Profile, bank: ExperienceEntry[], tailored: Tailored, maxPages: number, template = "classic", opts: RenderOptions = {}) {
  const names = projectNames(bank);
  const usesBrowser = template === "hybrid";
  const cap = usesBrowser ? MAX_RENDERS.browser : MAX_RENDERS.typst;
  const fit = async () => {
    let t = tailored;
    for (let i = 0; i < cap; i++) {
      const doc = buildResumeDoc(profile.facts, t, names);
      const { pdf, pages } = await renderPdf(doc, template, opts);
      if (pages <= maxPages) return { tailored: t, doc, pdf, pages };
      const next = trimOnce(t);
      if (!next) return { tailored: t, doc, pdf, pages };
      t = next;
    }
    throw new Error(`could not fit the resume to ${maxPages} page(s) in ${cap} renders`);
  };
  // One browser launch for the whole fit loop, not one per render.
  return usesBrowser ? withBrowser(fit) : fit();
}

export interface ResumeResult {
  record: ResumeRecord;
  pdf: Buffer;
  docx: Buffer;
}

/** Re-renders an existing (possibly hand-edited) record without any LLM call. */
export async function renderRecord(record: ResumeRecord, profile: Profile, maxPages: number, template = "classic", opts: RenderOptions = {}): Promise<ResumeResult> {
  const bank = parseExperienceBank(profile.experienceBank);
  const truth = truthCheck({ tailored: record.tailored, profile, bank });
  const fitted = await renderFitted(profile, bank, record.tailored, maxPages, template, opts);
  const docx = await renderDocx(fitted.doc);
  const layer = await pdfText(fitted.pdf);
  const ats = atsCheck(layer.text, fitted.pages, fitted.doc, record.tailored.jd_keywords, maxPages, profile.facts.contact);
  return { record: { ...record, tailored: fitted.tailored, doc: fitted.doc, truth, ats, generated_at: new Date().toISOString() }, pdf: fitted.pdf, docx };
}

export async function generateResume(opts: {
  llm: LLM;
  job: JobPosting & { id: string };
  profile: Profile;
  cfg: Config;
  instructions?: string;
  previousVersion?: number;
  log?: (msg: string) => void;
}): Promise<ResumeResult> {
  const { llm, job, profile, cfg } = opts;
  const log = opts.log ?? (() => {});
  const bank = parseExperienceBank(profile.experienceBank);
  if (!bank.length) throw new Error("experience-bank.md has no entries (### <id> | <title>)");

  const draft = await draftResume(llm, job, profile, bank, cfg, opts.instructions);
  log("drafted");
  const review = await reviewResume(llm, job, profile, bank, draft.tailored);
  let tailored = applyEdits(draft.tailored, review.edits);
  log(`reviewed (${review.edits.length} edits, ${review.issues.length} notes)`);

  let truth = truthCheck({ tailored, profile, bank });
  if (!truth.pass) {
    log(`truth check: ${truth.issues.filter((i) => i.severity === "P0").length} blocking issue(s); repairing`);
    tailored = await repairResume(llm, job, profile, bank, cfg, tailored, truth.issues);
    truth = truthCheck({ tailored, profile, bank });
  }
  if (!truth.pass) {
    // Still failing: remove the offending content rather than ship it.
    tailored = dropFailing(tailored, truth, masterFallback(profile));
    truth = truthCheck({ tailored, profile, bank });
  }
  const fitted = await renderFitted(profile, bank, tailored, cfg.materials.max_pages, cfg.materials.template, { accent: cfg.materials.accent });
  const docx = await renderDocx(fitted.doc);
  const layer = await pdfText(fitted.pdf);
  const ats = atsCheck(layer.text, fitted.pages, fitted.doc, fitted.tailored.jd_keywords, cfg.materials.max_pages, profile.facts.contact);
  log(`rendered ${fitted.pages} page(s), ATS ${ats.score}`);

  const record: ResumeRecord = {
    job_id: job.id,
    company: job.company,
    title: job.title,
    version: (opts.previousVersion ?? 0) + 1,
    generated_at: new Date().toISOString(),
    model: draft.model,
    instructions: opts.instructions ?? "",
    tailored: fitted.tailored,
    truth: { pass: truth.pass, issues: [...truth.issues, ...review.issues] },
    ats,
    doc: fitted.doc as ResumeDoc,
  };
  return { record, pdf: fitted.pdf, docx };
}

/** "pass", or "flagged: 1 P0, 2 P1" for the sheet's truth_check column. */
export function truthSummary(record: ResumeRecord): string {
  const count = (s: string) => record.truth.issues.filter((i) => i.severity === s).length;
  const p0 = count("P0");
  const p1 = count("P1");
  if (!p0 && !p1) return "pass";
  return `${p0 ? "flagged" : "pass"}: ${p0} P0, ${p1} P1`;
}
