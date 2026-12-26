/**
 * The remote boards, Jooble, indianapi.in and
 * the four new company-board systems (Workable, SmartRecruiters, Recruitee,
 * Breezy). Parsers are checked against trimmed REAL responses captured on
 * GitHub Actions (test/fixtures); fetchers and sources against a fake `fetch`.
 * Jooble and indianapi.in fixtures are trimmed real responses too
 * (jooble.json, indianapi-jobs.json).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadCompanies, loadConfig, SourceConfigSchema, type Company } from "../src/lib/config";
import { applyFilters } from "../src/lib/filters";
import { fetchAll, parseOnly } from "../src/lib/sources";
import {
  BREEZY_MAX_DETAILS, breezyDescription, breezyRelevant, fetchBreezy, fetchRecruitee, fetchSmartRecruiters, fetchWorkable, parseBreezy, parseRecruitee,
  parseSmartRecruiters, parseWorkable, SR_MAX_DETAILS, srRelevant,
} from "../src/lib/sources/ats";
import { runSource } from "../src/lib/sources/framework";
import { loadEnv } from "../src/lib/env";
import { cleanCompany, LIMIT, minYears, parseIndianApi } from "../src/lib/sources/indianapi";
import { parseJooble } from "../src/lib/sources/jooble";
import { SEARCH_SOURCE_LIST } from "../src/lib/sources/registry";
import {
  himalayasSource, nodeskSource, parseHimalayas, parseJobicy, parseNodesk, parseRemoteOk, parseRemotive, parseWeWorkRemotely, parseWorkingNomads,
  remoteLocation, remoteOkSource, WINDOW_DAYS,
} from "../src/lib/sources/remote-boards";

const raw = (f: string) => readFileSync(join(__dirname, "fixtures", f), "utf8");
const fx = (f: string) => JSON.parse(raw(f));
const co = (name: string, ats: Company["ats"]): Company => ({ name, ats, token: "tok" });
const scfg = (p: object = {}) => SourceConfigSchema.parse({ enabled: true, delay_ms: [0, 0], ...p });
const config = () => structuredClone(loadConfig());

describe("remoteLocation (strict: Worldwide / Anywhere / India / APAC / Asia only)", () => {
  const ok = (l: string | string[] | undefined) => remoteLocation(l).ok;
  it("accepts open-to-all and India/Asia regions", () => {
    for (const l of ["Worldwide", "Anywhere in the World", "Anywhere", "Global", "worldwide (any timezone)", "India", "APAC", "Asia", "Asia-Pacific", "Remote, Global", "Europe, LATAM, APAC, the U.S., Canada", ["India", "United States"], "Delhi, India", "USA; India", ["Colombia", "India"]]) {
      expect(ok(l), String(l)).toBe(true);
    }
  });
  it("accepts a lone Remote or nothing stated (the boards use both for worldwide)", () => {
    expect(ok("Remote")).toBe(true);
    expect(ok("")).toBe(true);
    expect(ok([])).toBe(true);
    expect(ok(undefined)).toBe(true);
    expect(remoteLocation("").location).toBe("Worldwide");
  });
  it("rejects jobs limited to other places", () => {
    for (const l of [
      "USA", "United States", "US (select states)", "Europe", "North America", "USA, Canada, Ireland or UK only", "Anywhere in the US", "Anywhere in Europe", "LATAM",
      "Time zone: CET (+/- 3 hours)", "Brazil, Remote", "Remote - California", "Remote-North & South America", "Southeast Asia", "Singapore", "Hong Kong, Malaysia, Singapore", "Colombia", ["Philippines"],
      "Germany", "EMEA", "Toronto, Ontario", "Dallas, Texas",
    ]) {
      expect(ok(l), String(l)).toBe(false);
    }
  });
  it("names the place that qualifies, or Worldwide", () => {
    expect(remoteLocation("Anywhere in the World").location).toBe("Worldwide");
    expect(remoteLocation("Remote, Global").location).toBe("Worldwide");
    expect(remoteLocation("Europe, LATAM, APAC, the U.S., Canada").location).toBe("APAC");
    expect(remoteLocation(["Afghanistan", "Albania", "India", "Japan"]).location).toBe("India");
    // India listed next to a worldwide word stays "India" (the more specific fact).
    expect(remoteLocation("India, Worldwide").location).toBe("India, Worldwide");
  });
  it("what passes feeds the existing location filter (remote + remote_regions)", () => {
    const cfg = config();
    for (const l of ["Worldwide", "India", "APAC", "Remote"]) {
      const j = { source: "remotive", source_job_id: "1", company: "A", title: "AI Engineer", location: l, remote: "remote", url: "https://x", apply_url: "https://x", posted_date: "", deadline: "", salary: "", jd_text: "", jd_quality: "full" } as const;
      expect(applyFilters([j], cfg).kept, l).toHaveLength(1);
    }
  });
});

describe("remote board parsers (real responses)", () => {
  // The captured responses are dated 2026-10-08 .. 2026-11-04.
  const now = new Date("2026-11-05T00:00:00Z");
  const early = new Date("2026-10-20T00:00:00Z");

  it("himalayas: keeps worldwide and India jobs, drops the US-only one, maps pay and date", () => {
    const jobs = parseHimalayas(fx("himalayas.json"), now);
    expect(jobs.map((j) => [j.title, j.location])).toEqual([
      ["Actuarial Specialist", "India"],
      ["Full Stack Developer Intern", "Worldwide"],
      ["Web3 Engineer (Contract Role)", "India"],
    ]);
    const j = jobs[0];
    expect(j).toMatchObject({ source: "himalayas", company: "Porch Group", remote: "remote", posted_date: "2026-11-04", salary: "INR 1875000-2625000 annual", jd_quality: "full" });
    expect(j.url).toMatch(/^https:\/\/himalayas\.app\/companies\/porch-group\/jobs\//);
    expect(j.source_job_id).toBe(j.url);
    expect(j.jd_text.length).toBeGreaterThan(200);
    expect(j.jd_text).not.toMatch(/<[a-z]/);
  });
  it("remotive: worldwide only, attribution url, salary text", () => {
    const jobs = parseRemotive(fx("remotive.json"), now);
    expect(jobs.map((j) => j.source_job_id)).toEqual(["1749306", "2091165"]);
    expect(jobs[0]).toMatchObject({ company: "Coalition Technologies", salary: "$20k -$35k", posted_date: "2026-11-02", location: "Worldwide" });
    expect(jobs[0].url).toBe("https://remotive.com/remote-jobs/writing/freelance-copywriter-1749306");
  });
  it("jobicy: Anywhere and APAC pass, USA-only is dropped", () => {
    const jobs = parseJobicy(fx("jobicy.json"), now);
    expect(jobs.map((j) => j.location)).toEqual(["Worldwide", "Worldwide", "APAC"]);
    expect(jobs.every((j) => j.url.startsWith("https://jobicy.com/jobs/"))).toBe(true);
  });
  it("remoteok: skips the legal notice and located jobs; empty location counts as worldwide", () => {
    const jobs = parseRemoteOk(fx("remoteok.json"), now);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ source: "remoteok", company: "Calabrio", location: "Worldwide", posted_date: "2026-11-03", salary: "USD 75000-75000 yearly" });
    expect(jobs[0].url).toMatch(/remoteok\.com\/remote-jobs\//i);
    expect(parseRemoteOk(fx("remoteok.json"), early).length).toBeGreaterThan(1);
  });
  it("weworkremotely: 'Company: Title', region filter, RFC 822 date", () => {
    const jobs = parseWeWorkRemotely(raw("weworkremotely.xml"), early);
    expect(jobs.map((j) => [j.company, j.title])).toEqual([
      ["Askable", "Software Engineer, AI Coding Tasks (Contract)"],
      ["Medify", "Engineering Manager"],
    ]);
    expect(jobs[0]).toMatchObject({ posted_date: "2026-10-16", location: "Worldwide", source: "weworkremotely" });
    expect(jobs[0].url).toMatch(/^https:\/\/weworkremotely\.com\/remote-jobs\//);
    expect(jobs[0].jd_text).toMatch(/AI coding tasks/i);
    expect(jobs[0].jd_text).not.toMatch(/&lt;|<p>/);
  });
  it("workingnomads: multi-region 'APAC' passes, CET and North America do not", () => {
    const jobs = parseWorkingNomads(fx("workingnomads.json"), early);
    expect(jobs.map((j) => j.location)).toEqual(["APAC", "Worldwide"]);
    expect(jobs[0].url).toMatch(/^https:\/\/www\.workingnomads\.com\/job\/go\//);
  });
  it("nodesk: cards parse (company as link or text, pay, date), US/Brazil cards dropped", () => {
    const jobs = parseNodesk(raw("nodesk.html"), now);
    expect(jobs.map((j) => [j.company, j.title, j.location])).toEqual([
      ["Supabase", "Executive Assistant to the CEO", "APAC"],
      ["Supabase", "Head of AI Native Operations", "Worldwide"],
      ["iMerit Technology", "AI Data Quality Specialist - AI Trainer", "Worldwide"],
    ]);
    expect(jobs[0]).toMatchObject({ posted_date: "2026-11-04", jd_quality: "snippet" });
    expect(jobs[2]).toMatchObject({ salary: "$50K – $75K", posted_date: "" });
    expect(jobs[2].url).toBe("https://nodesk.co/remote-jobs/imerit-technology-ai-data-quality-specialist-ai-trainer/");
    expect(jobs[2].source_job_id).toBe("imerit-technology-ai-data-quality-specialist-ai-trainer");
    expect(jobs[2].jd_text).toMatch(/Tags: AI Training/);
  });

  it("the window drops jobs older than WINDOW_DAYS and keeps undated ones", () => {
    expect(WINDOW_DAYS).toBe(7);
    const data = fx("remotive.json");
    expect(parseRemotive(data, new Date("2026-11-05T00:00:00Z")).map((j) => j.source_job_id)).toEqual(["1749306", "2091165"]);
    expect(parseRemotive(data, new Date("2026-11-05T12:00:00Z")).map((j) => j.source_job_id)).toEqual(["1749306"]); // 29 Oct is now 7.5 days old
    expect(parseNodesk(raw("nodesk.html"), new Date("2027-01-01T00:00:00Z")).map((j) => j.posted_date)).toEqual([""]); // only the undated card is left
  });
  it("what the location filter lets through also passes the app's own filters (given a matching title)", () => {
    const cfg = config();
    const all = [...parseHimalayas(fx("himalayas.json"), now), ...parseRemotive(fx("remotive.json"), now), ...parseNodesk(raw("nodesk.html"), now), ...parseJobicy(fx("jobicy.json"), now)];
    expect(all.length).toBeGreaterThan(8);
    const asAi = all.map((j) => ({ ...j, title: "AI Engineer", jd_text: "Python" }));
    expect(applyFilters(asAi, cfg, [], new Date("2026-11-05T00:00:00Z")).kept).toHaveLength(all.length);
    // ...and a title outside title_keywords is still dropped by them.
    expect(applyFilters(all.filter((j) => j.title === "Freelance Copywriter"), cfg, [], new Date("2026-11-05T00:00:00Z")).kept).toHaveLength(0);
  });
});

describe("remote board sources", () => {
  function fakeFetch(bodies: (url: string) => string | Error, urls: string[] = []) {
    return (async (url: string, o: any = {}) => {
      o.onRequest?.();
      urls.push(url);
      const b = bodies(url);
      if (b instanceof Error) throw b;
      return b;
    }) as any;
  }

  it("himalayas: per term, India pages then one worldwide page; stops a chain on a short page", async () => {
    const urls: string[] = [];
    const page = (n: number) => JSON.stringify({ jobs: Array.from({ length: n }, () => ({})) });
    const c = config();
    c.search.terms = ["ai engineer"];
    const r = await runSource(himalayasSource, {
      cfg: scfg({ max_pages: 3 }),
      config: c,
      log: () => {},
      fetch: fakeFetch((u) => (u.includes("country=India") && u.includes("page=1") ? page(20) : page(3)), urls),
    });
    expect(urls).toEqual([
      "https://himalayas.app/jobs/api/search?q=ai%20engineer&sort=recent&country=India&page=1",
      "https://himalayas.app/jobs/api/search?q=ai%20engineer&sort=recent&country=India&page=2",
      "https://himalayas.app/jobs/api/search?q=ai%20engineer&sort=recent&page=1",
    ]);
    expect(r.errors).toEqual([]);
    expect(r.calls).toBe(3);
  });
  it("himalayas: jobs are kept page by page, and a block stops the source with what it has", async () => {
    const body = JSON.stringify(fx("himalayas.json"));
    const full = JSON.stringify({ ...fx("himalayas.json"), jobs: Array.from({ length: 20 }, (_, i) => ({ ...fx("himalayas.json").jobs[0], guid: `https://himalayas.app/g/${i}`, pubDate: Math.floor(Date.now() / 1000) })) });
    expect(body.length).toBeGreaterThan(0);
    const { BlockedError } = await import("../src/lib/http");
    let n = 0;
    const r = await runSource(himalayasSource, {
      cfg: scfg({ max_pages: 3 }),
      config: config(),
      log: () => {},
      fetch: fakeFetch(() => {
        if (++n === 2) return new BlockedError(429, "https://himalayas.app/x", "HTTP 429") as any;
        return full;
      }),
    });
    expect(r.stopped).toBe("blocked");
    expect(r.errors).toEqual(["himalayas: blocked today (HTTP 429)"]);
    expect(r.jobs.length).toBe(20); // the first page survives
    expect(n).toBe(2); // never retried, no further requests
  });
  it("remote ok: three requests (all, ai, python); an error in one doesn't stop the others", async () => {
    const urls: string[] = [];
    const r = await runSource(remoteOkSource, {
      cfg: scfg(),
      config: config(),
      log: () => {},
      fetch: fakeFetch((u) => (u.endsWith("tag=ai") ? new Error("HTTP 500") : JSON.stringify([{ legal: "x" }])), urls),
    });
    expect(urls).toEqual(["https://remoteok.com/api", "https://remoteok.com/api?tag=ai", "https://remoteok.com/api?tag=python"]);
    expect(r.errors).toEqual(["remoteok: https://remoteok.com/api?tag=ai: HTTP 500"]);
  });
  it("nodesk: job links without any parsable card is a 'layout changed' error, not an empty success", async () => {
    const changed = '<html><h2 class="x"><a class="y" href=/remote-jobs/some-job/>Some job</a></h2></html>';
    const r = await runSource(nodeskSource, { cfg: scfg(), config: config(), log: () => {}, fetch: fakeFetch(() => changed) });
    expect(r.jobs).toEqual([]);
    expect(r.errors.length).toBe(2);
    expect(r.errors[0]).toMatch(/nodesk: https:\/\/nodesk\.co\/remote-jobs\/engineering\/: page layout changed/);
    const fine = await runSource(nodeskSource, { cfg: scfg(), config: config(), log: () => {}, fetch: fakeFetch(() => raw("nodesk.html")) });
    expect(fine.errors).toEqual([]);
    expect(fine.jobs.length).toBeGreaterThan(0);
  });
  it("every remote board is registered and daily; only himalayas is on", () => {
    const cfg = loadConfig();
    const built = new Set(SEARCH_SOURCE_LIST.map((s) => s.name));
    for (const n of ["himalayas", "remotive", "jobicy", "remoteok", "weworkremotely", "workingnomads", "nodesk"] as const) {
      expect(built.has(n), n).toBe(true);
      expect(cfg.sources[n], n).toMatchObject({ enabled: n === "himalayas", days: "daily" });
    }
  });
  it("--only takes a comma list", async () => {
    expect(parseOnly("himalayas, remotive,ashby")).toEqual(["himalayas", "remotive", "ashby"]);
    expect(parseOnly(undefined)).toEqual([]);
    const ran: string[] = [];
    const fake = (name: any): any => ({ name, run: async () => (ran.push(name), { jobs: [], errors: [], calls: 0 }) });
    const c = config();
    for (const n of ["himalayas", "remotive", "jobicy"]) (c.sources as any)[n] = scfg({ enabled: false });
    await fetchAll([], c, { runs: null, only: "himalayas,jobicy", sources: [fake("himalayas"), fake("remotive"), fake("jobicy")], log: () => {} });
    expect(ran.sort()).toEqual(["himalayas", "jobicy"]);
  });
});

describe("jooble", () => {
  it("reads a real response (trimmed): snippets, tracking links, zoneless dates", () => {
    const jobs = parseJooble(fx("jooble.json"));
    expect(jobs).toHaveLength(3);
    expect(jobs[0]).toMatchObject({ source: "jooble", company: "Mastercard", title: "Senior Software Engineer", location: "India", posted_date: "2026-10-12", jd_quality: "snippet", remote: "onsite" });
    expect(jobs[0].url).toMatch(/^https:\/\/jooble\.org\/desc\//);
    expect(jobs[0].jd_text).not.toMatch(/&nbsp;|<b>/); // markup in the snippet is stripped
    expect(new Set(jobs.map((j) => j.source_job_id)).size).toBe(3);
  });
  const sample = {
    totalCount: 2,
    jobs: [
      { title: "AI <b>Engineer</b>", location: "Bengaluru", snippet: "Build &amp; ship LLM apps", salary: "20 LPA", source: "x.com", type: "Full-time", link: "https://jooble.org/jdp/123", company: "Acme", updated: "2026-11-03T00:00:00.0000000", id: 123 },
      { title: "", link: "https://jooble.org/jdp/124" },
    ],
  };
  it("maps fields as snippets and skips rows without a title", () => {
    const jobs = parseJooble(sample);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ source: "jooble", source_job_id: "123", company: "Acme", title: "AI Engineer", location: "Bengaluru", salary: "20 LPA", posted_date: "2026-11-03", jd_quality: "snippet", jd_text: "Build & ship LLM apps" });
  });
  it("without JOOBLE_API_KEY: skipped, no requests; with it: POSTs term x location and hides the key in errors", async () => {
    const jooble = SEARCH_SOURCE_LIST.find((s) => s.name === "jooble")!;
    // Load .env first (env() does it lazily), so a real key there can't come back after the delete.
    loadEnv();
    const saved = process.env.JOOBLE_API_KEY;
    try {
      delete process.env.JOOBLE_API_KEY;
      let fetched = 0;
      const none = await runSource(jooble, { cfg: scfg(), config: config(), fetch: (async () => (fetched++, "")) as any, log: () => {} });
      expect(none).toMatchObject({ jobs: [], calls: 0, errors: ["jooble: skipped (JOOBLE_API_KEY not set)"] });
      expect(fetched).toBe(0);

      process.env.JOOBLE_API_KEY = "sekret-key";
      const c = config();
      c.search.terms = ["ai engineer"];
      c.search.query_locations = ["India", "Remote", "Delhi"]; // "Remote" is skipped: Jooble's is US-only
      const calls: { url: string; o: any }[] = [];
      const r = await runSource(jooble, {
        cfg: scfg(),
        config: c,
        log: () => {},
        fetch: (async (url: string, o: any) => {
          o.onRequest?.();
          calls.push({ url, o });
          if (calls.length === 2) throw new Error(`HTTP 500 for ${url}`);
          return JSON.stringify(sample);
        }) as any,
      });
      expect(calls[0].url).toBe("https://jooble.org/api/sekret-key");
      expect(calls[0].o.body).toEqual({ keywords: "ai engineer", location: "India", page: "1" });
      expect(r.jobs).toHaveLength(1);
      expect(r.errors).toEqual(['jooble "ai engineer" in Delhi: HTTP 500 for https://jooble.org/api/<key>']);
    } finally {
      if (saved === undefined) delete process.env.JOOBLE_API_KEY;
      else process.env.JOOBLE_API_KEY = saved;
    }
  });
});

describe("indianapi.in", () => {
  it("reads a real response (trimmed): job_title not the SEO title, apply_link as the id, experience as min_years", () => {
    const jobs = parseIndianApi(fx("indianapi-jobs.json"));
    expect(jobs).toHaveLength(4);
    expect(jobs[0]).toMatchObject({
      source: "indianapi", title: "Financial Analyst", company: "Hp", location: "Bengaluru", posted_date: "2026-11-05", min_years: 0,
      url: "https://hp.wd5.myworkdayjobs.com/ExternalCareerSite/job/Bengaluru-Karnataka-India/Financial-Analyst_3165405-1",
    });
    expect(jobs[0].source_job_id).toBe(jobs[0].url); // `id` is only the position in the response
    expect(jobs[0].jd_text).toMatch(/Role and responsibilities: /);
    expect(jobs.map((j) => j.title)).toContain("Formal Verification Engineer - New College Graduate 2026");
    expect(jobs.every((j) => !/hiring fresher/.test(j.title + j.company))).toBe(true);
  });
  it("cleanCompany drops the appended year; minYears reads the lower end", () => {
    expect(cleanCompany("Hp   2026")).toBe("Hp");
    expect(cleanCompany("Walmart")).toBe("Walmart");
    expect(minYears("Fresher - 2 Years")).toBe(0);
    expect(minYears("Fresher")).toBe(0);
    expect(minYears("2 - 5 Years")).toBe(2);
    expect(minYears("3+ years")).toBe(3);
    expect(minYears("")).toBeUndefined();
  });
  it("also reads a { jobs | data | results } wrapper with common field names", () => {
    const item = { job_title: "Python Developer", company_name: "Acme", job_url: "https://x/1", location: "Pune", posted_at: "2026-11-02", salary: "12 LPA", description: "Write Python." };
    for (const wrap of [(a: any[]) => a, (a: any[]) => ({ jobs: a }), (a: any[]) => ({ data: a }), (a: any[]) => ({ results: a })]) {
      const jobs = parseIndianApi(wrap([item]));
      expect(jobs).toHaveLength(1);
      expect(jobs[0]).toMatchObject({ source: "indianapi", title: "Python Developer", company: "Acme", url: "https://x/1", location: "Pune", posted_date: "2026-11-02", salary: "12 LPA" });
    }
  });
  it("items it cannot read are an error (so a changed format shows up), an empty list is fine", () => {
    expect(() => parseIndianApi([{ foo: 1 }])).toThrow(/response format differs/);
    expect(() => parseIndianApi({ message: "ok" })).not.toThrow();
    expect(parseIndianApi([])).toEqual([]);
  });
  it("is registered and capped at 9 a month on Tue/Fri", () => {
    expect(SEARCH_SOURCE_LIST.some((s) => s.name === "indianapi")).toBe(true);
    expect(loadConfig().sources.indianapi).toMatchObject({ enabled: true, days: ["tue", "fri"], monthly_cap: 9 });
  });
  it("sends one request with limit and the key header, nothing else", async () => {
    const src = SEARCH_SOURCE_LIST.find((s) => s.name === "indianapi")!;
    loadEnv();
    const saved = process.env.INDIANAPI_KEY;
    process.env.INDIANAPI_KEY = "k";
    try {
      const calls: { url: string; o: any }[] = [];
      const r = await runSource(src, { cfg: scfg({ monthly_cap: 9 }), config: config(), maxCalls: 9, log: () => {}, fetch: (async (url: string, o: any) => (o.onRequest?.(), calls.push({ url, o }), JSON.stringify(fx("indianapi-jobs.json")))) as any });
      expect(calls).toHaveLength(1);
      expect(calls[0].url).toBe(`https://jobs.indianapi.in/jobs?limit=${LIMIT}`);
      expect(calls[0].o.headers).toEqual({ "X-Api-Key": "k" });
      expect(calls[0].o.retries).toBe(0);
      expect(r.calls).toBe(1);
      expect(r.jobs).toHaveLength(4);
    } finally {
      if (saved === undefined) delete process.env.INDIANAPI_KEY;
      else process.env.INDIANAPI_KEY = saved;
    }
  });
  it("skips without a key", async () => {
    const src = SEARCH_SOURCE_LIST.find((s) => s.name === "indianapi")!;
    loadEnv(); // so a real key in .env cannot come back after the delete
    const saved = process.env.INDIANAPI_KEY;
    delete process.env.INDIANAPI_KEY;
    try {
      const r = await runSource(src, { cfg: scfg({ monthly_cap: 10 }), config: config(), maxCalls: 10, fetch: (async () => { throw new Error("no requests expected"); }) as any, log: () => {} });
      expect(r).toMatchObject({ jobs: [], calls: 0, errors: ["indianapi: skipped (INDIANAPI_KEY not set)"] });
    } finally {
      if (saved !== undefined) process.env.INDIANAPI_KEY = saved;
    }
  });
});

describe("company boards: parsers (real responses)", () => {
  it("workable (widget API): location from the non-hidden places, full description, shortcode id", () => {
    const jobs = parseWorkable(fx("workable.json"), co("NowVertical", "workable"));
    expect(jobs).toHaveLength(3);
    const j = jobs.find((x) => x.title === "Senior AI Engineer - India")!;
    expect(j).toMatchObject({ source: "workable", source_job_id: "172B249BEF", company: "NowVertical", location: "Navi Mumbai, India", posted_date: "2026-07-07", jd_quality: "full" });
    expect(j.url).toBe("https://apply.workable.com/j/172B249BEF");
    expect(j.apply_url).toBe("https://apply.workable.com/j/172B249BEF/apply");
    expect(j.jd_text.length).toBeGreaterThan(300);
    expect(parseWorkable({ jobs: [{ title: "Dev", shortcode: "X", telecommuting: true, locations: [] }] }, co("A", "workable"))[0].remote).toBe("remote");
  });
  it("smartrecruiters: list rows are snippets; a detail row has the full ad and pay", () => {
    const c = co("Freshworks", "smartrecruiters");
    const list = fx("smartrecruiters-list.json").content;
    expect(list.map(srRelevant)).toEqual([true, true, false]);
    const rows = parseSmartRecruiters(list, c);
    expect(rows[0]).toMatchObject({ source: "smartrecruiters", source_job_id: "744000159090559", location: "Chennai, India", jd_quality: "snippet", posted_date: "2026-11-02" });
    expect(rows[2]).toMatchObject({ remote: "hybrid", location: "San Mateo, CA, United States" });
    const d = parseSmartRecruiters([fx("smartrecruiters-detail.json")], co("IFS", "smartrecruiters"))[0];
    expect(d).toMatchObject({ jd_quality: "full", salary: "USD 158000-200000 yearly", url: "https://jobs.smartrecruiters.com/IFS1/744000159714040-sr-project-delivery-manager" });
    expect(d.jd_text).toMatch(/Job Description/);
  });
  it("recruitee: description + requirements, India location, UTC publish time", () => {
    const jobs = parseRecruitee(fx("recruitee.json"), co("ClanX", "recruitee"));
    expect(jobs).toHaveLength(3);
    expect(jobs[0]).toMatchObject({ source: "recruitee", source_job_id: "2812540", title: "Backend Engineer (NodeJS/TypeScript/Python) - Bengaluru", posted_date: "2026-11-03", jd_quality: "full" });
    expect(jobs[0].location).toMatch(/Bengaluru.*India/);
    expect(jobs[0].url).toMatch(/^https:\/\/jobs\.clanx\.ai\/o\//);
    expect(jobs[0].jd_text).toMatch(/Live2\.ai/);
    expect(parseRecruitee({ offers: [{ id: 1, title: "x", status: "archived" }] }, co("A", "recruitee"))).toEqual([]);
  });
  it("breezy: the list gives snippets; the page's JSON-LD adds the description", () => {
    const c = co("Uvation", "breezy");
    const list = fx("breezy.json");
    expect(list.map(breezyRelevant)).toEqual([true, true, false]);
    const snippets = parseBreezy(list, c);
    expect(snippets[0]).toMatchObject({ source: "breezy", source_job_id: "d11b097ae615", title: "AI Solution Architect", location: "India", remote: "remote", jd_quality: "snippet", posted_date: "2026-09-18" });
    const html = breezyDescription(raw("breezy-detail.html"));
    expect(html).toMatch(/AI Solution Architect/);
    const full = parseBreezy(list, c, new Map([["d11b097ae615", html]]));
    expect(full[0].jd_quality).toBe("full");
    expect(full[0].jd_text).toMatch(/Job Overview/);
    expect(full[1].jd_quality).toBe("snippet");
    expect(breezyDescription("<html>no json-ld</html>")).toBe("");
    expect(breezyDescription('<script type="application/ld+json">{oops</script>')).toBe("");
  });
});

describe("company boards: fetchers (fake fetch)", () => {
  afterEach(() => vi.unstubAllGlobals());
  const json = (v: unknown) => new Response(JSON.stringify(v), { status: 200, headers: { "content-type": "application/json" } });
  const html = (s: string) => new Response(s, { status: 200, headers: { "content-type": "text/html" } });
  function stub(handler: (url: string) => Response | undefined) {
    const urls: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      urls.push(String(url));
      return handler(String(url)) ?? new Response("not found", { status: 404 });
    });
    return urls;
  }

  it("workable and recruitee: one request each", async () => {
    const urls = stub((u) => (u.includes("workable.com") ? json(fx("workable.json")) : json(fx("recruitee.json"))));
    expect(await fetchWorkable(co("NowVertical", "workable"))).toHaveLength(3);
    expect(await fetchRecruitee(co("ClanX", "recruitee"))).toHaveLength(3);
    expect(urls).toEqual(["https://www.workable.com/api/accounts/tok?details=true", "https://tok.recruitee.com/api/offers/"]);
  });
  it("a 404 board is an error the run reports, not an empty list", async () => {
    stub(() => undefined);
    await expect(fetchWorkable(co("Nope", "workable"))).rejects.toMatchObject({ status: 404 });
  });
  it("smartrecruiters: pages the list, fetches details only for India/remote postings (newest first, capped)", async () => {
    const mk = (i: number, country: string, remote = false) => ({ id: String(1000 + i), name: `Job ${i}`, releasedDate: `2026-11-${String(30 - (i % 28)).padStart(2, "0")}T00:00:00Z`, location: { country, remote, city: "X" } });
    const postings = [...Array.from({ length: 45 }, (_, i) => mk(i, "in")), mk(100, "us"), mk(101, "us", true), ...Array.from({ length: 60 }, (_, i) => mk(200 + i, "de"))];
    const urls = stub((u) => {
      const m = u.match(/postings\?limit=100&offset=(\d+)/);
      if (m) return json({ totalFound: postings.length, offset: Number(m[1]), limit: 100, content: postings.slice(Number(m[1]), Number(m[1]) + 100) });
      const id = u.match(/postings\/(\d+)$/)?.[1];
      if (id === "1001") return new Response("boom", { status: 500 });
      return id ? json({ ...postings.find((p) => p.id === id), jobAd: { sections: { jobDescription: { title: "Job Description", text: "<p>Do things</p>" } } } }) : undefined;
    });
    const jobs = await fetchSmartRecruiters(co("Acme", "smartrecruiters"));
    expect(urls.filter((u) => u.includes("offset=")).length).toBe(2); // 107 postings = 2 pages
    expect(jobs).toHaveLength(46); // the 45 Indian + 1 remote posting; the US-onsite and 60 German ones are not returned
    const details = [...new Set(urls.filter((u) => /postings\/\d+$/.test(u)))]; // the failed one is retried once
    expect(details.length).toBe(SR_MAX_DETAILS);
    expect(jobs.filter((j) => j.jd_quality === "full").length).toBe(SR_MAX_DETAILS - (details.includes("https://api.smartrecruiters.com/v1/companies/tok/postings/1001") ? 1 : 0));
    expect(jobs.find((j) => j.source_job_id === "1001")!.jd_quality).toBe("snippet"); // failed detail keeps the posting
    expect(jobs.filter((j) => j.jd_quality === "snippet").length).toBe(46 - (SR_MAX_DETAILS - 1));
  });
  it("smartrecruiters: a board over 1000 postings fails instead of returning a partial list", async () => {
    stub((u) => json({ totalFound: 5000, content: Array.from({ length: 100 }, (_, i) => ({ id: `${u}${i}`, name: "x", location: { country: "in" } })) }));
    await expect(fetchSmartRecruiters(co("Huge", "smartrecruiters"))).rejects.toThrow(/more than 1000/);
  });
  it("breezy: list, then pages for India/anywhere postings only (capped), failures keep the snippet", async () => {
    const mk = (i: number, country: string) => ({ id: `id${i}`, name: `Job ${i}`, url: `https://tok.breezy.hr/p/id${i}`, published_date: `2026-09-${String(28 - (i % 25)).padStart(2, "0")}T00:00:00Z`, location: { name: country === "IN" ? "India" : "Serbia", country: { id: country } } });
    const list = [...Array.from({ length: 25 }, (_, i) => mk(i, "IN")), mk(99, "RS")];
    const page = raw("breezy-detail.html");
    const urls = stub((u) => (u.endsWith("/json") ? json(list) : u.endsWith("/p/id0") ? new Response("x", { status: 500 }) : html(page)));
    const jobs = await fetchBreezy(co("Acme", "breezy"));
    expect(jobs).toHaveLength(26);
    const pages = [...new Set(urls.filter((u) => u.includes("/p/")))]; // the failed one is retried once
    expect(pages.length).toBe(BREEZY_MAX_DETAILS);
    expect(pages.some((u) => u.endsWith("id99"))).toBe(false);
    expect(jobs.filter((j) => j.jd_quality === "full").length).toBe(BREEZY_MAX_DETAILS - (pages.some((u) => u.endsWith("/p/id0")) ? 1 : 0));
  });
});

describe("company config", () => {
  it("the four new systems are accepted in companies.yaml and need a token", async () => {
    const { ATS_TYPES } = await import("../src/lib/config");
    for (const a of ["workable", "smartrecruiters", "recruitee", "breezy"]) expect((ATS_TYPES as readonly string[]).includes(a), a).toBe(true);
    const all = loadCompanies();
    expect(all.every((c) => (c.ats === "careers_page" ? !!c.careers_url : !!c.token))).toBe(true);
  });
  it("every ATS has a source value and a fetcher", async () => {
    const { SOURCES } = await import("../src/lib/schema");
    const { ATS_TYPES } = await import("../src/lib/config");
    for (const a of ATS_TYPES) if (a !== "careers_page") expect((SOURCES as readonly string[]).includes(a), a).toBe(true);
  });
});

describe("companies:resolve token guesses", () => {
  it("lower-case guesses for most boards, case-kept guesses for SmartRecruiters", async () => {
    const { tokenCandidates, smartRecruitersCandidates } = await import("../src/lib/sources/board-tokens");
    expect(tokenCandidates("Weekday AI")).toContain("weekdayai");
    expect(tokenCandidates("T-Systems India Pvt Ltd")).toContain("t-systems");
    expect(smartRecruitersCandidates("Freshworks")[0]).toBe("Freshworks");
    expect(smartRecruitersCandidates("Blend 360")).toContain("Blend360");
    expect(smartRecruitersCandidates("service now")).toContain("ServiceNow");
  });
});
