/**
 * profile/govt.yaml: the extra facts government notices check (date of birth,
 * category, domicile, school marks, qualifying exams). Validated strictly, like
 * facts.yaml. Ages and experience are computed in code, never by the LLM.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { loadYaml } from "../config";
import { PROFILE_DIR } from "../paths";

const Day = z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD"), z.date().transform((d) => d.toISOString().slice(0, 10))]);
export const CATEGORIES = ["GEN", "EWS", "OBC-NCL", "SC", "ST"] as const;
export type Category = (typeof CATEGORIES)[number];

const School = z.object({ board: z.string(), year: z.number(), percentage: z.number().nullable().default(null), stream: z.string().default("") }).strict();

export const GovtProfileSchema = z
  .object({
    date_of_birth: Day,
    gender: z.enum(["male", "female", "transgender"]),
    category: z.enum(CATEGORIES),
    pwbd: z.boolean().default(false),
    ex_serviceman: z.boolean().default(false),
    domicile_state: z.string(),
    nationality: z.string().default("Indian"),
    languages: z.array(z.string()).default([]),
    schooling: z.object({ class_10: School.optional(), class_12: School.optional() }).strict().default({}),
    graduation: z
      .object({
        degree: z.string(),
        discipline: z.string(),
        institution: z.string().default(""),
        university: z.string().default(""),
        year: z.number(),
        cgpa: z.number().nullable().default(null),
        percentage: z.number().nullable().default(null),
      })
      .strict(),
    exams: z
      .array(z.object({ name: z.string(), year: z.number(), paper: z.string().default(""), score: z.number().nullable().default(null), all_india_rank: z.number().nullable().default(null) }).strict())
      .default([]),
    form_details: z.record(z.string(), z.string()).default({}),
    documents: z.record(z.string(), z.string()).default({}),
  })
  .strict();
export type GovtProfile = z.infer<typeof GovtProfileSchema>;

/** null when profile/govt.yaml doesn't exist (the govt step is then skipped). */
export function loadGovtProfile(dir = PROFILE_DIR): GovtProfile | null {
  const file = join(dir, "govt.yaml");
  return existsSync(file) ? loadYaml(file, GovtProfileSchema) : null;
}
