/**
 * Deterministic truth check for tailored resumes and cover letters.
 *
 * Every claim must trace back to profile/resume.md, experience-bank.md or
 * facts.yaml. Checks (P0 = blocks approval, P1 = review it):
 *  - every bullet cites existing experience-bank entries from the right employer   (P0)
 *  - every number/percentage in a bullet appears in the cited entries               (P0 if nowhere, P1 if elsewhere)
 *  - every technology named appears in the cited entries / the profile              (P0 if nowhere in profile)
 *  - "N years" claims don't exceed computed full-time experience                    (P0)
 *  - leadership verbs ("led", "managed") need support in the entry's ownership line (P0)
 *    ownership verbs ("owned", "architected", "drove") likewise                     (P1)
 *  - headline doesn't claim a seniority no title in facts.yaml has                  (P0)
 *  - skills section lists only skills found in the profile                          (P0)
 * Ideas from career-ops' verify-cv-facts and applyr's cv verify.
 */
import type { ExperienceEntry } from "../experience";
import type { Profile } from "../profile";
import { containsTerm } from "../text";
import type { Tailored, TruthIssue, TruthReport } from "./model";

/** Interchangeable spellings; a claim passes if any alias is in the source. */
const ALIASES: string[][] = [
  ["postgresql", "postgres", "psql"], ["kubernetes", "k8s"], ["javascript", "js"], ["typescript", "ts"],
  ["golang", "go lang"], ["node.js", "nodejs", "node"], ["react", "react.js", "reactjs"], ["next.js", "nextjs"],
  ["amazon web services", "aws"], ["google cloud", "gcp", "google cloud platform"], ["ci/cd", "cicd", "continuous integration"],
  ["rest apis", "rest api", "restful"], ["django rest framework", "drf"], ["machine learning", "ml"],
  ["github actions", "gh actions"], ["sqs", "aws sqs"], ["s3", "aws s3"], ["lambda", "aws lambda"], ["ec2", "aws ec2"],
  ["ecr", "aws ecr"], ["mongodb", "mongo"], ["data structures", "dsa"], ["algorithms", "dsa"], ["c++", "cpp"],
];

/** Technology words worth checking. Generic words ("APIs", "services") are deliberately absent. */
const TECH_TERMS = [
  "python", "java", "golang", "rust", "c++", "c#", ".net", "javascript", "typescript", "kotlin", "swift", "scala", "ruby", "php", "elixir",
  "fastapi", "django", "django rest framework", "flask", "spring", "spring boot", "express", "node.js", "nestjs", "rails", "laravel",
  "react", "next.js", "angular", "vue", "svelte", "redux", "tailwind",
  "postgresql", "mysql", "mongodb", "redis", "cassandra", "dynamodb", "elasticsearch", "opensearch", "clickhouse", "snowflake", "bigquery", "sqlite", "oracle",
  "kafka", "rabbitmq", "celery", "sqs", "sns", "pubsub", "airflow", "spark", "flink", "hadoop", "dbt",
  "aws", "gcp", "azure", "lambda", "s3", "ec2", "ecs", "eks", "ecr", "cloudformation", "terraform", "pulumi", "ansible",
  "docker", "kubernetes", "helm", "istio", "nginx", "linux", "github actions", "jenkins", "gitlab ci", "circleci", "argo cd",
  "grafana", "prometheus", "datadog", "new relic", "sentry", "opentelemetry", "elk",
  "graphql", "grpc", "websockets", "oauth", "jwt", "hmac", "microservices",
  "pytorch", "tensorflow", "scikit-learn", "pandas", "numpy", "langchain", "llm", "rag", "openai",
  "sqlalchemy", "hibernate", "prisma", "pytest", "jest", "selenium", "playwright", "k6", "jmeter",
];

/** Technologies named in a text. "Go" counts only when capitalised (it's also an English word). */
export function techTermsIn(text: string): string[] {
  const found = TECH_TERMS.filter((t) => containsTerm(text, t));
  if (/(^|[^A-Za-z])Go([^A-Za-z]|$)/.test(text)) found.push("go");
  return found;
}

const LEADERSHIP_VERBS = /\b(led|leading|managed|headed|directed|supervised|mentored)\b/i;
const OWNERSHIP_VERBS = /\b(owned|owning|architected|spearheaded|drove|championed|pioneered)\b/i;
const LEADERSHIP_SUPPORT = /\b(led|lead|managed|team of|mentor|supervis|headed)\b/i;
const OWNERSHIP_SUPPORT = /\b(own|owned|end to end|end-to-end|alone|sole|designed|architect|drove|led)\b/i;
const SENIORITY = /\b(senior|sr\.?|staff|principal|lead|manager|head|director|architect)\b/i;

function aliasesOf(term: string): string[] {
  const t = term.toLowerCase();
  return ALIASES.find((g) => g.includes(t)) ?? [t];
}

export function mentions(text: string, term: string): boolean {
  return aliasesOf(term).some((a) => containsTerm(text, a));
}

/** Numeric claims in a sentence, normalised ("1,20,000" -> "120000", "2k" -> "2000"). */
export function numbersIn(text: string): { raw: string; values: string[] }[] {
  const out: { raw: string; values: string[] }[] = [];
  for (const m of text.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(k|K|x|%|\+)?/g)) {
    const digits = m[1].replace(/,/g, "");
    if (!digits || /^0+$/.test(digits)) continue;
    const values = [digits];
    if (m[2] === "k" || m[2] === "K") values.push(String(Number(digits) * 1000));
    out.push({ raw: m[0].trim(), values });
  }
  return out;
}

function numberSupported(values: string[], source: string): boolean {
  const normalized = source.replace(/(\d),(?=\d)/g, "$1");
  return values.some((v) => new RegExp(`(^|[^\\d.])${v.replace(".", "\\.")}([^\\d]|$)`).test(normalized));
}

/** "2+ years", "1.5 yrs" claims anywhere in the text. */
export function yearsClaims(text: string): number[] {
  return [...text.matchAll(/(\d+(?:\.\d+)?)\s*\+?\s*(?:years?|yrs?)\b/gi)].map((m) => Number(m[1]));
}

export interface TruthInput {
  tailored: Tailored;
  profile: Profile;
  bank: ExperienceEntry[];
}

export function truthCheck({ tailored: t, profile, bank }: TruthInput): TruthReport {
  const issues: TruthIssue[] = [];
  const byId = new Map(bank.map((e) => [e.id, e]));
  const allSource = [profile.resume, profile.experienceBank, JSON.stringify(profile.facts)].join("\n");
  const fullTimeYears = profile.totalMonths / 12;
  const add = (severity: TruthIssue["severity"], type: string, where: string, claim: string, detail: string) =>
    issues.push({ severity, type, where, claim, detail });

  const checkBullet = (where: string, text: string, ids: string[], allowedSections: string[]) => {
    const cited = ids.map((id) => byId.get(id.toLowerCase())).filter((e): e is ExperienceEntry => !!e);
    if (!ids.length || cited.length !== ids.length) {
      add("P0", "unsupported_claim", where, text, `cites ${ids.length ? `unknown entries (${ids.filter((i) => !byId.has(i.toLowerCase())).join(", ")})` : "no experience-bank entry"}`);
      return;
    }
    const wrong = cited.filter((e) => !allowedSections.includes(e.section));
    if (wrong.length) add("P0", "wrong_employer", where, text, `cites ${wrong.map((e) => e.id).join(", ")} which belong to a different employer`);
    const src = cited.map((e) => e.text).join("\n");
    for (const n of numbersIn(text)) {
      if (numberSupported(n.values, src)) continue;
      if (numberSupported(n.values, allSource)) add("P1", "metric_from_other_entry", where, n.raw, "number appears in your profile but not in the cited entry");
      else add("P0", "invented_metric", where, n.raw, "number not found anywhere in your profile");
    }
    for (const term of techTermsIn(text)) {
      if (mentions(src, term)) continue;
      if (mentions(allSource, term)) add("P1", "technology_from_other_entry", where, term, "you have used it, but not in the cited entry");
      else add("P0", "invented_technology", where, term, "not found anywhere in your profile");
    }
    const ownership = cited.map((e) => e.ownership).join(" ");
    if (LEADERSHIP_VERBS.test(text) && !LEADERSHIP_SUPPORT.test(ownership)) {
      add("P0", "inflated_ownership", where, text.match(LEADERSHIP_VERBS)![0], `ownership line doesn't support leading/managing: "${ownership}"`);
    } else if (OWNERSHIP_VERBS.test(text) && !OWNERSHIP_SUPPORT.test(ownership)) {
      add("P1", "inflated_ownership", where, text.match(OWNERSHIP_VERBS)![0], `ownership line: "${ownership}"`);
    }
    for (const y of yearsClaims(text)) if (y > fullTimeYears + 0.25) add("P0", "inflated_experience", where, `${y} years`, `you have ${fullTimeYears.toFixed(1)} years full-time`);
  };

  const employerIds = new Set(profile.facts.employment.map((e) => e.id));
  t.experience.forEach((e, i) => {
    if (!employerIds.has(e.employer_id)) {
      add("P0", "unknown_employer", `experience[${i}]`, e.employer_id, "not an employer in facts.yaml");
      return;
    }
    e.bullets.forEach((b, j) => checkBullet(`experience.${e.employer_id}[${j}]`, b.text, b.source_ids, [e.employer_id]));
  });
  t.projects.forEach((p, i) => {
    const entry = byId.get(p.entry_id);
    if (!entry || !["projects", "learned"].includes(entry.section)) {
      add("P0", "unknown_project", `projects[${i}]`, p.entry_id, "not a projects/learned entry in experience-bank.md");
      return;
    }
    p.bullets.forEach((b, j) => checkBullet(`projects.${p.entry_id}[${j}]`, b.text, b.source_ids.length ? b.source_ids : [p.entry_id], ["projects", "learned"]));
  });

  // Summary + headline: numbers and technologies anywhere in the profile; years vs computed tenure.
  for (const [where, text] of [["summary", t.summary], ["headline", t.headline]] as const) {
    for (const y of yearsClaims(text)) if (y > fullTimeYears + 0.25) add("P0", "inflated_experience", where, `${y} years`, `you have ${fullTimeYears.toFixed(1)} years full-time`);
    const withoutYears = text.replace(/(\d+(?:\.\d+)?)\s*\+?\s*(?:years?|yrs?)\b/gi, "");
    for (const n of numbersIn(withoutYears)) if (!numberSupported(n.values, allSource)) add("P0", "invented_metric", where, n.raw, "number not found anywhere in your profile");
    for (const term of techTermsIn(text)) if (!mentions(allSource, term)) add("P0", "invented_technology", where, term, "not found anywhere in your profile");
  }
  const titles = profile.facts.employment.map((e) => e.title).join(" ");
  const seniority = t.headline.match(SENIORITY);
  if (seniority && !SENIORITY.test(titles)) add("P0", "inflated_seniority", "headline", seniority[0], "no title in facts.yaml has this seniority");

  for (const s of t.skills) {
    for (const item of s.items) {
      if (!mentions(allSource, item)) add("P0", "invented_technology", `skills.${s.category}`, item, "not found anywhere in your profile");
    }
  }
  return { pass: !issues.some((i) => i.severity === "P0"), issues };
}

/**
 * Last-resort repair: removes bullets/skills with P0 issues and falls back to
 * the master resume's summary/headline when those fail. Returns a copy.
 */
export function dropFailing(t: Tailored, report: TruthReport, fallback: { summary: string; headline: string }): Tailored {
  const p0 = report.issues.filter((i) => i.severity === "P0");
  const badWhere = new Set(p0.map((i) => i.where));
  const badSkills = new Set(p0.filter((i) => i.where.startsWith("skills.")).map((i) => i.claim.toLowerCase()));
  return {
    ...t,
    headline: badWhere.has("headline") ? fallback.headline : t.headline,
    summary: badWhere.has("summary") ? fallback.summary : t.summary,
    experience: t.experience.map((e) => ({ ...e, bullets: e.bullets.filter((_, j) => !badWhere.has(`experience.${e.employer_id}[${j}]`)) })),
    projects: t.projects
      .filter((_, i) => !badWhere.has(`projects[${i}]`))
      .map((p) => ({ ...p, bullets: p.bullets.filter((_, j) => !badWhere.has(`projects.${p.entry_id}[${j}]`)) })),
    skills: t.skills.map((s) => ({ ...s, items: s.items.filter((i) => !badSkills.has(i.toLowerCase())) })),
  };
}
