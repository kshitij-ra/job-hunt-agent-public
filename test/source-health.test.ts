import { describe, expect, it } from "vitest";
import type { Row } from "../src/lib/schema";
import { classifyError, healthNote, runProblems, sourceHealth } from "../src/lib/source-health";

const run = (n: number, errors: string, extra: Row = {}): Row => ({
  run_id: `run_202611${String(n).padStart(2, "0")}0000`, started: `2026-11-${String(n).padStart(2, "0")}T02:10:00Z`, fetched: "100", errors, ...extra,
});

describe("classifyError", () => {
  it("names the source and the problem", () => {
    expect(classifyError("jobspy_naukri: blocked today (HTTP 429)")).toEqual({ source: "jobspy_naukri", problem: "blocked" });
    expect(classifyError("cutshort: layout changed: no __NEXT_DATA__ script")).toEqual({ source: "cutshort", problem: "layout changed" });
    expect(classifyError('jooble "ai engineer" in India: HTTP 500')).toBeNull(); // not "jooble:"
    expect(classifyError("jooble: skipped (JOOBLE_API_KEY not set)")).toEqual({ source: "jooble", problem: "skipped" });
    expect(classifyError("foundit: stopped at its 120 s time budget; kept 12 job(s)")).toEqual({ source: "foundit", problem: "stopped" });
    expect(classifyError("wellfound: HTTP 500 for https://x")).toEqual({ source: "wellfound", problem: "error" });
  });
  it("ignores what is not a source problem", () => {
    expect(classifyError("indianapi: skipped (monthly cap reached: 9/9 this month)")).toBeNull();
    expect(classifyError("indianapi: stopped at its monthly cap")).toBeNull();
    expect(classifyError("Acme [greenhouse]: HTTP 404")).toBeNull();
    expect(classifyError("source health: cutshort blocked in 3 of the last 7 runs")).toBeNull();
    expect(classifyError("import:gemini table.md")).toBeNull();
    expect(classifyError("unknownsource: blocked")).toBeNull();
  });
});

describe("runProblems", () => {
  it("counts a source once per problem however many entries repeat it", () => {
    const p = runProblems("cutshort: layout changed: a | cutshort: layout changed: b | yc: blocked today | Acme [lever]: boom");
    expect([...p.get("cutshort")!]).toEqual(["layout changed"]);
    expect([...p.get("yc")!]).toEqual(["blocked"]);
    expect(p.size).toBe(2);
    expect(runProblems(undefined).size).toBe(0);
  });
});

describe("sourceHealth", () => {
  it("flags a source with the same problem in 3 or more of the last 7 runs", () => {
    const runs = [1, 2, 3, 4, 5, 6, 7].map((n) => run(n, n % 2 ? "jobspy_naukri: blocked today (HTTP 429) | yc: HTTP 500" : "yc: HTTP 500"));
    const issues = sourceHealth(runs);
    expect(issues).toEqual([
      { source: "yc", problem: "error", runs: 7, of: 7 },
      { source: "jobspy_naukri", problem: "blocked", runs: 4, of: 7 },
    ]);
    expect(healthNote(issues)).toBe("source health: yc error in 7 of the last 7 runs; jobspy_naukri blocked in 4 of the last 7 runs");
  });
  it("looks at the last 7 only, in time order, and needs 3", () => {
    const old = [1, 2, 3].map((n) => run(n, "cutshort: blocked today"));
    const recent = [4, 5, 6, 7, 8, 9, 10].map((n) => run(n, n === 10 ? "cutshort: blocked today" : ""));
    expect(sourceHealth([...recent, ...old])).toEqual([]); // old ones fell out of the window; 1 of 7 left in the window
    expect(sourceHealth([run(1, "yc: blocked today"), run(2, "yc: blocked today")])).toEqual([]); // 2 is not 3
    expect(sourceHealth([run(1, "yc: blocked today"), run(2, "yc: blocked today"), run(3, "yc: blocked today")])).toHaveLength(1);
  });
  it("skips imports, bare rescores and the quota skips of a capped source", () => {
    const runs = [
      ...[1, 2, 3, 4].map((n) => run(n, "indianapi: skipped (monthly cap reached: 9/9 this month)")),
      { run_id: "import_20261105", started: "2026-11-05T09:00:00Z", fetched: "10", errors: "import:gemini table.md" },
      { run_id: "run_20261106", started: "2026-11-06T09:00:00Z", fetched: "0", errors: "" },
    ];
    expect(sourceHealth(runs)).toEqual([]);
  });
  it("says nothing when every source is fine", () => {
    expect(healthNote([])).toBe("");
    expect(sourceHealth([])).toEqual([]);
  });
});
