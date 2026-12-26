/**
 * Display labels for the enums that aren't statuses.
 * Pure. Each map is checked against its list in schema.ts (at compile time with
 * `satisfies`, and in `test/ui.test.ts`), so a new enum value can't ship unlabelled.
 */
import type { CONFIDENCE, FOUND_BY, GOVT_DOC_STATUS, GOVT_LEVELS, GOVT_ROLE_CATEGORIES, GOVT_SOURCES, REMOTE, SOURCES } from "../schema";
import { humanize } from "./status";

type Source = (typeof SOURCES)[number] | (typeof GOVT_SOURCES)[number];

export const SOURCE_LABELS = {
  greenhouse: "Greenhouse",
  lever: "Lever",
  ashby: "Ashby",
  adzuna: "Adzuna",
  careers_page: "Careers page",
  manual: "Added by you",
  gemini_web: "Gemini",
  gemini: "Gemini",
  workable: "Workable",
  smartrecruiters: "SmartRecruiters",
  recruitee: "Recruitee",
  breezy: "Breezy",
  himalayas: "Himalayas",
  remotive: "Remotive",
  jobicy: "Jobicy",
  remoteok: "Remote OK",
  weworkremotely: "We Work Remotely",
  workingnomads: "Working Nomads",
  nodesk: "NoDesk",
  jooble: "Jooble",
  indianapi: "IndianAPI",
  jobspy_linkedin: "LinkedIn",
  jobspy_indeed: "Indeed",
  jobspy_naukri: "Naukri",
  jobspy_glassdoor: "Glassdoor",
  jobspy_google: "Google Jobs",
  instahyre: "Instahyre",
  cutshort: "Cutshort",
  foundit: "Foundit",
  internshala: "Internshala",
  yc: "Y Combinator",
  arcdev: "Arc.dev",
  builtin: "Built In",
  wellfound: "Wellfound",
  // government jobs
  freejobalert: "FreeJobAlert",
  official: "Official page",
} satisfies Record<Source, string>;

export const FOUND_BY_LABELS = { pipeline: "Daily run", claude: "Claude", gemini: "Gemini", manual: "You" } satisfies Record<(typeof FOUND_BY)[number], string>;

export const REMOTE_LABELS = { remote: "Remote", hybrid: "Hybrid", onsite: "On-site", unknown: "" } satisfies Record<(typeof REMOTE)[number], string>;

export const CONFIDENCE_LABELS = { high: "High confidence", medium: "Medium confidence", low: "Low confidence" } satisfies Record<(typeof CONFIDENCE)[number], string>;

/** The five scoring dimensions (config.yaml `scoring.weights`, rubric.md). */
export const DIMENSION_LABELS = {
  skills: "Skills",
  experience: "Experience",
  role_fit: "Role fit",
  location_comp: "Location and pay",
  growth: "Growth",
} satisfies Record<string, string>;

export const LEVEL_LABELS = {
  central: "Central",
  state: "State",
  psu: "PSU",
  bank: "Bank",
  defence: "Defence",
  research: "Research",
  university: "University",
  local: "Local body",
  other: "Other",
} satisfies Record<(typeof GOVT_LEVELS)[number], string>;

export const CATEGORY_LABELS = {
  it_software: "IT and software",
  engineering: "Engineering",
  research_scientist: "Research and science",
  banking_finance: "Banking and finance",
  general_admin: "General administration",
  teaching: "Teaching",
  medical: "Medical",
  police_defence: "Police and defence",
  other: "Other",
} satisfies Record<(typeof GOVT_ROLE_CATEGORIES)[number], string>;

/** How well the official notice could be read (govt_jobs.doc_status). */
export const DOC_STATUS_LABELS = {
  fetched: "Official notice read",
  scanned: "Scanned notice (quotes unchecked)",
  mirror: "Mirror copy (verify on the official site)",
  unreachable: "Notice unreachable",
  no_link: "No official notice link",
  pending: "Notice not read yet",
} satisfies Record<(typeof GOVT_DOC_STATUS)[number], string>;

const lookup = (map: Record<string, string>, value: string | null | undefined): string => {
  const v = (value ?? "").trim();
  return Object.hasOwn(map, v) ? map[v] : humanize(v);
};

export const sourceLabel = (v: string | null | undefined) => lookup(SOURCE_LABELS, v);
export const foundByLabel = (v: string | null | undefined) => lookup(FOUND_BY_LABELS, v);
/** "" for `unknown`: omit the work mode rather than print it. */
export const remoteLabel = (v: string | null | undefined) => lookup(REMOTE_LABELS, v);
export const confidenceLabel = (v: string | null | undefined) => lookup(CONFIDENCE_LABELS, v);
export const dimensionLabel = (v: string | null | undefined) => lookup(DIMENSION_LABELS, v);
export const levelLabel = (v: string | null | undefined) => lookup(LEVEL_LABELS, v);
export const categoryLabel = (v: string | null | undefined) => lookup(CATEGORY_LABELS, v);
export const docStatusLabel = (v: string | null | undefined) => lookup(DOC_STATUS_LABELS, v);

/**
 * Who made a change, from `history.actor`: `dashboard:*` is the owner at the
 * dashboard, `claude-chrome` the apply agent, `pipeline` the daily run.
 */
export function actorLabel(actor: string | null | undefined): string {
  const a = (actor ?? "").trim();
  if (a === "pipeline") return "Daily run";
  if (a === "claude-chrome") return "Apply agent";
  if (a === "claude") return "Claude";
  if (a === "gemini") return "Gemini";
  if (a === "manual" || a === "dashboard" || a.startsWith("dashboard:")) return "You";
  return humanize(a) || "Unknown";
}
