/**
 * The jobspy_* sources. The parser is checked
 * against REAL wrapper output (test/fixtures/jobspy-*.jsonl); the runner against a fake
 * subprocess. Nothing here starts Python or touches a job site.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadConfig, SourceConfigSchema } from "../src/lib/config";
import { parseSalary } from "../src/lib/ctc";
import { dedupe } from "../src/lib/dedupe";
import { applyFilters } from "../src/lib/filters";
import { runSource, type Source } from "../src/lib/sources/framework";
import {
  estimateCalls, expandStateCode, mapJobspyRow, minYears, parseJobspyLines, planQueries, readStderr, runJobspy, type SpawnFn, type SpawnResult,
} from "../src/lib/sources/jobspy";
import { SEARCH_SOURCE_LIST } from "../src/lib/sources/registry";
import type { JobPosting } from "../src/lib/sources/types";

const raw = (f: string) => readFileSync(join(__dirname, "fixtures", f), "utf8");

describe("parseJobspyLines (real output)", () => {
  it("maps LinkedIn rows", () => {
    const jobs = parseJobspyLines("linkedin", raw("jobspy-linkedin.jsonl"));
    expect(jobs).toHaveLength(5);
    const j = jobs.find((x) => x.source_job_id === "li-4487501424")!;
    expect(j).toMatchObject({
      source: "jobspy_linkedin", company: "Refold AI", title: "Senior AI Engineer", location: "Bengaluru, Karnataka, India", remote: "onsite",
      url: "https://www.linkedin.com/jobs/view/4487501424", posted_date: "2026-11-04", jd_quality: "full", salary: "",
    });
    expect(j.jd_text.length).toBeGreaterThan(1000);
  });

  it("maps Indeed rows: direct company link, state codes, structured pay, remote flag", () => {
    const jobs = parseJobspyLines("indeed", raw("jobspy-indeed.jsonl"));
    expect(jobs).toHaveLength(5);
    const cin7 = jobs.find((x) => x.company === "Cin7")!;
    expect(cin7.url).toMatch(/^https:\/\/jobs\.lever\.co\/cin7\//);
    expect(cin7.apply_url).toBe(cin7.url);
    expect(cin7.location).toBe("Maharashtra, India");
    expect(cin7.salary).toBe("INR 4400000 - 5200000 per year");
    expect(parseSalary(cin7.salary, { usdInr: 88 })).toMatchObject({ min: 44, max: 52 });
    expect(jobs.find((x) => x.company === "PepsiCo")).toMatchObject({ remote: "remote", location: "Telangana, India" });
  });

  it("maps Naukri rows with the experience range for the filter", () => {
    const jobs = parseJobspyLines("naukri", raw("jobspy-naukri.jsonl"));
    expect(jobs).toHaveLength(5);
    const j = jobs[0];
    expect(j).toMatchObject({ source: "jobspy_naukri", company: "Epam Systems", location: "Chennai, India", remote: "onsite", min_years: 5, jd_quality: "full" });
    expect(j.jd_text).toContain("Experience: 5-8 Yrs");
    expect(j.jd_text).toContain("Skills: Maven");
  });

  it("keeps complete lines from a killed process and skips noise", () => {
    const lines = raw("jobspy-linkedin.jsonl").trim().split("\n");
    const cut = `${lines[0]}\nWARNING: something\n${lines[1]}\n${lines[2].slice(0, 200)}`;
    expect(parseJobspyLines("linkedin", cut).map((j) => j.source_job_id)).toEqual(["li-4482849314", "li-4486370196"]);
  });

  it("drops rows without a title or an http URL; short descriptions are snippets", () => {
    expect(mapJobspyRow("indeed", { title: "", job_url: "https://x" })).toBeNull();
    expect(mapJobspyRow("indeed", { title: "AI Engineer", job_url: "javascript:x" })).toBeNull();
    const j = mapJobspyRow("naukri", { id: "nk-1", title: "AI Engineer", job_url: "https://www.naukri.com/x", is_remote: true, interval: "monthly", min_amount: 25000, max_amount: 25000, currency: "INR" })!;
    expect(j).toMatchObject({ jd_quality: "snippet", remote: "remote", location: "Remote", salary: "INR 25000 per month", company: "Unknown" });
    expect(j.min_years).toBeUndefined();
  });
});

describe("helpers", () => {
  it("minYears", () => {
    expect(minYears("0-2 Yrs")).toBe(0);
    expect(minYears("3-8 Yrs")).toBe(3);
    expect(minYears("5+ years")).toBe(5);
    expect(minYears("Fresher")).toBe(0);
    expect(minYears("Not disclosed")).toBeNull();
    expect(minYears(undefined)).toBeNull();
  });

  it("expandStateCode", () => {
    expect(expandStateCode("TS, India")).toBe("Telangana, India");
    expect(expandStateCode("Pune, MH, India")).toBe("Pune, Maharashtra, India");
    expect(expandStateCode("ZZ, India")).toBe("ZZ, India");
    expect(expandStateCode("Bengaluru, Karnataka, India")).toBe("Bengaluru, Karnataka, India");
  });

  it("planQueries: per-board handling of Remote", () => {
    const terms = ["AI engineer", "LLM engineer"];
    const locs = ["India", "Remote"];
    const li = planQueries("linkedin", terms, locs, 20);
    expect(li).toHaveLength(2);
    expect(li[0].args).toEqual(["--site", "linkedin", "--results-wanted", "20", "--hours-old", "72", "--fetch-description", "--search-term", "AI engineer", "--location", "India"]);
    const nk = planQueries("naukri", terms, locs, 20);
    expect(nk).toHaveLength(4);
    expect(nk[1].args).toContain("--is-remote");
    expect(nk[1].args).not.toContain("--location");
    const ind = planQueries("indeed", terms, locs, 30);
    expect(ind).toHaveLength(4);
    expect(ind[0].args).not.toContain("--fetch-description");
    expect(ind[1].args).toEqual(expect.arrayContaining(["--location", "Remote", "--country-indeed", "india"]));
    expect(planQueries("glassdoor", terms, locs, 10)).toHaveLength(2);
    expect(planQueries("google", ["AI engineer"], ["India"], 10)[0].args).toEqual(expect.arrayContaining(["--google-search-term", "AI engineer jobs in India since 3 days ago"]));
  });

  it("estimateCalls: search pages plus a page per job where descriptions cost one", () => {
    expect(estimateCalls("linkedin", 0)).toBe(1);
    expect(estimateCalls("linkedin", 20)).toBe(22);
    expect(estimateCalls("indeed", 30)).toBe(1);
    expect(estimateCalls("naukri", 21)).toBe(23);
  });

  it("readStderr: blocks, plain errors, missing jobspy", () => {
    const b = readStderr("ERROR:jobspy.glassdoor:response status code 403 (blocked: use a proxy)\njobspy error: glassdoor: response status code 403 (blocked: use a proxy)\n");
    expect(b).toMatchObject({ blocked: true, message: "response status code 403 (blocked: use a proxy)" });
    expect(readStderr("jobspy error: naukri: response status code 406 (recaptcha required): the address is rate limited").blocked).toBe(true);
    expect(readStderr("jobspy error: linkedin: unexpected page with no jobs (blocked?)").blocked).toBe(true);
    const g = readStderr("ERROR:jobspy.google:no job data returned\njobspy error: google: no job data returned");
    expect(g).toMatchObject({ blocked: false, message: "no job data returned" });
    // A warning about one job isn't a block for the source.
    expect(readStderr("jobspy warning: naukri: job type ignored; 429 jobs found").blocked).toBe(false);
    expect(readStderr("jobspy is not installed: No module named 'jobspy'").notInstalled).toBe(true);
  });
});

describe("runJobspy (fake subprocess)", () => {
  const config = () => {
    const c = loadConfig();
    c.search.terms = ["AI engineer", "LLM engineer"];
    c.search.query_locations = ["India"];
    return c;
  };
  const scfg = (o: object = {}) => SourceConfigSchema.parse({ enabled: true, delay_ms: [0, 0], time_budget_s: 30, ...o });
  const src = (spawnFn: SpawnFn, python: string | null = "py"): Source => ({ name: "jobspy_linkedin", run: (ctx) => runJobspy("linkedin", ctx, { spawnFn, python }) });
  const lines = raw("jobspy-linkedin.jsonl").trim().split("\n");
  const ok = (out: string, extra: Partial<SpawnResult> = {}): SpawnResult => ({ stdout: out, stderr: "", code: 0, ...extra });

  it("is registered for all five sites", () => {
    expect(SEARCH_SOURCE_LIST.map((s) => s.name).filter((n) => n.startsWith("jobspy_")).sort()).toEqual(["jobspy_glassdoor", "jobspy_google", "jobspy_indeed", "jobspy_linkedin", "jobspy_naukri"]);
  });

  it("runs one search per term, passes results_wanted, counts estimated calls", async () => {
    const seen: string[][] = [];
    const spawnFn: SpawnFn = async (_py, args) => (seen.push(args), ok(seen.length === 1 ? lines.slice(0, 3).join("\n") : lines.slice(3).join("\n")));
    const r = await runSource(src(spawnFn), { cfg: scfg({ results_wanted: 15 }), config: config(), log: () => {} });
    expect(seen).toHaveLength(2);
    expect(seen[0]).toEqual(expect.arrayContaining(["--results-wanted", "15", "--search-term", "AI engineer"]));
    expect(r.jobs).toHaveLength(5);
    expect(r.calls).toBe(4 + 3);
    expect(r.errors).toEqual([]);
    expect(r.stopped).toBeUndefined();
  });

  it("defaults results_wanted to max_pages pages", async () => {
    let args: string[] = [];
    await runSource(src(async (_p, a) => ((args = a), ok(""))), { cfg: scfg({ max_pages: 2 }), config: config(), log: () => {} });
    expect(args).toEqual(expect.arrayContaining(["--results-wanted", "20"]));
  });

  it("a block stops the source for today and keeps the jobs already found", async () => {
    let n = 0;
    const spawnFn: SpawnFn = async () => (n++, ok(lines[0], { code: 1, stderr: "jobspy error: linkedin: response status code 429 (blocked: use a proxy)" }));
    const r = await runSource(src(spawnFn), { cfg: scfg(), config: config(), log: () => {} });
    expect(n).toBe(1);
    expect(r.stopped).toBe("blocked");
    expect(r.jobs).toHaveLength(1);
    expect(r.errors[0]).toMatch(/^jobspy_linkedin: blocked today \(response status code 429/);
  });

  it("a board error is logged and the next search still runs", async () => {
    let n = 0;
    const spawnFn: SpawnFn = async () => (++n === 1 ? ok("", { code: 1, stderr: "jobspy error: linkedin: ReadTimeout: timed out" }) : ok(lines[0]));
    const r = await runSource(src(spawnFn), { cfg: scfg(), config: config(), log: () => {} });
    expect(n).toBe(2);
    expect(r.jobs).toHaveLength(1);
    expect(r.errors).toEqual(['jobspy_linkedin "AI engineer" in India: ReadTimeout: timed out']);
  });

  it("a killed search keeps its complete lines", async () => {
    const r = await runSource(src(async () => ok(`${lines[0]}\n${lines[1].slice(0, 50)}`, { code: null })), { cfg: scfg(), config: config(), log: () => {} });
    expect(r.jobs).toHaveLength(1);
    expect(r.errors[0]).toMatch(/stopped after \d+ s \(time limit\); kept 1 job/);
  });

  it("passes a timeout no longer than the time left", async () => {
    let timeout = 0;
    await runSource(src(async (_p, _a, t) => ((timeout = t), ok(""))), { cfg: scfg({ time_budget_s: 5 }), config: config(), log: () => {} });
    expect(timeout).toBeGreaterThan(0);
    expect(timeout).toBeLessThanOrEqual(5000);
  });

  it("no Python, an unstartable Python or no jobspy: skipped with one line, no crash", async () => {
    let n = 0;
    const never: SpawnFn = async () => (n++, ok(""));
    const a = await runSource(src(never, null), { cfg: scfg(), config: config(), log: () => {} });
    expect(a.errors).toEqual([expect.stringMatching(/^jobspy_linkedin: skipped \(no Python with JobSpy/)]);
    expect(n).toBe(0);
    const b = await runSource(src(async () => ({ stdout: "", stderr: "spawn py ENOENT", code: null, missing: true })), { cfg: scfg(), config: config(), log: () => {} });
    expect(b.errors).toEqual([expect.stringMatching(/skipped \(cannot start py/)]);
    let m = 0;
    const c = await runSource(src(async () => (m++, { stdout: "", stderr: "jobspy is not installed: No module named 'jobspy'", code: 3 })), { cfg: scfg(), config: config(), log: () => {} });
    expect(m).toBe(1);
    expect(c.errors).toEqual([expect.stringMatching(/skipped \(jobspy is not installed/)]);
    expect([a, b, c].every((r) => r.stopped === undefined && r.calls === 0)).toBe(true);
  });
});

describe("filters and dedupe with JobSpy postings", () => {
  const cfg = loadConfig();

  it("Naukri's experience range drops a 5-8 year job before scoring, even when the JD says nothing", () => {
    const base = mapJobspyRow("naukri", { id: "nk-9", title: "AI Engineer", company: "Acme", location: "Pune, India", job_url: "https://www.naukri.com/a", experience_range: "5-8 Yrs", description: "Build agents." })!;
    const junior = { ...base, source_job_id: "nk-10", min_years: 0 };
    const r = applyFilters([base, junior], cfg, [], new Date());
    expect(r.dropped.map((d) => d.reason)).toEqual([expect.stringMatching(/asks for 5\+ years/)]);
    expect(r.kept.map((j) => j.source_job_id)).toEqual(["nk-10"]);
  });

  it("the same job on LinkedIn, Naukri and the company's own board collapses to one", () => {
    // Shapes as each source really gives them (see the fixtures): LinkedIn adds the state,
    // Naukri has a short "Hybrid - Bengaluru" city and its own long URL, the board says "Bengaluru, India".
    const desc = "Refold AI is the AI integration platform built for agents. ".repeat(10);
    const linkedin = parseJobspyLines("linkedin", JSON.stringify({ id: "li-4487501424", site: "linkedin", job_url: "https://www.linkedin.com/jobs/view/4487501424", title: "Senior AI Engineer", company: "Refold AI", location: "Bengaluru, Karnataka, India", date_posted: "2026-11-04", is_remote: false, description: desc }))[0];
    const naukri = parseJobspyLines("naukri", JSON.stringify({ id: "nk-041126000123", site: "naukri", job_url: "https://www.naukri.com/job-listings-senior-ai-engineer-refold-ai-bengaluru-2-to-5-years-041126000123", title: "Senior AI Engineer", company: "Refold AI Pvt. Ltd.", location: "Bengaluru, India", date_posted: "2026-11-05", is_remote: false, work_from_home_type: "Hybrid", experience_range: "2-5 Yrs", description: desc }))[0];
    const board: JobPosting = {
      source: "ashby", source_job_id: "6f1c2a9e-1111-4222-8333-944455556666", company: "Refold AI", title: "Senior AI Engineer", location: "Bengaluru, India", remote: "onsite",
      url: "https://jobs.ashbyhq.com/refold/6f1c2a9e-1111-4222-8333-944455556666", apply_url: "https://jobs.ashbyhq.com/refold/6f1c2a9e-1111-4222-8333-944455556666/application",
      posted_date: "2026-11-03", deadline: "", salary: "", jd_text: desc, jd_quality: "full",
    };
    const { unique, duplicates } = dedupe([linkedin, naukri, board], []);
    expect(unique).toHaveLength(1);
    expect(duplicates).toBe(2);
    // And on the next run, against the row already in the sheet:
    const known = [{ id: unique[0].id, source: unique[0].source, source_job_id: unique[0].source_job_id, company: unique[0].company, title: unique[0].title, location: unique[0].location }];
    expect(dedupe([naukri], known).unique).toHaveLength(0);
  });
});
