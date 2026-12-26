/**
 * Loads and validates config/config.yaml and config/companies.yaml.
 *
 * Every object schema is `.strict()`, so an unknown or misspelled key fails
 * loudly instead of being silently ignored (a pitfall several other job-search
 * projects hit).
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { z } from "zod";
import { ACCENT_NAMES } from "./materials/html";
import { REPO_ROOT } from "./paths";
import { FJA_STATES, SEARCH_SOURCES } from "./schema";

const SearchSchema = z
  .object({
    title_keywords: z.array(z.string()).min(1),
    title_exclude: z.array(z.string()).default([]),
    locations: z.array(z.string()).default([]),
    remote_ok: z.boolean().default(true),
    remote_regions: z.array(z.string()).default([]),
    max_years_required: z.number().default(99),
    // Jobs asking for more than this (up to max_years_required) are a stretch:
    // kept only at scoring.stretch_threshold or above.
    comfortable_years: z.number().default(99),
    max_age_days: z.number().default(60),
    exclude_companies: z.array(z.string()).default([]),
    exclude_keywords: z.array(z.string()).default([]),
    // What keyword sources (sources: below) search for: each term x each place.
    // Separate from title_keywords, which filters titles after fetching.
    terms: z.array(z.string().min(1)).default([]),
    query_locations: z.array(z.string().min(1)).default([]),
  })
  .strict();

const AdzunaSchema = z
  .object({
    country: z.string().default("in"),
    queries: z.array(z.string()).default([]),
    where: z.string().default(""),
    results_per_query: z.number().default(50),
    max_days_old: z.number().default(14),
  })
  .strict();

export const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export type Weekday = (typeof WEEKDAYS)[number];

/** One keyword source's schedule and limits (config.yaml `sources:`). */
export const SourceConfigSchema = z
  .object({
    enabled: z.boolean().default(false),
    // "daily", or the weekdays (IST) to run on.
    days: z.union([z.literal("daily"), z.array(z.enum(WEEKDAYS)).min(1)]).default("daily"),
    // Requests allowed per calendar month (IST), counted from runs.source_calls.
    monthly_cap: z.number().int().positive().optional(),
    max_pages: z.number().int().positive().default(1),
    // Jobs to ask for per term x location, where the source takes a count (JobSpy). Default: max_pages pages.
    results_wanted: z.number().int().positive().optional(),
    // Random pause between requests, in ms.
    delay_ms: z
      .tuple([z.number().int().nonnegative(), z.number().int().nonnegative()])
      .refine(([a, b]) => a <= b, { message: "delay_ms must be [min, max] with min <= max" })
      .default([2000, 5000]),
    time_budget_s: z.number().positive().default(120),
  })
  .strict();
export type SourceConfig = z.infer<typeof SourceConfigSchema>;

export const WEIGHT_KEYS = ["skills", "experience", "role_fit", "location_comp", "growth"] as const;
export type WeightKey = (typeof WEIGHT_KEYS)[number];

const ScoringSchema = z
  .object({
    apply_threshold: z.number().default(75),
    shortlist_threshold: z.number().default(60),
    // The bar for jobs that ask for more than search.comfortable_years.
    stretch_threshold: z.number().default(0),
    max_llm_jobs_per_run: z.number().default(40),
    min_prerank: z.number().default(0.05),
    weights: z
      .object({
        skills: z.number(),
        experience: z.number(),
        role_fit: z.number(),
        location_comp: z.number(),
        growth: z.number(),
      })
      .strict()
      .refine((w) => Math.abs(Object.values(w).reduce((a, b) => a + b, 0) - 1) < 0.001, {
        message: "scoring.weights must add up to 1.0",
      }),
    rubric_version: z.string(),
    // Claude Code model for scoring only (materials keep CLAUDE_CODE_MODEL). Empty = CLAUDE_CODE_MODEL.
    model: z.string().default(""),
    // Claude Code effort for scoring only. Unset = CLAUDE_CODE_EFFORT (medium).
    effort: z.enum(["low", "medium", "high"]).optional(),
  })
  .strict();

const PreferencesSchema = z
  .object({
    min_ctc_lpa: z.number().nullable().default(null),
    expected_ctc_lpa: z.number().nullable().default(null),
    work_modes: z.array(z.enum(["remote", "hybrid", "onsite"])).default(["remote", "hybrid", "onsite"]),
    onsite_cities: z.array(z.string()).default([]),
    open_to_relocation: z.array(z.string()).default([]),
    // true: the two lists above are a ranking, and any other city is still acceptable
    // (it only scores lower on location_comp, never makes the candidate ineligible).
    other_cities_ok: z.boolean().default(false),
  })
  .strict();

/**
 * CTC: posted salaries are parsed by code; jobs
 * worth applying to without one get a web lookup, cached in the ctc tab. The
 * "below target" flag uses preferences.min_ctc_lpa.
 */
const CtcSchema = z
  .object({
    enabled: z.boolean().default(true),
    // Web lookups (one Claude call each) per run; cache hits don't count.
    max_lookups_per_run: z.number().int().nonnegative().default(5),
    // A ctc tab entry is reused for this many days.
    cache_days: z.number().int().positive().default(90),
    // Fixed USD -> INR rate for salaries posted in dollars (flagged as converted).
    usd_inr: z.number().positive().default(88),
  })
  .strict();
const CTC_DEFAULTS = { enabled: true, max_lookups_per_run: 5, cache_days: 90, usd_inr: 88 };

/** Display settings for the dashboard. Never used by the pipeline. */
const DashboardSchema = z
  .object({
    // IANA time zone for every date and time the dashboard shows (relative times, "closes in N days").
    timezone: z
      .string()
      .refine(
        (tz) => {
          try {
            new Intl.DateTimeFormat("en", { timeZone: tz });
            return true;
          } catch {
            return false;
          }
        },
        { message: "not a time zone name (use one like Asia/Kolkata)" },
      )
      .default("Asia/Kolkata"),
  })
  .strict();
const DASHBOARD_DEFAULTS = { timezone: "Asia/Kolkata" };

export const ConfigSchema = z
  .object({
    search: SearchSchema,
    adzuna: AdzunaSchema,
    sources: z.partialRecord(z.enum(SEARCH_SOURCES), SourceConfigSchema).default({}),
    scoring: ScoringSchema,
    preferences: PreferencesSchema,
    materials: z
      .object({
        max_per_run: z.number().default(5),
        max_learning_plans_per_run: z.number().default(3),
        max_pages: z.union([z.literal(1), z.literal(2)]).default(1),
        template: z.enum(["classic", "campus", "hybrid"]).default("classic"),
        // Accent colour for the hybrid template (one of the tested colours).
        accent: z.enum(ACCENT_NAMES).default("navy"),
      })
      .strict(),
    follow_up: z.object({ days: z.number().default(7), max_follow_ups: z.number().default(2) }).strict(),
    apply: z.object({ max_active_per_company: z.number().default(2) }).strict(),
    ctc: CtcSchema.default(CTC_DEFAULTS),
    dashboard: DashboardSchema.default(DASHBOARD_DEFAULTS),
    govt: z
      .object({
        enabled: z.boolean().default(false),
        sources: z.object({ official: z.boolean().default(true), freejobalert: z.boolean().default(false) }).strict().default({ official: true, freejobalert: false }),
        // FreeJobAlert list pages read as an index; `states` keeps only those states' sections and rows.
        freejobalert_pages: z.array(z.object({ url: z.string().url(), states: z.array(z.enum(FJA_STATES)).optional() }).strict()).default([]),
        strong_keywords: z.array(z.string()).default([]),
        title_keywords: z.array(z.string()).default([]),
        title_exclude: z.array(z.string()).default([]),
        max_listings_per_run: z.number().default(40),
        max_checks_per_run: z.number().default(15),
        max_doc_attempts: z.number().default(3),
        shortlist_min_relevance: z.number().default(60),
        kits_per_run: z.number().default(5),
      })
      .strict()
      .default({ enabled: false, sources: { official: true, freejobalert: false }, freejobalert_pages: [], strong_keywords: [], title_keywords: [], title_exclude: [], max_listings_per_run: 40, max_checks_per_run: 15, max_doc_attempts: 3, shortlist_min_relevance: 60, kits_per_run: 5 }),
  })
  .strict();
export type Config = z.infer<typeof ConfigSchema>;

export const ATS_TYPES = ["greenhouse", "lever", "ashby", "workable", "smartrecruiters", "recruitee", "breezy", "careers_page"] as const;
export type BoardAts = (typeof ATS_TYPES)[number];

const CompanySchema = z
  .object({
    name: z.string().min(1),
    ats: z.enum(ATS_TYPES),
    token: z.string().optional(),
    careers_url: z.string().url().optional(),
  })
  .strict()
  .refine((c) => (c.ats === "careers_page" ? !!c.careers_url : !!c.token), {
    message: "every ATS except careers_page needs `token`; careers_page needs `careers_url`",
  });
export type Company = z.infer<typeof CompanySchema>;

const CompaniesFileSchema = z.object({ companies: z.array(CompanySchema) }).strict();

/** Parses YAML and validates it, printing a readable error that names the file. */
export function loadYaml<T>(file: string, schema: z.ZodType<T>): T {
  const raw = parse(readFileSync(file, "utf8"));
  const result = schema.safeParse(raw);
  if (!result.success) {
    const issues = result.error.issues.map((i) => `  - ${i.path.join(".") || "(root)"}: ${i.message}`).join("\n");
    throw new Error(`Invalid ${file}:\n${issues}`);
  }
  return result.data;
}

export function loadConfig(dir = join(REPO_ROOT, "config")): Config {
  return loadYaml(join(dir, "config.yaml"), ConfigSchema);
}

export function loadCompanies(dir = join(REPO_ROOT, "config")): Company[] {
  return loadYaml(join(dir, "companies.yaml"), CompaniesFileSchema).companies;
}

const GovtSourcesSchema = z
  .object({
    sources: z.array(z.object({ name: z.string().min(1), url: z.string().url(), level: z.string().default("other") }).strict()).default([]),
  })
  .strict();

/** config/govt-sources.yaml: official recruitment pages to watch (empty if the file is missing). */
export function loadGovtSources(dir = join(REPO_ROOT, "config")): z.infer<typeof GovtSourcesSchema>["sources"] {
  if (!existsSync(join(dir, "govt-sources.yaml"))) return [];
  return loadYaml(join(dir, "govt-sources.yaml"), GovtSourcesSchema).sources;
}
