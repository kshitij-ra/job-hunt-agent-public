/**
 * The dashboard's editable settings: which config.yaml values the Settings
 * page shows, and how a submitted form becomes a new config.yaml.
 *
 * Pure (no I/O) so it can be unit-tested. Edits go through the `yaml`
 * Document API so the file's comments and layout survive, and the result is
 * validated against the same ConfigSchema the pipeline uses before anything is
 * saved (settings-store.ts does the saving).
 */
import { isMap, isScalar, isSeq, parse, parseDocument, type Document } from "yaml";
import { ACCENT_NAMES } from "./materials/html";
import { ConfigSchema, type Config } from "./config";

export type FieldKind = "bool" | "int" | "number" | "count" | "list" | "enum";

export interface SettingField {
  path: string[];
  label: string;
  help?: string;
  kind: FieldKind;
  min?: number;
  max?: number;
  /** enum choices */
  options?: readonly (string | number)[];
  /** count: the value used when switched on from 0 */
  onDefault?: number;
}

export interface SettingGroup {
  id: string;
  title: string;
  intro?: string;
  fields: SettingField[];
}

export const SETTING_GROUPS: SettingGroup[] = [
  {
    id: "automatic",
    title: "Automatic work in the daily run",
    intro: "Each switch controls what the daily run does by itself. Buttons on a job's page still work when a switch is off.",
    fields: [
      { path: ["materials", "max_per_run"], label: "Resumes, cover letters and screening answers", help: "For shortlisted jobs at or above the apply threshold, best first. About 5 Claude calls per job.", kind: "count", min: 0, max: 50, onDefault: 5 },
      { path: ["materials", "max_learning_plans_per_run"], label: "Detailed learning plans", help: "Steps, resources, a mini-project and interview questions per missing skill (one Claude call each). When off, prep-first jobs still get a short list of skills to learn.", kind: "count", min: 0, max: 20, onDefault: 3 },
      { path: ["ctc", "enabled"], label: "CTC (salary) on job pages", help: "Posted salaries are always read when this is on.", kind: "bool" },
      { path: ["ctc", "max_lookups_per_run"], label: "CTC web lookups", help: "Estimates for strong matches with no posted salary (one Claude call with web search each).", kind: "count", min: 0, max: 50, onDefault: 5 },
      { path: ["govt", "enabled"], label: "Government jobs", help: "Official notices, eligibility checks and application kits.", kind: "bool" },
      { path: ["scoring", "max_llm_jobs_per_run"], label: "Jobs scored per run", help: "Best pre-rank first. About 17 seconds of Actions time each.", kind: "int", min: 1, max: 500 },
    ],
  },
  {
    id: "thresholds",
    title: "Scores and thresholds",
    fields: [
      { path: ["scoring", "apply_threshold"], label: "Apply threshold", help: "Score at or above this: ready to apply (and gets materials when they're on).", kind: "int", min: 0, max: 100 },
      { path: ["scoring", "shortlist_threshold"], label: "Shortlist threshold", help: "Score at or above this: shortlisted. Must not be above the apply threshold.", kind: "int", min: 0, max: 100 },
      { path: ["scoring", "min_prerank"], label: "Minimum pre-rank to score", help: "0 to 1. Jobs whose keyword pre-rank is below this are never sent to Claude.", kind: "number", min: 0, max: 1 },
      { path: ["preferences", "min_ctc_lpa"], label: "Minimum CTC (LPA)", help: "Jobs whose CTC tops out below this are flagged. Never changes a score.", kind: "number", min: 0, max: 500 },
      { path: ["preferences", "expected_ctc_lpa"], label: "Expected CTC (LPA)", kind: "number", min: 0, max: 500 },
      { path: ["follow_up", "days"], label: "Follow up after (days)", kind: "int", min: 1, max: 60 },
    ],
  },
  {
    id: "search",
    title: "What to search for",
    intro: "One item per line.",
    fields: [
      { path: ["search", "title_keywords"], label: "Title keywords", help: "A job is kept only if its title contains one of these.", kind: "list" },
      { path: ["search", "title_exclude"], label: "Excluded title words", help: "A job is dropped if its title contains one of these.", kind: "list" },
      { path: ["search", "terms"], label: "Search terms", help: "What keyword sources (LinkedIn, Indeed, Naukri, job sites) search for. Each term costs pages and minutes.", kind: "list" },
      { path: ["search", "locations"], label: "Locations", kind: "list" },
      { path: ["search", "remote_ok"], label: "Remote jobs", kind: "bool" },
      { path: ["search", "max_years_required"], label: "Max years of experience asked", kind: "int", min: 0, max: 30 },
      { path: ["search", "max_age_days"], label: "Max posting age (days)", kind: "int", min: 1, max: 365 },
    ],
  },
  {
    id: "resume",
    title: "Resume look",
    fields: [
      { path: ["materials", "template"], label: "Template", kind: "enum", options: ["hybrid", "campus", "classic"] },
      { path: ["materials", "accent"], label: "Accent colour (hybrid)", kind: "enum", options: ACCENT_NAMES },
      { path: ["materials", "max_pages"], label: "Pages", kind: "enum", options: [1, 2] },
    ],
  },
];

/** Form field names. Checkboxes send nothing when unticked, so each bool/count also sends a `seen:` marker. */
export const fieldName = (path: string[]) => `f:${path.join(".")}`;
export const onName = (path: string[]) => `on:${path.join(".")}`;
export const seenName = (path: string[]) => `seen:${path.join(".")}`;
export const SOURCE_PREFIX = "sources";

export class SettingsError extends Error {}

export interface SettingChange {
  label: string;
  from: string;
  to: string;
}

/** The value at a path in the parsed config (for showing the form). */
export function valueAt(cfg: unknown, path: string[]): unknown {
  return path.reduce<any>((o, k) => (o == null ? undefined : o[k]), cfg);
}

/** Source names in the file, in file order, with their enabled flag. */
export function sourceList(cfg: Config): { name: string; enabled: boolean; days: string }[] {
  return Object.entries(cfg.sources ?? {}).map(([name, s]: [string, any]) => ({
    name,
    enabled: s?.enabled === true,
    days: Array.isArray(s?.days) ? s.days.join(", ") : String(s?.days ?? "daily"),
  }));
}

const show = (v: unknown) => (Array.isArray(v) ? `${v.length} item(s)` : v === null || v === undefined || v === "" ? "—" : String(v));

function parseNumber(raw: string, f: SettingField, int: boolean): number {
  const n = Number(raw);
  if (raw === "" || !Number.isFinite(n)) throw new SettingsError(`${f.label}: enter a number`);
  if (int && !Number.isInteger(n)) throw new SettingsError(`${f.label}: enter a whole number`);
  if (f.min !== undefined && n < f.min) throw new SettingsError(`${f.label}: must be at least ${f.min}`);
  if (f.max !== undefined && n > f.max) throw new SettingsError(`${f.label}: must be at most ${f.max}`);
  return n;
}

/** The new value a field asks for, or undefined when the form didn't include it. */
function wanted(f: SettingField, form: Record<string, string | undefined>): unknown {
  const raw = form[fieldName(f.path)];
  switch (f.kind) {
    case "bool":
      return form[seenName(f.path)] === undefined ? undefined : form[fieldName(f.path)] === "on";
    case "count": {
      if (form[seenName(f.path)] === undefined) return undefined;
      if (form[onName(f.path)] !== "on") return 0;
      const n = raw === undefined || raw === "" ? 0 : parseNumber(raw, f, true);
      return n > 0 ? n : f.onDefault ?? 1;
    }
    case "int":
    case "number":
      if (raw === undefined) return undefined;
      // An empty CTC preference means "no preference".
      if (raw.trim() === "" && f.path[0] === "preferences") return null;
      return parseNumber(raw.trim(), f, f.kind === "int");
    case "list":
      if (raw === undefined) return undefined;
      return [...new Set(raw.split(/\r?\n/).map((s) => s.trim()).filter(Boolean))];
    case "enum": {
      if (raw === undefined) return undefined;
      const opt = f.options?.find((o) => String(o) === raw);
      if (opt === undefined) throw new SettingsError(`${f.label}: pick one of ${f.options?.join(", ")}`);
      return opt;
    }
  }
}

/*
 * Saving edits the text in place rather than re-serialising the document, so
 * the hand-aligned source table, inline comments and blank lines stay exactly
 * as written. Each edit replaces a character range of the original text.
 */
interface TextEdit {
  start: number;
  end: number;
  text: string;
}

/** A YAML scalar as it should be written: plain when that reads back the same, else quoted. */
export function yamlScalar(v: unknown): string {
  if (v === null || v === undefined) return "null";
  if (typeof v !== "string") return String(v);
  const plainOk = /^[A-Za-z][\w .\/&+()'-]*$/.test(v) && !/\s$/.test(v) && !/ #/.test(v) && !/^(true|false|yes|no|on|off|null|y|n)$/i.test(v);
  return plainOk && parse(v) === v ? v : JSON.stringify(v);
}

const lineStart = (src: string, i: number) => src.lastIndexOf("\n", i - 1) + 1;
const lineEnd = (src: string, i: number) => {
  const n = src.indexOf("\n", i);
  return n === -1 ? src.length : n + 1;
};

function scalarEdit(doc: Document, path: string[], value: unknown, label: string): TextEdit {
  const node = doc.getIn(path, true);
  if (!isScalar(node) || !node.range) throw new SettingsError(`${label}: add ${path.join(".")} to config.yaml before editing it here`);
  return { start: node.range[0], end: node.range[1], text: yamlScalar(value) };
}

/**
 * Edits a list in place: lines of removed items are deleted, new items are
 * added after the last item, kept items (and the comments between them) are
 * untouched. Flow lists ([a, b]) and empty lists are rewritten as flow lists.
 */
function listEdits(src: string, doc: Document, path: string[], values: string[], label: string): TextEdit[] {
  const node = doc.getIn(path, true);
  if (!isSeq(node) || !node.range) throw new SettingsError(`${label}: add ${path.join(".")} to config.yaml before editing it here`);
  const flow = (node as any).flow || !node.items.length;
  if (flow) return [{ start: node.range[0], end: node.range[1], text: `[${values.map(yamlScalar).join(", ")}]` }];
  const keep = new Set(values);
  const edits: TextEdit[] = [];
  const have = new Set<string>();
  for (const it of node.items) {
    if (!isScalar(it) || !it.range) continue;
    const v = String(it.value);
    if (keep.has(v) && !have.has(v)) have.add(v);
    else edits.push({ start: lineStart(src, it.range[0]), end: lineEnd(src, it.range[0]), text: "" });
  }
  const added = values.filter((v) => !have.has(v));
  if (added.length) {
    const last = node.items[node.items.length - 1] as any;
    const first = node.items[0] as any;
    const ls = lineStart(src, first.range[0]);
    const indent = src.slice(ls, src.indexOf("-", ls));
    const at = lineEnd(src, last.range[0]);
    edits.push({ start: at, end: at, text: added.map((v) => `${indent}- ${yamlScalar(v)}\n`).join("") });
  }
  return edits;
}

function applyEdits(src: string, edits: TextEdit[]): string {
  let out = src;
  // Back to front, so earlier offsets stay valid. Same-start edits: deletions before the insertion.
  for (const e of [...edits].sort((a, b) => b.start - a.start || b.end - a.end)) out = out.slice(0, e.start) + e.text + out.slice(e.end);
  return out;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Applies a submitted Settings form to config.yaml text.
 * Returns the new text and a list of changes (empty when nothing changed).
 * Throws SettingsError with a readable message when a value is invalid.
 */
export function applySettings(text: string, form: Record<string, string | undefined>): { text: string; changes: SettingChange[] } {
  // Work on LF text (the yaml parser keeps \r inside comments); restore CRLF at the end.
  const crlf = text.includes("\r\n");
  const src = text.replace(/\r\n/g, "\n");
  const doc = parseDocument(src);
  if (doc.errors.length) throw new SettingsError(`config.yaml doesn't parse: ${doc.errors[0].message}`);
  // Compare against the parsed config, defaults filled in, so an untouched
  // field that's absent from the file doesn't count as a change.
  const parsed = ConfigSchema.safeParse(doc.toJS());
  const before = parsed.success ? parsed.data : doc.toJS();
  const changes: SettingChange[] = [];
  const edits: TextEdit[] = [];

  for (const g of SETTING_GROUPS) {
    for (const f of g.fields) {
      const next = wanted(f, form);
      if (next === undefined) continue;
      const cur = valueAt(before, f.path);
      if (same(cur, next)) continue;
      if (f.kind === "list") edits.push(...listEdits(src, doc, f.path, next as string[], f.label));
      else edits.push(scalarEdit(doc, f.path, next, f.label));
      changes.push({ label: f.label, from: show(cur), to: show(next) });
    }
  }

  // Job sources: one switch each, only for sources already in the file.
  const sources = doc.getIn([SOURCE_PREFIX], true);
  if (isMap(sources)) {
    for (const item of sources.items) {
      const name = isScalar(item.key) ? String(item.key.value) : "";
      if (!name || form[seenName([SOURCE_PREFIX, name])] === undefined) continue;
      const next = form[fieldName([SOURCE_PREFIX, name])] === "on";
      const cur = valueAt(before, [SOURCE_PREFIX, name, "enabled"]) === true;
      if (cur === next) continue;
      edits.push(scalarEdit(doc, [SOURCE_PREFIX, name, "enabled"], next, `Source ${name}`));
      changes.push({ label: `Source ${name}`, from: cur ? "on" : "off", to: next ? "on" : "off" });
    }
  }

  const lf = applyEdits(src, edits);
  const out = crlf ? lf.replace(/\n/g, "\r\n") : lf;
  const reparsed = parseDocument(lf);
  if (reparsed.errors.length) throw new SettingsError(`Not saved: the edit would break config.yaml (${reparsed.errors[0].message})`);
  const result = ConfigSchema.safeParse(reparsed.toJS());
  if (!result.success) {
    const i = result.error.issues[0];
    throw new SettingsError(`Not saved: ${i.path.join(".") || "config"}: ${i.message}`);
  }
  if (result.data.scoring.shortlist_threshold > result.data.scoring.apply_threshold) {
    throw new SettingsError("Not saved: the shortlist threshold can't be above the apply threshold");
  }
  return { text: out, changes };
}

/** One-line commit message for a set of changes. */
export function commitMessage(changes: SettingChange[], user: string): string {
  const head = changes.length === 1 ? `Settings: ${changes[0].label} ${changes[0].from} → ${changes[0].to}` : `Settings: ${changes.length} changes`;
  const body = changes.map((c) => `- ${c.label}: ${c.from} → ${c.to}`).join("\n");
  return `${head}\n\n${body}\n\nSaved from the dashboard by ${user}.`;
}
