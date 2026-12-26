/** Pure helpers for the job page: its URLs, and plain words for what the materials checks store. */
import { plural } from "./format";
import { withParams } from "./filters";
import { humanize, type Tone } from "./status";

// ---------------------------------------------------------------- URLs
export const JOB_TABS = ["overview", "materials", "description", "activity"] as const;
export type JobTab = (typeof JOB_TABS)[number];

export const jobTab = (v: string | undefined): JobTab => (JOB_TABS as readonly string[]).includes(v ?? "") ? (v as JobTab) : "overview";

/** The list the page was opened from. Only the jobs list with its filters: anything else could send the reader off-site. */
export function safeBack(v: string | undefined): string | undefined {
  return v && /^\/jobs(\?|$)/.test(v) ? v : undefined;
}

/** This page on one tab, still knowing which list to go back to. */
export function jobHref(id: string, tab: JobTab, back?: string): string {
  return withParams(`/jobs/${encodeURIComponent(id)}`, { tab: tab === "overview" ? undefined : tab, back });
}

/** Drive "view" link -> embeddable preview URL. */
export function drivePreview(link: string): string | null {
  const id = link.match(/\/d\/([^/]+)/)?.[1] ?? link.match(/[?&]id=([^&]+)/)?.[1];
  return id ? `https://drive.google.com/file/d/${id}/preview` : null;
}

// ---------------------------------------------------------------- score
/** "skills=80 experience=70" -> pairs; anything that isn't a number is left out. */
export function parseBreakdown(s: string): { key: string; value: number }[] {
  return (s ?? "")
    .split(/\s+/)
    .map((kv) => kv.split("="))
    .filter(([k, v]) => k && v && Number.isFinite(Number(v)))
    .map(([key, v]) => ({ key, value: Number(v) }));
}

// ---------------------------------------------------------------- truth check
/** "flagged: 1 P0, 2 P1" -> "1 unsupported claim, 2 claims to double-check". */
export function truthWords(value: string): { label: string; flagged: boolean } | null {
  const v = (value ?? "").trim();
  if (!v) return null;
  const flagged = v.startsWith("flagged");
  const count = (p: string) => Number(v.match(new RegExp(`(\\d+) ${p}`))?.[1] ?? 0);
  const p0 = count("P0");
  const p1 = count("P1");
  const parts = [p0 ? plural(p0, "unsupported claim") : "", p1 ? `${plural(p1, "claim")} to double-check` : ""].filter(Boolean);
  if (parts.length) return { label: parts.join(", "), flagged };
  if (/cover letter/.test(v)) return { label: "The cover letter has an unsupported claim", flagged };
  return { label: flagged ? "Some claims need your review" : "Every claim is supported", flagged };
}

export const SEVERITY: Record<string, { label: string; tone: Tone }> = {
  P0: { label: "Must fix", tone: "danger" },
  P1: { label: "Double-check", tone: "warning" },
  P2: { label: "Polish", tone: "neutral" },
};

const ISSUE_LABELS: Record<string, string> = {
  unsupported_claim: "Not backed by your experience bank",
  wrong_employer: "Belongs to a different employer",
  metric_from_other_entry: "Number comes from another entry",
  invented_metric: "Number isn't in your profile",
  unsupported_number: "Number isn't backed up",
  technology_from_other_entry: "Technology comes from another entry",
  invented_technology: "Technology isn't in your profile",
  inflated_ownership: "Overstates your role",
  inflated_experience: "Overstates your years of experience",
  inflated_seniority: "Overstates your seniority",
  unknown_employer: "Unknown employer",
  unknown_project: "Unknown project",
};

/** What's wrong, in words. The AI reviewer's own notes carry a `review:` prefix. */
export function issueLabel(type: string): string {
  const own = type.replace(/^review:/, "");
  return Object.hasOwn(ISSUE_LABELS, own) ? ISSUE_LABELS[own] : humanize(own) || "Check this";
}

/** An employer's or project's name; an id the profile doesn't know is made readable ("projects.sso-demo" -> "Sso demo"). */
export const sourceName = (id: string, names: ReadonlyMap<string, string>): string => names.get(id) ?? humanize(id.replace(/^(projects|learned)\./, ""));

/** Where it is: "experience.acme[1]" -> "Acme Corp, bullet 2". `names` maps employer and project ids to names. */
export function issueWhere(where: string, names: ReadonlyMap<string, string>): string {
  const skills = where.match(/^skills\.(.+)$/);
  if (skills) return `Skills, ${skills[1]}`;
  const m = where.match(/^(?:experience|projects)\.(.+?)(?:\[(\d+)\]|\.(\d+))?$/);
  if (m) {
    const n = m[2] ?? m[3];
    return `${sourceName(m[1], names)}${n === undefined ? "" : `, bullet ${Number(n) + 1}`}`;
  }
  return humanize(where.replace(/\[\d+\]$/, ""));
}

// ---------------------------------------------------------------- ATS checks
const ATS_LABELS: Record<string, [ok: string, failed: string]> = {
  "page limit": ["Fits the page limit", "Longer than the page limit"],
  "email is real text": ["Email can be read as text", "Email can't be read as text"],
  "phone is real text": ["Phone number can be read as text", "Phone number can't be read as text"],
  "no broken characters": ["No broken characters", "Some characters are broken"],
  "name at the top": ["Your name is at the top", "Your name isn't at the top"],
  "reading order": ["Sections read in the right order", "Sections read in the wrong order"],
};

export function atsLabel(name: string, ok: boolean): string {
  if (Object.hasOwn(ATS_LABELS, name)) return ATS_LABELS[name][ok ? 0 : 1];
  const h = name.match(/^heading "(.+)"$/);
  if (h) return `${humanize(h[1].toLowerCase())} heading ${ok ? "found" : "missing"}`;
  return humanize(name);
}

/** Master resume Markdown -> the same plain shape as docToText(), so the diff shows content changes only. */
export function plainMaster(md: string): string {
  return md
    .split("\n")
    .map((l) => (/^##\s/.test(l) ? l.replace(/^#+\s*/, "").toUpperCase() : l.replace(/^#+\s*/, "")))
    .join("\n")
    .replace(/\*\*/g, "")
    .replace(/\n{3,}/g, "\n\n");
}
