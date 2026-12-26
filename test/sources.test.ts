/**
 * The keyword-source framework: schedules and
 * quotas (pure), config validation, block detection, time budgets, and
 * isolation between sources. No network: sources and HTTP are fakes.
 */
import { describe, expect, it } from "vitest";
import { ConfigSchema, loadConfig, SourceConfigSchema, type Config, type SourceConfig } from "../src/lib/config";
import { BlockedError, blockReason, HttpError } from "../src/lib/http";
import { SEARCH_SOURCES, SOURCES, type Row } from "../src/lib/schema";
import { fetchAll, ONLY_VALUES } from "../src/lib/sources";
import { runSource, type Source } from "../src/lib/sources/framework";
import { SEARCH_SOURCE_LIST } from "../src/lib/sources/registry";
import { callsThisMonth, isScheduledToday, istDay, parseSourceCalls, shouldRun } from "../src/lib/sources/schedule";
import type { JobPosting } from "../src/lib/sources/types";

const scfg = (p: Partial<SourceConfig> = {}): SourceConfig => SourceConfigSchema.parse({ enabled: true, ...p });
// 2026-11-05 is a Thursday. 20:00 UTC Thursday is already Friday 01:30 in IST.
const THU_IST = new Date("2026-11-05T04:00:00Z");
const FRI_IST = new Date("2026-11-05T20:00:00Z");

function job(id: string, source: JobPosting["source"] = "himalayas"): JobPosting {
  return { source, source_job_id: id, company: "Acme", title: "AI Engineer", location: "Remote", remote: "remote", url: `https://x/${id}`, apply_url: `https://x/${id}`, posted_date: "", deadline: "", salary: "", jd_text: "", jd_quality: "full" };
}

describe("schedule (IST)", () => {
  it("weekday and month are taken in IST", () => {
    expect(istDay(THU_IST)).toEqual({ ymd: "2026-11-05", month: "2026-11", weekday: "thu" });
    expect(istDay(FRI_IST).weekday).toBe("fri");
    // 31 Oct 19:00 UTC is 1 Nov 00:30 IST.
    expect(istDay(new Date("2026-10-31T19:00:00Z")).month).toBe("2026-11");
  });
  it("daily or a weekday list", () => {
    expect(isScheduledToday({ days: "daily" }, THU_IST)).toBe(true);
    expect(isScheduledToday({ days: ["mon", "thu"] }, THU_IST)).toBe(true);
    expect(isScheduledToday({ days: ["mon", "thu"] }, FRI_IST)).toBe(false);
  });
});

describe("quota from runs.source_calls", () => {
  const runs: Row[] = [
    { started: "2026-11-02T02:10:00Z", source_calls: '{"indianapi":1,"adzuna":3}' },
    { started: "2026-11-05T02:10:00Z", source_calls: '{"indianapi":2}' },
    { started: "2026-10-31T19:00:00Z", source_calls: '{"indianapi":1}' }, // 1 Nov in IST: counts
    { started: "2026-10-30T02:10:00Z", source_calls: '{"indianapi":5}' }, // October: doesn't
    { started: "2026-11-03T02:10:00Z", source_calls: "{not json" },
    { started: "2026-11-03T02:10:00Z", source_calls: '{"indianapi":"lots"}' },
    { started: "2026-11-03T02:10:00Z", source_calls: "[1,2]" },
    { started: "garbage", source_calls: '{"indianapi":9}' },
    { started: "2026-11-04T02:10:00Z", source_calls: "" },
    { started: "2026-11-04T02:10:00Z", errors: "" }, // a Gemini Task row: no source_calls
  ];
  it("ignores malformed cells", () => {
    expect(parseSourceCalls("{not json")).toEqual({});
    expect(parseSourceCalls("null")).toEqual({});
    expect(parseSourceCalls('{"a":1,"b":-2,"c":"x"}')).toEqual({ a: 1 });
  });
  it("sums this IST month only", () => {
    expect(callsThisMonth(runs, "indianapi", THU_IST)).toBe(4);
    expect(callsThisMonth(runs, "adzuna", THU_IST)).toBe(3);
    expect(callsThisMonth(runs, "remotive", THU_IST)).toBe(0);
    expect(callsThisMonth(runs, "indianapi", new Date("2026-10-15T05:00:00Z"))).toBe(5);
  });
  it("shouldRun: cap, schedule, enabled, --only", () => {
    const capped = scfg({ days: ["mon", "thu"], monthly_cap: 10 });
    expect(shouldRun({ name: "indianapi", cfg: capped, date: THU_IST, runs })).toMatchObject({ run: true, maxCalls: 6 });
    expect(shouldRun({ name: "indianapi", cfg: { ...capped, monthly_cap: 4 }, date: THU_IST, runs })).toMatchObject({ run: false, note: true });
    expect(shouldRun({ name: "indianapi", cfg: capped, date: FRI_IST, runs })).toMatchObject({ run: false });
    expect(shouldRun({ name: "indianapi", cfg: capped, date: THU_IST, runs: null })).toMatchObject({ run: false, note: true });
    expect(shouldRun({ name: "x", cfg: scfg({ enabled: false }), date: THU_IST, runs })).toMatchObject({ run: false, reason: "disabled" });
    expect(shouldRun({ name: "x", cfg: undefined, date: THU_IST, runs })).toMatchObject({ run: false });
    // --only overrides enabled and days, never the cap.
    expect(shouldRun({ name: "x", cfg: scfg({ enabled: false, days: ["mon"] }), date: THU_IST, runs, only: "x" }).run).toBe(true);
    expect(shouldRun({ name: "indianapi", cfg: { ...capped, monthly_cap: 4 }, date: FRI_IST, runs, only: "indianapi" }).run).toBe(false);
    expect(shouldRun({ name: "x", cfg: scfg(), date: THU_IST, runs, only: "y" }).run).toBe(false);
    // Uncapped sources don't need the runs tab.
    expect(shouldRun({ name: "x", cfg: scfg(), date: THU_IST, runs: null }).run).toBe(true);
  });
});

describe("sources config", () => {
  const base = () => structuredClone(loadConfig()) as any;
  it("the repo's config: adzuna on, only built sources enabled, indianapi capped", () => {
    const cfg = loadConfig();
    expect(cfg.sources.adzuna?.enabled).toBe(true);
    expect(cfg.sources.indianapi).toMatchObject({ days: ["tue", "fri"], monthly_cap: 9, max_pages: 1 });
    const built = new Set(SEARCH_SOURCE_LIST.map((s) => s.name));
    for (const [name, s] of Object.entries(cfg.sources)) if (s?.enabled) expect(built.has(name as any), name).toBe(true);
    expect(cfg.search.terms.length).toBeGreaterThan(0);
    expect(cfg.search.query_locations).toEqual(["India", "Remote"]);
  });
  it("fills defaults", () => {
    expect(SourceConfigSchema.parse({})).toEqual({ enabled: false, days: "daily", max_pages: 1, delay_ms: [2000, 5000], time_budget_s: 120 });
  });
  it("rejects bad entries", () => {
    const bad: [string, (c: any) => void][] = [
      ["unknown source", (c) => (c.sources.myspace = { enabled: true })],
      ["unknown key", (c) => (c.sources.remotive.pages = 2)],
      ["bad weekday", (c) => (c.sources.remotive.days = ["monday"])],
      ["empty days", (c) => (c.sources.remotive.days = [])],
      ["delay min > max", (c) => (c.sources.remotive.delay_ms = [5000, 1000])],
      ["delay not a pair", (c) => (c.sources.remotive.delay_ms = [1000])],
      ["zero cap", (c) => (c.sources.indianapi.monthly_cap = 0)],
      ["fractional pages", (c) => (c.sources.remotive.max_pages = 1.5)],
      ["old adzuna.enabled", (c) => (c.adzuna.enabled = true)],
    ];
    for (const [what, mutate] of bad) {
      const c = base();
      mutate(c);
      expect(ConfigSchema.safeParse(c).success, what).toBe(false);
    }
  });
  it("every search source is a sheet source value and an --only value", () => {
    for (const s of SEARCH_SOURCES) {
      expect((SOURCES as readonly string[]).includes(s), s).toBe(true);
      expect((ONLY_VALUES as readonly string[]).includes(s), s).toBe(true);
    }
    expect(new Set(SOURCES).size).toBe(SOURCES.length);
  });
});

describe("block detection", () => {
  it("status codes", () => {
    expect(blockReason(403)).toBe("HTTP 403");
    expect(blockReason(406)).toBe("HTTP 406");
    expect(blockReason(429)).toBe("HTTP 429");
    expect(blockReason(404)).toBeUndefined();
    expect(blockReason(500)).toBeUndefined();
  });
  it("challenge pages", () => {
    const cf = '<!DOCTYPE html><html><head><title>Just a moment...</title></head><body><script src="/cdn-cgi/challenge-platform/h/b/orchestrate"></script></body></html>';
    expect(blockReason(200, cf, "text/html")).toBe("challenge/CAPTCHA page");
    expect(blockReason(200, '<html><body><div id="px-captcha"></div></body></html>', "text/html")).toBe("challenge/CAPTCHA page");
    expect(blockReason(200, "<html><head><title>Access Denied</title></head></html>", "")).toBe("challenge/CAPTCHA page");
    expect(blockReason(200, "<html><body>Our systems have detected unusual traffic from your computer network.</body></html>", "text/html")).toBe("challenge/CAPTCHA page");
  });
  it("normal pages and JSON that mention captchas are not blocks", () => {
    expect(blockReason(200, '{"jobs":[{"title":"Engineer, CAPTCHA and bot defence","description":"verify you are human at scale"}]}', "application/json")).toBeUndefined();
    expect(blockReason(200, "<html><head><title>Jobs at Acme</title></head><body>We build captcha solvers.</body></html>", "text/html")).toBeUndefined();
    expect(blockReason(200, '<?xml version="1.0"?><rss><item><title>Are you a robot? Engineer</title></item></rss>', "application/rss+xml")).toBeUndefined();
  });
  it("BlockedError is an HttpError with a reason", () => {
    const e = new BlockedError(429, "https://x", "HTTP 429");
    expect(e).toBeInstanceOf(HttpError);
    expect(e.status).toBe(429);
    expect(e.message).toContain("blocked (HTTP 429)");
  });
});

const config = (): Config => loadConfig();

describe("runSource", () => {
  it("counts every request, even when the source is blocked partway, and keeps earlier pages", async () => {
    let n = 0;
    const fakeFetch = async (_url: string, o: any = {}) => {
      o.onRequest?.();
      if (++n === 3) throw new BlockedError(429, "https://x", "HTTP 429");
      return JSON.stringify({ jobs: [`j${n}`] });
    };
    const src: Source = {
      name: "himalayas",
      async run(ctx) {
        for (let p = 1; p <= 5; p++) {
          const d = await ctx.http.json<{ jobs: string[] }>(`https://x/${p}`);
          ctx.keep(d.jobs.map((id) => job(id)));
        }
        return { jobs: [], errors: [], calls: 0 };
      },
    };
    const r = await runSource(src, { cfg: scfg({ delay_ms: [0, 0] }), config: config(), fetch: fakeFetch as any, log: () => {} });
    expect(r.calls).toBe(3);
    expect(r.jobs.map((j) => j.source_job_id)).toEqual(["j1", "j2"]);
    expect(r.errors).toEqual(["himalayas: blocked today (HTTP 429)"]);
    expect(r.stopped).toBe("blocked");
  });
  it("passes detectBlocks and stops at the monthly cap without retries", async () => {
    const seen: any[] = [];
    const fakeFetch = async (_url: string, o: any = {}) => {
      seen.push(o);
      o.onRequest?.();
      return "{}";
    };
    const src: Source = {
      name: "indianapi",
      async run(ctx) {
        for (let i = 0; i < 5; i++) await ctx.http.text("https://x");
        return { jobs: [], errors: [], calls: 0 };
      },
    };
    const r = await runSource(src, { cfg: scfg(), config: config(), maxCalls: 2, fetch: fakeFetch as any, log: () => {} });
    expect(r.calls).toBe(2);
    expect(r.stopped).toBe("quota");
    expect(seen.every((o) => o.detectBlocks === true && o.retries === 0)).toBe(true);
  });
  it("a source that ignores its deadline is abandoned, keeping what it found", async () => {
    const src: Source = {
      name: "remotive",
      async run(ctx) {
        ctx.keep([job("a", "remotive")]);
        await new Promise((r) => setTimeout(r, 5_000)); // hangs past the budget
        return { jobs: [job("late", "remotive")], errors: [], calls: 0 };
      },
    };
    const t0 = Date.now();
    const r = await runSource(src, { cfg: scfg({ time_budget_s: 0.1 }), config: config(), graceMs: 50, log: () => {} });
    expect(Date.now() - t0).toBeLessThan(2_000);
    expect(r.jobs.map((j) => j.source_job_id)).toEqual(["a"]);
    expect(r.errors[0]).toMatch(/^remotive: stopped at its 0.1 s time budget; kept 1 job/);
    expect(r.stopped).toBe("time");
  });
  it("ctx.http refuses requests after the deadline", async () => {
    let fetched = 0;
    const src: Source = {
      name: "jobicy",
      async run(ctx) {
        await new Promise((r) => setTimeout(r, 150));
        await ctx.http.text("https://x");
        return { jobs: [], errors: [], calls: 0 };
      },
    };
    const r = await runSource(src, { cfg: scfg({ time_budget_s: 0.05 }), config: config(), graceMs: 1_000, fetch: (async () => (fetched++, "")) as any, log: () => {} });
    expect(fetched).toBe(0);
    expect(r.stopped).toBe("time");
  });
  it("merges kept and returned jobs without duplicates and prefixes errors", async () => {
    const src: Source = {
      name: "jobicy",
      async run(ctx) {
        ctx.keep([job("1", "jobicy")]);
        ctx.countCalls(4);
        return { jobs: [job("1", "jobicy"), job("2", "jobicy")], errors: ["page 2: HTTP 500"], calls: 2 };
      },
    };
    const r = await runSource(src, { cfg: scfg(), config: config(), log: () => {} });
    expect(r.jobs.map((j) => j.source_job_id)).toEqual(["1", "2"]);
    expect(r.errors).toEqual(["jobicy: page 2: HTTP 500"]);
    expect(r.calls).toBe(4);
  });
});

describe("fetchAll with keyword sources", () => {
  const cfgWith = (names: string[]): Config => {
    const c = config();
    return { ...c, sources: Object.fromEntries(names.map((n) => [n, scfg({ delay_ms: [0, 0] })])) };
  };
  const ok = (name: Source["name"], ids: string[], calls = 1): Source => ({ name, run: async () => ({ jobs: ids.map((id) => job(id, name)), errors: [], calls }) });

  it("one source throwing doesn't stop the others; calls are reported per source", async () => {
    const boom: Source = {
      name: "remoteok",
      async run(ctx) {
        ctx.countCalls(1);
        throw new Error("unexpected HTML");
      },
    };
    const r = await fetchAll([], cfgWith(["himalayas", "remoteok", "jobicy"]), { runs: [], sources: [ok("himalayas", ["h1"]), boom, ok("jobicy", ["j1", "j2"], 2)], log: () => {} });
    expect(r.jobs.map((j) => j.source_job_id).sort()).toEqual(["h1", "j1", "j2"]);
    expect(r.errors).toEqual(["remoteok: unexpected HTML"]);
    expect(r.calls).toEqual({ himalayas: 1, remoteok: 1, jobicy: 2 });
  });
  it("--only runs just that source, even when disabled", async () => {
    const c = cfgWith(["himalayas", "jobicy"]);
    c.sources.jobicy = scfg({ enabled: false });
    const r = await fetchAll([{ name: "Acme", ats: "greenhouse", token: "acme" }], c, { runs: [], only: "jobicy", sources: [ok("himalayas", ["h1"]), ok("jobicy", ["j1"])], log: () => {} });
    expect(r.jobs.map((j) => j.source_job_id)).toEqual(["j1"]);
  });
  it("--only boards skips keyword sources; an unbuilt source is reported", async () => {
    const r = await fetchAll([], cfgWith(["himalayas"]), { runs: [], only: "boards", sources: [ok("himalayas", ["h1"])], log: () => {} });
    expect(r.jobs).toEqual([]);
    const r2 = await fetchAll([], cfgWith(["himalayas"]), { runs: [], only: "wellfound", sources: [ok("himalayas", ["h1"])], log: () => {} });
    expect(r2.errors).toEqual(["wellfound: not built yet (see src/lib/sources/registry.ts)"]);
  });
  it("a capped source is skipped with a note when the month's calls can't be counted", async () => {
    const c = cfgWith([]);
    c.sources.indianapi = scfg({ monthly_cap: 10 });
    const r = await fetchAll([], c, { runs: null, sources: [ok("indianapi", ["i1"])], log: () => {} });
    expect(r.jobs).toEqual([]);
    expect(r.errors[0]).toMatch(/^indianapi: skipped \(monthly_cap set/);
  });
});

describe("adzuna source", () => {
  it("is registered and skips without keys, with no requests", async () => {
    const adzuna = SEARCH_SOURCE_LIST.find((s) => s.name === "adzuna")!;
    const saved = [process.env.ADZUNA_APP_ID, process.env.ADZUNA_APP_KEY];
    delete process.env.ADZUNA_APP_ID;
    delete process.env.ADZUNA_APP_KEY;
    try {
      let fetched = 0;
      const r = await runSource(adzuna, { cfg: scfg(), config: config(), fetch: (async () => (fetched++, "")) as any, log: () => {} });
      expect(r).toMatchObject({ jobs: [], calls: 0, errors: ["adzuna: skipped (ADZUNA_APP_ID/ADZUNA_APP_KEY not set)"] });
      expect(fetched).toBe(0);
    } finally {
      if (saved[0] !== undefined) process.env.ADZUNA_APP_ID = saved[0];
      if (saved[1] !== undefined) process.env.ADZUNA_APP_KEY = saved[1];
    }
  });
  it("pages until a short page, pausing between requests", async () => {
    const adzuna = SEARCH_SOURCE_LIST.find((s) => s.name === "adzuna")!;
    const saved = [process.env.ADZUNA_APP_ID, process.env.ADZUNA_APP_KEY];
    process.env.ADZUNA_APP_ID = "test";
    process.env.ADZUNA_APP_KEY = "test";
    const urls: string[] = [];
    const c = config();
    c.adzuna = { ...c.adzuna, queries: ["ai engineer"], results_per_query: 2 };
    const fakeFetch = async (url: string, o: any = {}) => {
      o.onRequest?.();
      urls.push(url);
      const page = Number(url.match(/search\/(\d+)/)![1]);
      const results = page === 1 ? [{ id: "1" }, { id: "2" }] : [{ id: "3" }];
      return JSON.stringify({ results: results.map((r) => ({ ...r, title: "AI Engineer", description: "x", redirect_url: `https://adzuna.in/${r.id}` })) });
    };
    const r = await runSource(adzuna, { cfg: scfg({ max_pages: 5, delay_ms: [0, 0] }), config: c, fetch: fakeFetch as any, log: () => {} });
    expect(urls).toHaveLength(2);
    expect(r.jobs.map((j) => j.source_job_id)).toEqual(["1", "2", "3"]);
    expect(r.calls).toBe(2);
    expect(r.errors).toEqual([]);
    process.env.ADZUNA_APP_ID = saved[0] ?? "";
    process.env.ADZUNA_APP_KEY = saved[1] ?? "";
  });
});
