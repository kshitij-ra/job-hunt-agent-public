/**
 * The Markdown instructions other agents follow must match the code's schema,
 * otherwise Gemini Task / Claude would write values the pipeline rejects.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { colLetter } from "../src/lib/sheets";
import { loadConfig } from "../src/lib/config";
import { CONFIDENCE, ELIGIBILITY, EXCLUSION_COLUMNS, FOUND_BY, GOVT_DOC_STATUS, GOVT_SOURCES, GOVT_STATUSES, JD_QUALITY, LIVENESS, MATERIALS_STATUS, REMOTE, SOURCES, STATUSES, TABS } from "../src/lib/schema";

// Git on Windows may check files out with CRLF; compare as LF.
const read = (p: string) => readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const doc = read(join(__dirname, "..", "search-instructions.md"));
const allColumns = new Set(Object.values(TABS).flatMap((cols) => cols.map((c) => c.name)));

describe("search-instructions.md", () => {
  it("lists exactly the schema's allowed values", () => {
    const lists: [string, readonly string[]][] = [
      ["status", STATUSES], ["remote", REMOTE], ["eligibility", ELIGIBILITY], ["confidence", CONFIDENCE],
      ["jd_quality", JD_QUALITY], ["found_by", FOUND_BY], ["materials_status", MATERIALS_STATUS], ["liveness", LIVENESS],
    ];
    for (const [name, values] of lists) {
      const line = doc.match(new RegExp(`^- \\*\\*${name}:\\*\\* (.+(?:\\n  .+)*)`, "m"));
      expect(line, `allowed-values line for ${name}`).not.toBeNull();
      expect(line![1].split(/,\s*/).map((s) => s.trim())).toEqual([...values]);
    }
  });
  it("only refers to columns that exist", () => {
    const tableCols = [...doc.matchAll(/^\| ([a-z_, ]+) \|/gm)].flatMap((m) => m[1].split(/,\s*/)).filter((c) => c !== "column");
    const inlineCols = [...doc.matchAll(/`([a-z]+(?:_[a-z]+)+)`/g)].map((m) => m[1]);
    const ignore = new Set(["title_keywords", "title_exclude", "remote_regions", "max_age_days", "max_years_required", "gemini_web", "careers_page", "prep_first", "ready_to_apply", "needs_me", "quick_learn", "field", "status"]);
    for (const c of [...tableCols, ...inlineCols]) if (!ignore.has(c)) expect(allColumns.has(c), c).toBe(true);
  });
});

describe("prompts/", () => {
  const exclusionTypes = EXCLUSION_COLUMNS.find((c) => c.name === "type")!.enum!;
  const values = new Set<string>([...STATUSES, ...FOUND_BY, ...JD_QUALITY, ...LIVENESS, ...MATERIALS_STATUS, ...CONFIDENCE, ...SOURCES, ...GOVT_STATUSES, ...GOVT_SOURCES, ...GOVT_DOC_STATUS, ...exclusionTypes]);
  // Config keys the govt prompts point Gemini at (in the synced "Search config" doc).
  const configKeys = new Set(["govt", ...Object.keys(loadConfig().govt)]);
  for (const file of ["gemini-task-search.md", "claude-chrome-apply.md", "gemini-task-govt.md", "claude-chrome-govt-apply.md"]) {
    it(`${file} only names real columns, tabs and values`, () => {
      const text = readFileSync(join(__dirname, "..", "prompts", file), "utf8");
      const tabs = new Set(Object.keys(TABS));
      for (const [, tok] of text.matchAll(/`([a-z]+(?:_[a-z]+)*)(?: = [a-z_]+)?`/g)) {
        expect(allColumns.has(tok) || tabs.has(tok) || values.has(tok) || configKeys.has(tok), tok).toBe(true);
      }
      for (const [, col, val] of text.matchAll(/`([a-z_]+) = ([a-z_]+)`/g)) {
        expect(allColumns.has(col), col).toBe(true);
        expect(values.has(val), `${col} = ${val}`).toBe(true);
      }
    });
  }
});

describe("sheet helpers", () => {
  it("column letters", () => {
    expect([0, 25, 26, 51, 52, 701, 702].map(colLetter)).toEqual(["A", "Z", "AA", "AZ", "BA", "ZZ", "AAA"]);
  });
});

describe(".env.example", () => {
  const root = join(__dirname, "..");
  const example = new Set([...readFileSync(join(root, ".env.example"), "utf8").matchAll(/^([A-Z][A-Z0-9_]*)=/gm)].map((m) => m[1]));
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : []));
  // Set by the platform, not by you.
  const platform = new Set(["VERCEL", "REPO_ROOT", "NODE_ENV", "CI"]);

  it("lists every variable the code reads", () => {
    const used = new Set(walk(join(root, "src")).flatMap((f) => [...readFileSync(f, "utf8").matchAll(/(?:env|requireEnv)\("([A-Z0-9_]+)"|process\.env\.([A-Z0-9_]+)/g)].map((m) => m[1] ?? m[2])));
    for (const v of used) if (!platform.has(v)) expect(example.has(v), v).toBe(true);
  });
  it("lists every secret and variable the workflows pass", () => {
    for (const wf of ["daily.yml", "on-demand.yml"]) {
      const text = readFileSync(join(root, ".github", "workflows", wf), "utf8");
      for (const [, v] of text.matchAll(/(?:secrets|vars)\.([A-Z0-9_]+)/g)) expect(example.has(v), `${wf}: ${v}`).toBe(true);
    }
  });
});

describe("docs/sheet-schema.md", () => {
  it("is regenerated from schema.ts (run: npm run docs:schema)", async () => {
    const { schemaMarkdown } = await import("../src/lib/schema-doc");
    expect(read(join(__dirname, "..", "docs", "sheet-schema.md"))).toBe(schemaMarkdown());
  });
});

describe("Markdown links", () => {
  const root = join(__dirname, "..");
  const files = [
    ...readdirSync(root).filter((f) => f.endsWith(".md")),
    ...["docs", "prompts", "test/e2e"].flatMap((d) => readdirSync(join(root, d)).filter((f) => f.endsWith(".md")).map((f) => `${d}/${f}`)),
  ];
  // GitHub's heading anchors: lowercase, punctuation dropped, spaces -> hyphens, duplicates get -1, -2...
  const anchors = (md: string): Set<string> => {
    const seen = new Map<string, number>();
    const out = new Set<string>();
    for (const [, h] of md.replace(/```[\s\S]*?```/g, "").matchAll(/^#{1,6}\s+(.+)$/gm)) {
      const base = h.replace(/`/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, "").replace(/\s/g, "-");
      const n = seen.get(base) ?? 0;
      seen.set(base, n + 1);
      out.add(n ? `${base}-${n}` : base);
    }
    return out;
  };
  for (const file of files) {
    it(`${file}: relative links and anchors resolve`, () => {
      const md = readFileSync(join(root, file), "utf8");
      const body = md.replace(/```[\s\S]*?```/g, "").replace(/`[^`\n]*`/g, "");
      for (const [, target] of body.matchAll(/\]\(([^)\s]+)\)/g)) {
        if (/^(https?:|mailto:)/.test(target)) continue;
        const [path, anchor] = target.split("#");
        const resolved = path ? join(root, dirname(file), path) : join(root, file);
        expect(existsSync(resolved), `${file} -> ${target}`).toBe(true);
        if (anchor && resolved.endsWith(".md")) expect(anchors(readFileSync(resolved, "utf8")).has(anchor), `${file} -> ${target}`).toBe(true);
      }
    });
  }
});
