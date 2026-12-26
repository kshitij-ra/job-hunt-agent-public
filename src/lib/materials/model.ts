/**
 * Data model for tailored resumes.
 *
 * - `TailoredSchema` is what the LLM returns: wording, selection and order only.
 *   It never contains employers, titles, dates or degrees.
 * - `ResumeDoc` is the render-ready document. Its verifiable fields come
 *   straight from facts.yaml (see buildResumeDoc), so the LLM cannot alter them.
 * - `ResumeRecord` is what we store as resume.json next to the PDF, so the
 *   dashboard can show, diff, edit and re-render it.
 */
import { z } from "zod";
import type { Facts } from "../profile";

export const Bullet = z.object({
  text: z.string(),
  source_ids: z.array(z.string()).describe("experience-bank entry ids this bullet is based on"),
});

export const TailoredSchema = z.object({
  jd_keywords: z.array(z.string()).describe("12-25 important skills/terms from the JD, exact JD wording, most important first"),
  headline: z.string(),
  summary: z.string(),
  experience: z.array(z.object({ employer_id: z.string(), bullets: z.array(Bullet) })),
  projects: z.array(z.object({ entry_id: z.string(), bullets: z.array(Bullet) })),
  skills: z.array(z.object({ category: z.string(), items: z.array(z.string()) })),
  stretch_notes: z.array(z.string()).describe("claims the candidate should double-check before sending"),
});
export type Tailored = z.infer<typeof TailoredSchema>;

export interface ResumeDoc {
  name: string;
  headline: string;
  contact_line: string;
  summary: string;
  experience: { title: string; employer: string; location: string; dates: string; bullets: string[] }[];
  projects: { name: string; link: string; bullets: string[]; dates?: string; tech?: string }[];
  education: { line: string; detail: string; dates: string; degree?: string; institution?: string }[];
  certifications: string[];
  skills: { category: string; items: string }[];
  // Fields for the HTML (hybrid) template. Optional so resume.json records
  // written before they existed still load; renderers fall back to the
  // flat fields above.
  /** The headline split in two: the role ("Backend Engineer") and the rest. */
  role?: string;
  tagline?: string;
  /** Contact items, one per entry (the template stacks them). */
  contact?: string[];
  /** Certifications grouped by issuer: "Amazon Web Services" -> "AWS Certified Cloud Practitioner (2025)". */
  cert_groups?: { issuer: string; items: string }[];
}

/**
 * "Backend Engineer | Python, FastAPI" -> role + tagline. The tailoring
 * prompt asks for "<role> | <skills>"; other separators are accepted too. A
 * headline without one is all role.
 */
export function splitHeadline(headline: string): { role: string; tagline: string } {
  const m = headline.match(/^(.+?)\s+(?:\||—|–|·)\s+(.+)$/) ?? headline.match(/^([^:]+):\s+(.+)$/);
  return m ? { role: m[1].trim(), tagline: m[2].trim() } : { role: headline.trim(), tagline: "" };
}

/** "2025-11 to 2026-04" (experience bank `period`) -> "2025 – 2026"; one year if both match. */
export function periodYears(period: string): string {
  const years = [...period.matchAll(/\b(19|20)\d{2}\b|\bpresent\b/gi)].map((m) => (/present/i.test(m[0]) ? "Present" : m[0]));
  if (!years.length) return "";
  const first = years[0];
  const last = years[years.length - 1];
  return first === last ? first : `${first} – ${last}`;
}

const BADGE = /^skill badge:\s*/i;

/**
 * Facts certifications grouped by issuer, in facts order, with the year.
 * An issuer's "Skill badge: X" entries merge into one "skill badges: X, Y
 * (year)" item after its certifications.
 * Names stay verbatim; only the repeated prefix is dropped.
 */
export function groupCertifications(certs: Facts["certifications"]): { issuer: string; items: string }[] {
  const groups = new Map<string, { certs: string[]; badges: string[]; badgeYear: string }>();
  for (const c of certs) {
    const g = groups.get(c.issuer) ?? { certs: [], badges: [], badgeYear: "" };
    const year = c.date.slice(0, 4);
    if (BADGE.test(c.name)) {
      g.badges.push(c.name.replace(BADGE, ""));
      if (year > g.badgeYear) g.badgeYear = year;
    } else g.certs.push(`${c.name} (${year})`);
    groups.set(c.issuer, g);
  }
  return [...groups].map(([issuer, g]) => ({
    issuer,
    items: [...g.certs, ...(g.badges.length ? [`${g.badges.length > 1 ? "skill badges" : "skill badge"}: ${g.badges.join(", ")} (${g.badgeYear})`] : [])].join("; "),
  }));
}

export interface TruthIssue {
  severity: "P0" | "P1" | "P2";
  type: string;
  where: string;
  claim: string;
  detail: string;
}

export interface TruthReport {
  pass: boolean;
  issues: TruthIssue[];
}

export interface AtsReport {
  score: number;
  pages: number;
  keyword_coverage: number;
  matched: string[];
  missing: string[];
  checks: { name: string; ok: boolean; detail: string }[];
}

export interface ResumeRecord {
  job_id: string;
  company: string;
  title: string;
  version: number;
  generated_at: string;
  model: string;
  instructions: string;
  tailored: Tailored;
  truth: TruthReport;
  ats: AtsReport;
  doc: ResumeDoc;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2025-09" -> "Sep 2025"; "present" -> "Present". Month ranges, never rounded totals. */
export function fmtMonth(m: string | undefined): string {
  if (!m) return "";
  if (m === "present") return "Present";
  const [y, mo] = m.split("-").map(Number);
  return `${MONTHS[mo - 1]} ${y}`;
}

/** What a resume shows about an experience-bank project besides its bullets. */
export interface ProjectInfo {
  name: string;
  link: string;
  period?: string;
  /** The entry's `skills` list, shown as the project's tech (first four). */
  tech?: string[];
}

function stripUrl(u: string): string {
  return u.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
}

/**
 * Builds the render-ready resume. Employers, titles, dates, locations,
 * education and certifications are copied from facts.yaml verbatim; the
 * tailored output only supplies wording and selection.
 */
export function buildResumeDoc(facts: Facts, t: Tailored, projectNames: Map<string, ProjectInfo>): ResumeDoc {
  const c = facts.contact;
  const bulletsFor = (id: string) => t.experience.find((e) => e.employer_id === id)?.bullets.map((b) => b.text.trim()).filter(Boolean) ?? [];
  const contact = [c.location, c.email, c.phone, c.linkedin && stripUrl(c.linkedin), c.github && stripUrl(c.github), c.portfolio && stripUrl(c.portfolio)].filter(
    (x): x is string => Boolean(x),
  );
  const headline = t.headline.trim();
  return {
    name: facts.name,
    headline,
    ...splitHeadline(headline),
    contact,
    cert_groups: groupCertifications(facts.certifications),
    contact_line: contact.join("  |  "),
    summary: t.summary.trim(),
    // Every role from facts.yaml, in facts order (most recent first), even if the
    // LLM gave it no bullets: dropping a role would create an unexplained gap.
    experience: facts.employment.map((e) => ({
      title: e.title,
      employer: e.employer,
      location: e.location,
      dates: `${fmtMonth(e.start)} – ${fmtMonth(e.end)}`,
      bullets: bulletsFor(e.id),
    })),
    projects: t.projects
      .filter((p) => projectNames.has(p.entry_id) && p.bullets.length)
      .map((p) => {
        const info = projectNames.get(p.entry_id)!;
        return {
          name: info.name,
          link: stripUrl(info.link),
          bullets: p.bullets.map((b) => b.text.trim()),
          // From the experience bank entry, never the LLM (they are facts).
          ...(info.period && periodYears(info.period) ? { dates: periodYears(info.period) } : {}),
          ...(info.tech?.length ? { tech: info.tech.slice(0, 4).join(", ") } : {}),
        };
      }),
    education: facts.education.map((e) => ({
      degree: e.degree,
      institution: e.institution,
      line: `${e.degree} — ${e.institution}`,
      detail: [e.location, e.grade].filter(Boolean).join("  |  "),
      dates: `${e.start ? fmtMonth(e.start) + " – " : ""}${fmtMonth(e.end)}`,
    })),
    certifications: facts.certifications.map((c) => `${c.name}, ${c.issuer} (${fmtMonth(c.date)})`),
    skills: t.skills.filter((s) => s.items.length).map((s) => ({ category: s.category.trim(), items: s.items.map((i) => i.trim()).join(", ") })),
  };
}

/** The resume as plain text, for diffing and keyword checks. */
export function docToText(d: ResumeDoc): string {
  return [
    d.name, d.headline, d.contact_line,
    "SUMMARY", d.summary,
    "WORK EXPERIENCE", ...d.experience.flatMap((e) => [`${e.title} — ${e.employer} (${e.dates})`, ...e.bullets.map((b) => `- ${b}`)]),
    d.projects.length ? "PROJECTS" : "", ...d.projects.flatMap((p) => [p.name + (p.link ? ` (${p.link})` : ""), ...p.bullets.map((b) => `- ${b}`)]),
    "EDUCATION", ...d.education.map((e) => `${e.line}, ${e.detail} (${e.dates})`),
    d.certifications.length ? "CERTIFICATIONS" : "", ...d.certifications,
    "SKILLS", ...d.skills.map((s) => `${s.category}: ${s.items}`),
  ]
    .filter(Boolean)
    .join("\n");
}

/** File name: Firstname_Lastname_Company_Role. */
export function materialBaseName(name: string, company: string, role: string): string {
  const clean = (s: string) => s.normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s-]+/g, "_").slice(0, 40);
  return [clean(name), clean(company), clean(role)].filter(Boolean).join("_");
}
