import { afterEach, describe, expect, it, vi } from "vitest";
import { boardKey, boardLiveness, followUpFixes, urlLiveness } from "../src/lib/liveness";
import type { Row } from "../src/lib/schema";
import type { JobPosting } from "../src/lib/sources";

const row = (o: Row): Row => ({ id: "j1", source: "greenhouse", company: "Acme", source_job_id: "1", status: "shortlisted", liveness: "live", ...o });
const posting = (o: Partial<JobPosting>): JobPosting =>
  ({ source: "greenhouse", company: "Acme", source_job_id: "1", title: "", location: "", remote: "unknown", url: "", apply_url: "", posted_date: "", deadline: "", salary: "", jd_text: "", jd_quality: "full", ...o }) as JobPosting;

describe("boardLiveness", () => {
  const ok = new Set([boardKey("greenhouse", "Acme")]);
  it("closes a posting missing from a board fetched this run", () => {
    expect(boardLiveness([row({})], [posting({ source_job_id: "2" })], ok)).toEqual([{ key: "j1", values: { liveness: "closed" } }]);
  });
  it("reopens a posting that is back, and leaves live ones alone", () => {
    expect(boardLiveness([row({ liveness: "closed" })], [posting({})], ok)).toEqual([{ key: "j1", values: { liveness: "live" } }]);
    expect(boardLiveness([row({})], [posting({})], ok)).toEqual([]);
  });
  it("doesn't guess when the board failed, and skips applied/other sources", () => {
    expect(boardLiveness([row({})], [], new Set())).toEqual([]);
    expect(boardLiveness([row({ status: "applied" })], [], ok)).toEqual([]);
    expect(boardLiveness([row({ source: "adzuna" })], [], ok)).toEqual([]);
  });
  it("matches the company case-insensitively", () => {
    expect(boardLiveness([row({ company: "ACME " })], [posting({})], ok)).toEqual([]);
  });
});

describe("urlLiveness", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("404 closes, 200 keeps, other errors change nothing", async () => {
    const status: Record<string, number> = { "https://x.test/a": 404, "https://x.test/b": 200, "https://x.test/c": 503 };
    vi.stubGlobal("fetch", async (url: string) => {
      if (url.endsWith("/robots.txt")) return new Response("", { status: 404 });
      return new Response("ok", { status: status[url] });
    });
    const rows = ["a", "b", "c"].map((k) => row({ id: k, source: "careers_page", url: `https://x.test/${k}` }));
    expect(await urlLiveness(rows, 10)).toEqual([{ key: "a", values: { liveness: "closed" } }]);
  });
});

describe("followUpFixes", () => {
  it("fills follow_up_date for applied rows without one", () => {
    const rows = [
      row({ id: "a", status: "applied", applied_date: "2026-10-01" }),
      row({ id: "b", status: "applied", applied_date: "2026-10-01", follow_up_date: "2026-10-05" }),
      row({ id: "c", status: "shortlisted", applied_date: "2026-10-01" }),
    ];
    expect(followUpFixes(rows, 7)).toEqual([{ key: "a", values: { follow_up_date: "2026-10-08" } }]);
  });
});
