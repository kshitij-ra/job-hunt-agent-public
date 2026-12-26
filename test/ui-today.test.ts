import { describe, expect, it } from "vitest";
import { calibration, computeStats } from "../src/lib/dashboard/logic";
import type { Row } from "../src/lib/schema";
import { attentionItems, govtName, latestRun, splitErrors, type AttentionOptions } from "../src/lib/ui/attention";
import { calibrationBars, foldTail, funnelWithConversion, histogram, parseBySource, perDay, sourceBars, weekDelta } from "../src/lib/ui/charts";

const opts: AttentionOptions = { today: "2026-10-28", now: new Date("2026-10-28T12:00:00Z"), followUpDays: 7, maxFollowUps: 2, maxActivePerCompany: 2 };

const job = (id: string, v: Row = {}): Row => ({ id, company: `Co ${id}`, title: "Engineer", status: "new", ...v });
const notice = (id: string, v: Row = {}): Row => ({ id, organization: "CDAC", post_names: "Project Engineer", status: "new", eligibility: "yes", ...v });
const items = (jobs: Row[] = [], govt: Row[] = [], runs: Row[] = []) => attentionItems(jobs, govt, runs, opts);

describe("attention items", () => {
  it("is empty when nothing needs doing", () => {
    expect(items()).toEqual([]);
    expect(items([job("1"), job("2", { status: "shortlisted" })], [notice("g", { application_end: "2026-11-30" })], [{ run_id: "r", started: "2026-10-28T01:00:00Z", errors: "" }])).toEqual([]);
  });

  it("needs_me: jobs open the apply page, notices too, and a bad address falls back to the dashboard", () => {
    const [a, b, c] = items(
      [job("1", { status: "needs_me", needs_me_reason: "create a Workday account", apply_url: "https://example.com/apply" }), job("2", { status: "needs_me", url: "javascript:alert(1)" })],
      [notice("g", { status: "needs_me", application_end: "2026-10-29" })],
    );
    expect(a.kind).toBe("needs_me");
    expect(a.summary.map((p) => p.text).join("")).toBe("Co 1 needs you: create a Workday account");
    expect(a.action).toEqual({ type: "link", label: "Open apply page", href: "https://example.com/apply", external: true });
    expect(b.action).toEqual({ type: "link", label: "Open job", href: "/jobs/2" });
    expect(c.meta).toEqual({ type: "deadline", days: 1, date: "2026-10-29" });
  });

  it("govt_deadline: only eligible, unapplied notices within 3 days", () => {
    const out = items(
      [],
      [
        notice("in3", { application_end: "2026-10-31" }),
        notice("today", { application_end: "2026-10-28" }),
        notice("in4", { application_end: "2026-11-01" }),
        notice("past", { application_end: "2026-10-27" }),
        notice("maybe", { eligibility: "maybe", application_end: "2026-10-29" }),
        notice("done", { status: "applied", application_end: "2026-10-29" }),
        notice("applied", { applied_date: "2026-10-20", application_end: "2026-10-29" }),
      ],
    );
    expect(out.map((i) => i.href)).toEqual(["/govt/today", "/govt/in3"]);
    expect(out[0].kind).toBe("govt_deadline");
  });

  it("materials_ready: waiting for review, not once applied or closed", () => {
    const out = items([
      job("1", { status: "shortlisted", materials_status: "ready" }),
      job("2", { status: "applied", materials_status: "ready", applied_date: "2026-10-28" }),
      job("3", { status: "shortlisted", materials_status: "ready", liveness: "closed" }),
      job("4", { status: "shortlisted", materials_status: "approved" }),
    ]);
    expect(out.map((i) => [i.kind, i.href])).toEqual([["materials_ready", "/jobs/1?tab=materials"]]);
  });

  it("follow_up: due applications submit the follow-up action, up to the limit", () => {
    const out = items([
      job("1", { status: "applied", applied_date: "2026-10-19" }),
      job("2", { status: "applied", applied_date: "2026-10-26" }),
      job("3", { status: "applied", applied_date: "2026-10-01", follow_up_count: "2" }),
    ]);
    expect(out).toHaveLength(1);
    expect(out[0].action).toEqual({ type: "follow_up", label: "Mark followed up", id: "1" });
    expect(out[0].meta).toEqual({ type: "text", text: "Engineer · applied 9 days ago" });
  });

  it("materials_stuck: failed, or queued or generating for more than 2 h", () => {
    const at = (hoursAgo: number) => new Date(opts.now.getTime() - hoursAgo * 3_600_000).toISOString();
    const out = items([
      job("failed", { materials_status: "failed" }),
      job("queued", { materials_status: "queued", last_updated: at(3) }),
      job("generating", { materials_status: "generating", last_updated: at(2.01) }),
      job("edge", { materials_status: "queued", last_updated: at(2) }),
      job("fresh", { materials_status: "generating", last_updated: at(0.5) }),
      job("unknown", { materials_status: "queued" }),
      job("excluded", { status: "excluded", materials_status: "failed" }),
    ]);
    expect(out.map((i) => i.href.split("?")[0].slice(6)).sort()).toEqual(["failed", "generating", "queued"]);
    expect(out.every((i) => i.kind === "materials_stuck")).toBe(true);
  });

  it("overloaded: companies above the cap link to their jobs", () => {
    const at = (id: string, company: string) => job(id, { company, status: "applying" });
    const out = items([at("1", "A & B"), at("2", "A & B"), at("3", "A & B"), at("4", "Other"), at("5", "Other")]);
    expect(out).toHaveLength(1);
    expect(out[0].href).toBe("/jobs?company=A%20%26%20B");
    expect(out[0].summary.map((p) => p.text).join("")).toBe("3 active applications at A & B (limit 2)");
  });

  it("run_errors: only the latest run counts", () => {
    const run = (run_id: string, started: string, errors: string): Row => ({ run_id, started, errors });
    expect(items([], [], [run("a", "2026-10-27T00:00:00Z", "boom"), run("b", "2026-10-28T00:00:00Z", "")])).toEqual([]);
    const [bad] = items([], [], [run("b", "2026-10-28T00:00:00Z", "one | two"), run("a", "2026-10-27T00:00:00Z", "")]);
    expect(bad.summary.map((p) => p.text).join("")).toBe("The last run had 2 errors");
    const [stopped] = items([], [], [run("c", "2026-10-28T00:00:00Z", "run stopped: no disk")]);
    expect(stopped.summary.map((p) => p.text).join("")).toBe("The last run stopped early");
  });

  it("orders the kinds by priority", () => {
    const out = items(
      [
        job("o1", { company: "Rubrik", status: "applying" }),
        job("o2", { company: "Rubrik", status: "applying" }),
        job("o3", { company: "Rubrik", status: "interview" }),
        job("s", { materials_status: "failed" }),
        job("f", { status: "applied", applied_date: "2026-10-01" }),
        job("m", { status: "shortlisted", materials_status: "ready" }),
        job("n", { status: "needs_me" }),
      ],
      [notice("g", { application_end: "2026-10-29" })],
      [{ run_id: "r", started: "2026-10-28T00:00:00Z", errors: "x" }],
    );
    expect(out.map((i) => i.kind)).toEqual(["needs_me", "govt_deadline", "materials_ready", "follow_up", "materials_stuck", "overloaded", "run_errors"]);
    expect(new Set(out.map((i) => i.key)).size).toBe(out.length);
  });

  it("helpers", () => {
    expect(splitErrors("a | b |  ")).toEqual(["a", "b"]);
    expect(splitErrors(undefined)).toEqual([]);
    expect(latestRun([])).toBeUndefined();
    expect(govtName(notice("g", { post_names: "Engineer; Scientist; Clerk" }))).toBe("CDAC · Engineer (+2 more)");
    expect(govtName({ title: "Notice", organization: "" })).toBe("Notice");
  });
});

describe("chart data", () => {
  it("funnel conversion is against the stage before, and empty stages have none", () => {
    expect(funnelWithConversion([])).toEqual([]);
    expect(funnelWithConversion(computeStats([], "2026-10-28").funnel).every((s) => s.value === 0 && s.conversion === null)).toBe(true);
    expect(
      funnelWithConversion([
        { label: "Found", count: 1284 },
        { label: "Scored", count: 312 },
        { label: "Applied", count: 0 },
        { label: "Offer", count: 0 },
      ]).map((s) => s.conversion),
    ).toEqual([null, 24, 0, null]);
  });

  it("perDay fills gaps and crosses month and year boundaries", () => {
    const days = perDay([{ date_found: "2026-10-31" }, { date_found: "2026-11-01" }, { date_found: "2026-11-01" }, { date_found: "" }, { date_found: "2026-12-01" }], "2026-11-01", 3);
    expect(days).toEqual([
      { date: "2026-10-30", value: 0 },
      { date: "2026-10-31", value: 1 },
      { date: "2026-11-01", value: 2 },
    ]);
    expect(perDay([], "2027-01-01").map((d) => d.date).slice(-2)).toEqual(["2026-12-31", "2027-01-01"]);
    expect(perDay([], "2028-03-01", 2)[0].date).toBe("2028-02-29");
    expect(perDay([], "2026-10-28")).toHaveLength(30);
  });

  it("histogram handles empty, single, all-missing and the ends", () => {
    const total = (v: (number | null)[]) => histogram(v).reduce((s, b) => s + b.count, 0);
    expect(histogram([])).toHaveLength(10);
    expect(total([])).toBe(0);
    expect(total([null, null, NaN])).toBe(0);
    expect(histogram([72]).map((b) => b.count)).toEqual([0, 0, 0, 0, 0, 0, 0, 1, 0, 0]);
    const ends = histogram([0, 9, 10, 99, 100, -5, 120]);
    expect([ends[0].count, ends[1].count, ends[9].count]).toEqual([3, 1, 3]);
    expect([ends[0].label, ends[9].label, ends[9].mid]).toEqual(["0–9", "90–100", 95]);
  });

  it("calibration marks bands with fewer than 3 applications", () => {
    expect(calibrationBars(calibration([])).every((b) => b.lowN && b.rate === null && b.value === 0)).toBe(true);
    const applied = (score: string, status = "applied"): Row => ({ applied_date: "2026-10-01", final_score: score, status });
    const bars = calibrationBars(calibration([applied("95", "interview"), applied("91"), applied("92"), applied("82")]));
    expect(bars.find((b) => b.label === "90+")).toMatchObject({ applied: 3, value: 33, lowN: false });
    expect(bars.find((b) => b.label === "80–89")).toMatchObject({ applied: 1, lowN: true });
  });

  it("source bars merge shared names, sort, and fold a long tail", () => {
    expect(sourceBars([], (v) => v)).toEqual([]);
    expect(sourceBars([{ label: "a", count: 1 }, { label: "gemini", count: 2 }, { label: "gemini_web", count: 3 }], (v) => v.replace("_web", ""))).toEqual([
      { label: "gemini", value: 5 },
      { label: "a", value: 1 },
    ]);
    const bars = Array.from({ length: 10 }, (_, i) => ({ label: `s${i}`, value: 10 - i }));
    const folded = foldTail(bars, 8);
    expect(folded).toHaveLength(8);
    expect(folded[7]).toEqual({ label: "Other (3)", value: 6 });
    expect(foldTail(bars.slice(0, 8), 8)).toHaveLength(8);
  });

  it("weekDelta compares the last 7 days with the 7 before, across a month boundary", () => {
    const rows = ["2026-11-03", "2026-10-28", "2026-10-27", "2026-10-21", "2026-10-20", "2026-11-04", ""].map((date_found) => ({ date_found }));
    expect(weekDelta(rows, "2026-11-03")).toEqual({ current: 2, previous: 2, change: 0 });
    expect(weekDelta([], "2026-11-03", "applied_date")).toEqual({ current: 0, previous: 0, change: 0 });
  });

  it("parses the per-source counts of a run", () => {
    expect(parseBySource("greenhouse=120 lever=40")).toEqual([
      { source: "greenhouse", count: 120 },
      { source: "lever", count: 40 },
    ]);
    expect(parseBySource("")).toEqual([]);
    expect(parseBySource("junk a=b =3")).toEqual([]);
  });
});
