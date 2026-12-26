/**
 * Reads the candidate profile: facts.yaml (locked verifiable facts),
 * resume.md and experience-bank.md (free text the LLM reads).
 *
 * Tenure is computed here, in code, from facts.yaml month ranges. Models get
 * "years of experience" arithmetic wrong, so we hand them the
 * numbers instead of asking them to count.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { loadYaml } from "./config";
import { PROFILE_DIR } from "./paths";

const Month = z.string().regex(/^\d{4}-\d{2}$/, "use YYYY-MM");
const MonthOrPresent = z.union([Month, z.literal("present")]);

const FactsSchema = z
  .object({
    name: z.string(),
    contact: z
      .object({
        email: z.string(),
        phone: z.string().default(""),
        location: z.string().default(""),
        linkedin: z.string().default(""),
        github: z.string().default(""),
        portfolio: z.string().default(""),
      })
      .strict(),
    employment: z.array(
      z
        .object({
          id: z.string().regex(/^[a-z0-9-]+$/, "lowercase slug"),
          employer: z.string(),
          title: z.string(),
          type: z.enum(["full_time", "internship", "contract", "part_time"]).default("full_time"),
          location: z.string().default(""),
          start: Month,
          end: MonthOrPresent,
        })
        .strict(),
    ),
    education: z
      .array(
        z
          .object({
            degree: z.string(),
            institution: z.string(),
            location: z.string().default(""),
            start: Month.optional(),
            end: MonthOrPresent,
            grade: z.string().default(""),
          })
          .strict(),
      )
      .default([]),
    certifications: z
      .array(
        z
          .object({ name: z.string(), issuer: z.string(), date: Month, credential_id: z.string().default("") })
          .strict(),
      )
      .nullable()
      .transform((v) => v ?? []),
  })
  .strict();
export type Facts = z.infer<typeof FactsSchema>;

export interface Profile {
  facts: Facts;
  resume: string;
  experienceBank: string;
  /**
   * Professional experience in months (full-time + contract roles; internships
   * and part-time excluded, the way recruiters count it). Overlaps counted once.
   */
  totalMonths: number;
  /** Internship months, reported separately. */
  internshipMonths: number;
}

export function loadProfile(dir = PROFILE_DIR, today = new Date()): Profile {
  const facts = loadYaml(join(dir, "facts.yaml"), FactsSchema);
  const read = (f: string) => (existsSync(join(dir, f)) ? readFileSync(join(dir, f), "utf8") : "");
  return {
    facts,
    resume: stripHtmlComments(read("resume.md")),
    experienceBank: stripHtmlComments(read("experience-bank.md")),
    totalMonths: totalExperienceMonths(facts.employment.filter((e) => e.type === "full_time" || e.type === "contract"), today),
    internshipMonths: totalExperienceMonths(facts.employment.filter((e) => e.type === "internship"), today),
  };
}

function stripHtmlComments(s: string): string {
  return s.replace(/<!--[\s\S]*?-->/g, "").trim();
}

/** "2023-07" -> months since year 0; "present" -> the current month. */
function toMonthIndex(m: string, today: Date): number {
  if (m === "present") return today.getUTCFullYear() * 12 + today.getUTCMonth();
  const [y, mo] = m.split("-").map(Number);
  return y * 12 + (mo - 1);
}

/** Inclusive month count of the union of all ranges (overlaps counted once). */
export function totalExperienceMonths(ranges: { start: string; end: string }[], today = new Date()): number {
  const spans = ranges
    .map((r) => [toMonthIndex(r.start, today), toMonthIndex(r.end, today)] as const)
    .sort((a, b) => a[0] - b[0]);
  let total = 0;
  let cur: [number, number] | null = null;
  for (const [s, e] of spans) {
    if (!cur || s > cur[1] + 1) {
      if (cur) total += cur[1] - cur[0] + 1;
      cur = [s, e];
    } else cur[1] = Math.max(cur[1], e);
  }
  if (cur) total += cur[1] - cur[0] + 1;
  return total;
}

export function formatMonths(months: number): string {
  const y = Math.floor(months / 12);
  const m = months % 12;
  return [y && `${y} year${y > 1 ? "s" : ""}`, m && `${m} month${m > 1 ? "s" : ""}`].filter(Boolean).join(" ") || "0 months";
}

/** The profile as one text block for LLM prompts. Facts first, computed numbers included. */
export function profileForPrompt(p: Profile): string {
  const roles = p.facts.employment
    .map((e) => `- ${e.title}, ${e.employer} [${e.type.replace("_", "-")}] (${e.start} to ${e.end}, ${formatMonths(totalExperienceMonths([e]))})`)
    .join("\n");
  const edu = p.facts.education.map((e) => `- ${e.degree}, ${e.institution} (${e.end})`).join("\n");
  const certs = p.facts.certifications.map((c) => `- ${c.name}, ${c.issuer} (${c.date})`).join("\n");
  return [
    `## Verified facts (do not contradict)`,
    `Location: ${p.facts.contact.location}`,
    `Total professional (full-time) experience: ${formatMonths(p.totalMonths)} (${(p.totalMonths / 12).toFixed(1)} years)` +
      (p.internshipMonths ? `, plus ${formatMonths(p.internshipMonths)} of internships` : ""),
    `Employment:\n${roles}`,
    edu && `Education:\n${edu}`,
    certs && `Certifications:\n${certs}`,
    `## Master resume\n${p.resume}`,
    `## Experience bank (more detail; every claim here is true)\n${p.experienceBank}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}
