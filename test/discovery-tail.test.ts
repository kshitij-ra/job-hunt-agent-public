/**
 * The shared discovery tail (src/lib/discovery.ts): filters, dedupe and
 * prerank on a real API response; and the runs row an import writes.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/lib/config";
import { countBySource, filterDedupeRank, groupDropReasons, newJobRow } from "../src/lib/discovery";
import { importRunRow } from "../src/lib/import-run";
import { RUN_COLUMNS } from "../src/lib/schema";
import { parseIndianApi } from "../src/lib/sources/indianapi";
import { callsThisMonth } from "../src/lib/sources/schedule";
import type { JobPosting } from "../src/lib/sources/types";

const raw = (f: string) => readFileSync(join(__dirname, "fixtures", f), "utf8");
const profile = { resume: "Python, LLM, RAG, agents", experienceBank: "Built LLM apps with Python" } as any;
const cfg = () => {
  const c = structuredClone(loadConfig());
  c.search.max_age_days = 3650; // fixtures are dated; the age filter has its own tests
  return c;
};

describe("filterDedupeRank (the tail daily.ts and import:gemini share)", () => {
  const fetched = parseIndianApi(JSON.parse(raw("indianapi-jobs.json")));
  it("applies the config filters, dedupes against the sheet and ranks what's left", () => {
    const a = filterDedupeRank(fetched, { cfg: cfg(), exclusions: [], known: [], profile });
    // Only the "software development engineer" title matches search.title_keywords here.
    expect(a.kept.length + a.dropped.length).toBe(4);
    expect(a.kept.length).toBeGreaterThan(0);
    expect(a.fresh).toHaveLength(a.kept.length);
    expect(a.fresh.every((j) => /^j_[0-9a-f]{10}$/.test(j.id) && typeof j.prerank === "number")).toBe(true);

    // The same response again finds nothing new.
    const known = a.fresh.map((j) => newJobRow(j, "pipeline", ""));
    const b = filterDedupeRank(fetched, { cfg: cfg(), exclusions: [], known, profile });
    expect(b.fresh).toHaveLength(0);
    expect(b.duplicates).toBe(a.fresh.length);
  });
  it("honours the exclusions tab", () => {
    const a = filterDedupeRank(fetched, { cfg: cfg(), exclusions: [{ type: "company", value: "Jio" } as any], known: [], profile });
    expect(a.kept.some((j) => j.company === "Jio")).toBe(false);
  });
  it("newJobRow writes the sheet's new-job defaults; countBySource and groupDropReasons summarise", () => {
    const [j] = filterDedupeRank(fetched, { cfg: cfg(), exclusions: [], known: [], profile }).fresh;
    expect(newJobRow(j, "pipeline", "now")).toMatchObject({ id: j.id, source: "indianapi", status: "new", materials_status: "none", liveness: "live", follow_up_count: "0", found_by: "pipeline", last_updated: "now" });
    expect(countBySource(fetched as Pick<JobPosting, "source">[])).toEqual({ counts: { indianapi: 4 }, text: "indianapi=4" });
    expect(groupDropReasons([{ reason: "posted 61 days ago" }, { reason: "posted 300 days ago" }, { reason: 'title "Chef" excluded' }])).toEqual({ "posted N days ago": 2, 'title "…" excluded': 1 });
  });
});

describe("importRunRow", () => {
  const row = importRunRow({
    runId: "import_20261105", started: "2026-11-05T09:00:00.000Z", finished: "2026-11-05T09:00:05.000Z", foundBy: "pipeline",
    source: "indianapi", calls: 1, label: "import:indianapi jobs.json",
    stats: { fetched: 10, by_source: "indianapi=10", passed_filters: 3, new_jobs: 2, duplicates: 1, scored: 0, closed: 0, govt_new: 0, govt_checked: 0 },
  });
  it("only uses real runs columns", () => {
    for (const k of Object.keys(row)) expect(RUN_COLUMNS.map((c) => c.name), k).toContain(k);
  });
  it("records the calls so the monthly cap counts them", () => {
    expect(row.source_calls).toBe('{"indianapi":1}');
    expect(row.errors).toBe("import:indianapi jobs.json");
    expect(callsThisMonth([row], "indianapi", new Date("2026-11-20T00:00:00Z"))).toBe(1);
    expect(callsThisMonth([row], "indianapi", new Date("2026-12-02T00:00:00Z"))).toBe(0);
  });
});
