/**
 * Renders docs/sheet-schema.md from schema.ts, so the column reference can
 * never drift from the code. Regenerate with `npm run docs:schema`;
 * test/docs.test.ts fails when the committed file is out of date.
 */
import { TABS, type ColumnDef } from "./schema";

const PURPOSE: Record<keyof typeof TABS, string> = {
  jobs: "One row per job. The main table every tool reads and writes.",
  jd: "Full job description text per job id, kept off the main tab so it stays fast.",
  skills: "Missing skills across jobs worth applying to, ranked by jobs unlocked. Rebuilt by every pipeline run; your status/evidence/date_learned/learning_plan_link are kept.",
  exclusions: "Companies, keywords, titles and locations to skip. Edited from the dashboard; read by the pipeline and Gemini Task.",
  history: "Append-only audit log of changes (status, scores, materials).",
  runs: "One row per pipeline run.",
  govt_jobs: "Government job notices, one row per notice (advertisement). Separate from jobs: deadline-driven, eligibility from the official notification.",
  govt_docs: "Official notice text and the structured criteria read from it, per govt job id.",
  ctc: "CTC estimates from web lookups, one row per company + role family + city. Reused for `ctc.cache_days`; copied into the jobs tab's ctc_* columns. Dashboard only: never used for scoring or materials.",
};

const esc = (s: string) => s.replace(/\|/g, "\\|");

function typeOf(c: ColumnDef): string {
  if (c.enum) return c.enum.map((v) => `\`${v}\``).join(", ");
  return c.numeric ? "number" : "text";
}

export function schemaMarkdown(): string {
  const out = [
    "# Google Sheet schema",
    "",
    "<!-- GENERATED from src/lib/schema.ts by `npm run docs:schema`. Do not edit by hand. -->",
    "",
    "The Sheet is the single source of truth. Rules for every writer (pipeline, dashboard, Gemini Task, Claude in Chrome, you):",
    "",
    "- Find rows by `id` and columns by header **name**, never by position or column letter.",
    "- Append rows; never delete, sort or insert job rows. To drop a job, set `status = excluded` with an `excluded_reason`.",
    "- Columns with listed values accept only those values (they're dropdowns in the Sheet).",
    "- Dates are `YYYY-MM-DD`; timestamps are ISO 8601 UTC. Numbers are written as numbers.",
    "",
    "Tabs: " + Object.keys(TABS).map((t) => `[\`${t}\`](#${t})`).join(" · "),
  ];
  for (const [tab, cols] of Object.entries(TABS) as [keyof typeof TABS, ColumnDef[]][]) {
    out.push("", `## ${tab}`, "", PURPOSE[tab], "", "| Column | Type / allowed values | Meaning |", "|---|---|---|");
    for (const c of cols) out.push(`| \`${c.name}\` | ${esc(typeOf(c))} | ${esc(c.note)} |`);
  }
  return out.join("\n") + "\n";
}
