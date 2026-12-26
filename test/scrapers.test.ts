/**
 * The custom scrapers (Instahyre, YC jobs,
 * Arc.dev, Cutshort, Wellfound, Built In, Internshala, Foundit) and
 * FreeJobAlert in the government pipeline. Parsers run against
 * trimmed REAL pages
 * (test/fixtures/scrapers); sources against a fake `fetch`. Each parser also
 * has a "page changed" test: the structure it reads is missing → a
 * "layout changed: ..." error, never an empty success.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadConfig, SourceConfigSchema } from "../src/lib/config";
import { applyFilters } from "../src/lib/filters";
import { isFreeJobAlert, parseListingPage } from "../src/lib/govt/sources";
import { BlockedError, blockReason } from "../src/lib/http";
import { runSource, type Source } from "../src/lib/sources/framework";
import { SEARCH_SOURCE_LIST } from "../src/lib/sources/registry";
import {
  arcdevSource, builtinSource, cutshortSource, expLine, founditSource, instahyreSkills, instahyreSource, internshalaSource, parseArc, parseBuiltIn, parseCutshort,
  parseFoundit, parseInstahyre, parseInternshala, parseWellfound, parseYc, relativeDate, SCRAPER_SOURCES, wellfoundSource, ycLocation, ycSource,
} from "../src/lib/sources/scrapers";

const raw = (f: string) => readFileSync(join(__dirname, "fixtures", "scrapers", f), "utf8");
const fx = (f: string) => JSON.parse(raw(f));
const now = new Date("2026-11-05T02:00:00Z"); // the day the fixtures were captured
// Sources drop old postings by today's date, so the clock stays on that day
// (only Date: the pacing and time-budget timers are real).
beforeEach(() => void vi.useFakeTimers({ now, toFake: ["Date"] }));
afterEach(() => void vi.useRealTimers());
const scfg = (p: object = {}) => SourceConfigSchema.parse({ enabled: true, delay_ms: [0, 0], ...p });
const config = () => structuredClone(loadConfig());

function fakeFetch(bodies: (url: string, opts: any) => string | Error, seen: { url: string; opts: any }[] = []) {
  return (async (url: string, o: any = {}) => {
    o.onRequest?.();
    seen.push({ url, opts: o });
    const b = bodies(url, o);
    if (b instanceof Error) throw b;
    return b;
  }) as any;
}
const run = (src: Source, fetch: any, cfg = scfg(), c = config()) => runSource(src, { cfg, config: c, log: () => {}, fetch });

describe("helpers", () => {
  it("relativeDate reads the age labels the sites use", () => {
    expect(relativeDate("Today", now)).toBe("2026-11-05");
    expect(relativeDate("8 hours ago", now)).toBe("2026-11-05");
    expect(relativeDate("Yesterday", now)).toBe("2026-11-04");
    expect(relativeDate("Reposted 3 Days Ago", now)).toBe("2026-11-02");
    expect(relativeDate("2 weeks ago", now)).toBe("2026-10-22");
    expect(relativeDate("about 2 months", now)).toBe("2026-09-06");
    expect(relativeDate("over 1 year", now)).toBe("2025-11-05");
    expect(relativeDate("30+ Days Ago", now)).toBe("2026-10-06");
    expect(relativeDate("", now)).toBe("");
    expect(relativeDate("Actively hiring", now)).toBe("");
  });
  it("expLine writes a minimum the max_years_required filter reads, rounding down", () => {
    expect(expLine(4)).toBe("Experience: 4+ years of experience");
    expect(expLine(1.5)).toBe("Experience: 1+ years of experience"); // never "5+"
    expect(expLine("3+ years")).toBe("Experience: 3+ years of experience");
    expect(expLine("1 year(s)")).toBe("Experience: 1+ years of experience");
    expect(expLine("Any (new grads ok)")).toBe("");
    expect(expLine("No experience required")).toBe("");
    expect(expLine(0)).toBe("");
    expect(expLine(null)).toBe("");
  });
  it("instahyreSkills turns role terms into skills", () => {
    expect(instahyreSkills(["AI engineer", "GenAI developer", "LLM engineer", "agentic AI developer", "Python developer", "python"])).toEqual(["AI", "GenAI", "LLM", "agentic AI", "Python"]);
  });
  it("ycLocation keeps places in India and open remote jobs only", () => {
    expect(ycLocation("Bengaluru, KA, IN / Bengaluru, Karnataka, IN / IN")).toMatchObject({ ok: true, remote: "onsite" });
    expect(ycLocation("IN / Remote (IN)")).toMatchObject({ ok: true, remote: "remote", location: "India / Remote (India)" });
    expect(ycLocation("US / IN / SG / Remote", "Will sponsor")).toMatchObject({ ok: true, location: "India / Remote" });
    expect(ycLocation("South East Asia & India").ok).toBe(true);
    expect(ycLocation("Remote", "US citizenship/visa not required")).toMatchObject({ ok: true, remote: "remote", location: "Remote" });
    expect(ycLocation("Remote", "US citizen/visa only").ok).toBe(false);
    expect(ycLocation("Remote (US)").ok).toBe(false);
    expect(ycLocation("San Francisco, CA, US / New York, NY, US").ok).toBe(false);
  });
  it("Internshala: a reCAPTCHA script isn't a block", () => {
    const page = `<html><head><title>Python/Django Jobs</title><script src="https://www.google.com/recaptcha/enterprise.js?render=x"></script><script>var recaptcha = 1;</script></head><body>${raw("internshala.html")}</body></html>`;
    expect(blockReason(200, page, "text/html")).toBeUndefined();
    expect(blockReason(200, "<html><title>Just a moment...</title></html>", "text/html")).toBe("challenge/CAPTCHA page");
  });
});

describe("parsers (real pages)", () => {
  it("instahyre: India jobs, Work From Home → remote in India, no dates", () => {
    const jobs = parseInstahyre(fx("instahyre.json"));
    expect(jobs.length).toBe(8);
    expect(jobs[0]).toMatchObject({ source: "instahyre", source_job_id: "427622", title: "AI Engineer (AI / ML)", company: "Swimlane", location: "India (remote)", remote: "remote", posted_date: "", jd_quality: "snippet" });
    expect(jobs[0].url).toBe("https://www.instahyre.com/job-427622-ai-engineer-ai-ml-at-swimlane-work-from-home/");
    expect(jobs.find((j) => j.company === "Straive")?.location).toBe("Gurgaon, Hyderabad, Pune");
    expect(jobs[0].jd_text).toMatch(/Skills: /);
  });
  it("yc: the India page keeps India/open-remote jobs posted in the last 30 days", () => {
    const jobs = parseYc(raw("yc.html"), now);
    expect(jobs.map((j) => j.title)).toEqual(["Principal Engineer – CPU Hardware Telemetry & Silicon Security"]);
    expect(jobs[0]).toMatchObject({ source: "yc", company: "Cyble", location: "India / Remote", posted_date: "2026-10-22", salary: "$200K - $400K" });
    expect(jobs[0].url).toMatch(/^https:\/\/www\.ycombinator\.com\/companies\/cyble\/jobs\//);
    expect(jobs[0].jd_text).toMatch(/6\+ years of experience/);
    // Ages are relative to the fetch ("8 months"), so older India jobs on the page fall outside the window.
    expect(raw("yc.html")).toContain("QA / Hardware Test Engineer");
    expect(jobs.some((j) => /QA \/ Hardware/.test(j.title))).toBe(false);
  });
  it("arcdev: arcJobs and externalJobs, worldwide or India only, last 7 days", () => {
    const jobs = parseArc(raw("arcdev.html"), now);
    expect(jobs.length).toBe(5);
    const flex = jobs.find((j) => j.company === "Flexiple")!;
    expect(flex).toMatchObject({ source: "arcdev", source_job_id: "ma31neeg1n", title: "Machine Learning Engineer", location: "India", remote: "remote", posted_date: "2026-11-04" });
    expect(flex.url).toBe("https://arc.dev/remote-jobs/j/flexiple-machine-learning-engineer-ma31neeg1n");
    const own = jobs.find((j) => j.company === "Arc.dev client")!;
    expect(own.url).toMatch(/^https:\/\/arc\.dev\/remote-jobs\/details\//);
    expect(own.location).toBe("Worldwide");
    expect(own.salary).toMatch(/^USD \d+-\d+ yearly$/);
    expect(jobs.some((j) => j.jd_text.includes("Open to: US"))).toBe(false);
  });
  it("cutshort: React Query state, full descriptions, remote types, 30-day window", () => {
    const jobs = parseCutshort(raw("cutshort.html"), now);
    expect(jobs.length).toBe(6);
    expect(jobs[0]).toMatchObject({ source: "cutshort", source_job_id: "6ae5e1b775dc1ed6bcc79653", company: "CNV AI Labs Inc", location: "India (remote)", remote: "remote", posted_date: "2026-10-31", salary: "₹2L - ₹3.5L / yr", jd_quality: "full" });
    expect(jobs.find((j) => j.remote === "hybrid")?.location).toBe("Bengaluru (Bangalore), India (remote)");
    expect(jobs.find((j) => j.company === "MindBridge")).toMatchObject({ remote: "onsite", location: "Hyderabad, Chennai" });
    expect(jobs.find((j) => j.company === "MindBridge")!.jd_text).toMatch(/Experience: 10\+ years of experience/);
    expect(parseCutshort(raw("cutshort.html"), new Date("2026-11-15T00:00:00Z")).length).toBeLessThan(6);
  });
  it("wellfound: Apollo cache, company from StartupResult, page count for paging", () => {
    const { jobs, pageCount } = parseWellfound(raw("wellfound.html"), now);
    expect(pageCount).toBe(56);
    expect(jobs.length).toBe(7);
    const rr = jobs.find((j) => j.company === "Round Robin Solutions")!;
    expect(rr).toMatchObject({ source: "wellfound", source_job_id: "4943157", title: "AI Engineer", location: "New Delhi; Remote (India)", remote: "hybrid", posted_date: "2026-10-30" });
    expect(rr.url).toBe("https://wellfound.com/jobs/4943157-ai-engineer");
    expect(rr.jd_text).toMatch(/2\+ years of experience/);
    expect(jobs.find((j) => j.source_job_id === "4129463")).toMatchObject({ company: "SquareYards", remote: "onsite", salary: "₹8L – ₹10L • No equity" });
  });
  it("builtin: cards in India; senior/expert dropped; tooltip locations decoded", () => {
    const { jobs, cards } = parseBuiltIn(raw("builtin.html"), now);
    expect(cards).toBe(6);
    expect(jobs.map((j) => j.source_job_id)).toEqual(["12072166"]);
    expect(jobs[0]).toMatchObject({ source: "builtin", company: "Cisco", location: "Bangalore, Bengaluru Urban, Karnataka, India", remote: "onsite", posted_date: "2026-11-04" });
    expect(jobs[0].url).toBe("https://builtin.com/job/software-engineer-backend-python-go-distributed-systems-cloud-2-4-years/12072166");
    expect(jobs[0].jd_text).toMatch(/Level: Mid level/);
    expect(jobs[0].jd_text).toMatch(/Top skills: /);
  });
  it("internshala: job cards (not internships), Work from home → remote in India, yearly CTC", () => {
    const jobs = parseInternshala(raw("internshala.html"), now);
    expect(jobs.length).toBe(7);
    expect(jobs[0]).toMatchObject({ source: "internshala", source_job_id: "3328815", title: "Software Developer", posted_date: "2026-11-05", remote: "onsite" });
    expect(jobs[0].location).toMatch(/^Chandigarh, .*Mohali/);
    expect(jobs.find((j) => j.company === "Desnor Destination")).toMatchObject({ location: "India (remote)", remote: "remote", salary: "₹ 3,00,000 - 4,50,000 per year" });
    expect(jobs.find((j) => j.company === "InstaAstro")!.jd_text).toMatch(/1\+ years of experience/);
    // An internship card in the same list is skipped.
    const withIntern = raw("internshala.html").replace('employment_type="job"', 'employment_type="internship"');
    expect(parseInternshala(withIntern, now).length).toBe(6);
  });
  it("foundit: middleware JSON, experience range, apply link to the original board", () => {
    const jobs = parseFoundit(fx("foundit.json"), now);
    expect(jobs.length).toBe(5);
    expect(jobs[0]).toMatchObject({ source: "foundit", source_job_id: "69713904", company: "Gomla", location: "Coimbatore, India", posted_date: "2026-11-04", salary: "" });
    expect(jobs[0].url).toBe("https://www.foundit.in/job/python-developer-walk-in-drive-gomla-coimbatore-india-69713904");
    expect(jobs[0].apply_url).toMatch(/^https:\/\/www\.linkedin\.com\/jobs\/view\//);
    expect(jobs[0].jd_text).toMatch(/3\+ years of experience/);
  });
  it("the experience line makes the existing filter drop jobs asking for more than max_years_required", () => {
    // Pinned so the test doesn't follow the setting in config.yaml.
    const c = config();
    c.search.max_years_required = 3;
    const r = applyFilters(parseFoundit(fx("foundit.json"), now), c, [], now);
    expect(r.dropped.find((d) => d.job.company === "DeltaCubes Technology")?.reason).toBe("asks for 4+ years (> max_years_required)");
    expect(r.kept.some((j) => j.company === "Gomla")).toBe(true); // 3+ is within 3
  });
});

describe("page changed → clear error, not empty rows", () => {
  const cases: [string, () => unknown, RegExp][] = [
    ["instahyre", () => parseInstahyre({} as any), /layout changed: Instahyre response has no objects array/],
    ["instahyre fields", () => parseInstahyre({ objects: [{ name: "x" }] } as any), /layout changed: Instahyre jobs have no id/],
    ["yc", () => parseYc(raw("yc.html").replace("data-page=", "data-x=")), /layout changed: no Inertia data-page/],
    ["yc list", () => parseYc(raw("yc.html").replace(/jobPostings/g, "postings")), /layout changed: YC data-page has no props.jobPostings/],
    ["arcdev", () => parseArc(raw("arcdev.html").replace(/externalJobs|arcJobs/g, "x")), /layout changed: Arc.dev pageProps has no arcJobs\/externalJobs/],
    ["arcdev no next data", () => parseArc("<html><body>Remote jobs</body></html>"), /layout changed: no __NEXT_DATA__ script/],
    ["cutshort", () => parseCutshort(raw("cutshort.html").replace('"jobListData"', '"jobList"')), /layout changed: Cutshort has no jobListData query/],
    ["cutshort fields", () => parseCutshort(raw("cutshort.html").replace(/"headline"/g, '"heading"')), /layout changed: Cutshort jobs have no _id\/headline\/publicUrl/],
    ["wellfound", () => parseWellfound(raw("wellfound.html").replace(/seoLandingPageJobSearchResults/g, "searchResults")), /layout changed: Wellfound ROOT_QUERY.talent has no seoLandingPageJobSearchResults/],
    ["wellfound listings", () => parseWellfound(raw("wellfound.html").replace(/"highlightedJobListings"/g, '"listings"')), /layout changed: Wellfound results have no StartupResult/],
    ["builtin", () => parseBuiltIn(raw("builtin.html").replace(/<div id="job-card-/g, '<div id="card-')), /layout changed: Built In page lists jobs but has no job-card divs/],
    ["builtin title", () => parseBuiltIn(raw("builtin.html").replace(/data-id="job-card-title"/g, 'data-id="title"')), /layout changed: Built In job cards have no title link/],
    ["internshala", () => parseInternshala(raw("internshala.html").replace(/individual_internship/g, "card")), /layout changed: Internshala page has no individual_internship cards/],
    ["internshala title", () => parseInternshala(raw("internshala.html").replace(/job-title-href/g, "title")), /layout changed: Internshala cards have no internshipId\/job-title-href/],
    ["foundit", () => parseFoundit({ jobSearchResponse: {} } as any), /layout changed: Foundit response has no jobSearchResponse.data/],
    ["foundit fields", () => parseFoundit({ jobSearchResponse: { data: [{ name: "x" }] } } as any), /layout changed: Foundit jobs have no jobId/],
  ];
  for (const [name, f, re] of cases) it(name, () => expect(f).toThrow(re));

  it("through the runner: the error is logged per page and the source's other pages still run", async () => {
    const changed = "<html><body>no data here</body></html>";
    const r = await run(cutshortSource, fakeFetch((u) => (u.endsWith("/python-jobs") ? raw("cutshort.html") : changed)));
    expect(r.errors.length).toBe(3);
    expect(r.errors[0]).toMatch(/^cutshort: https:\/\/cutshort\.io\/jobs\/artificial-intelligence-ai-jobs: layout changed: no __NEXT_DATA__ script$/);
    expect(r.jobs.length).toBeGreaterThan(0); // the python page parsed
  });
  it("legitimately empty lists are not errors", () => {
    expect(parseInstahyre({ objects: [] })).toEqual([]);
    expect(parseFoundit({ jobSearchResponse: { data: [] } }, now)).toEqual([]);
    const emptyWf = raw("wellfound.html").replace(/"totalJobCount":\d+/, '"totalJobCount":0').replace(/"highlightedJobListings":\[[^\]]*\]/g, '"highlightedJobListings":[]');
    expect(parseWellfound(emptyWf, now).jobs).toEqual([]);
  });
});

describe("sources (fake fetch)", () => {
  it("instahyre: one chain per skill, follows meta.next up to max_pages", async () => {
    const seen: { url: string; opts: any }[] = [];
    const c = config();
    c.search.terms = ["AI engineer", "Python developer"];
    const page = (next: string | null) => JSON.stringify({ ...fx("instahyre.json"), meta: { next } });
    const r = await run(instahyreSource, fakeFetch((u) => (u.includes("offset=0") ? page("/api/v1/job_search?skills=x&limit=35&offset=35") : page(null)), seen), scfg({ max_pages: 2 }), c);
    expect(seen.map((s) => s.url)).toEqual([
      "https://www.instahyre.com/api/v1/job_search?skills=AI&years=1&offset=0",
      "https://www.instahyre.com/api/v1/job_search?skills=x&limit=35&offset=35",
      "https://www.instahyre.com/api/v1/job_search?skills=Python&years=1&offset=0",
      "https://www.instahyre.com/api/v1/job_search?skills=x&limit=35&offset=35",
    ]);
    expect(seen.every((s) => !s.opts.browserUA)).toBe(true); // the project's own User-Agent
    expect(r.errors).toEqual([]);
    expect(r.calls).toBe(4);
  });
  it("foundit: browser UA + Referer, 15 a page, stops on a short page", async () => {
    const seen: { url: string; opts: any }[] = [];
    const c = config();
    c.search.terms = ["python developer"];
    const full = JSON.stringify({ jobSearchResponse: { data: Array.from({ length: 15 }, () => fx("foundit.json").jobSearchResponse.data[0]) } });
    await run(founditSource, fakeFetch((u) => (u.includes("start=0") ? full : JSON.stringify(fx("foundit.json"))), seen), scfg({ max_pages: 3 }), c);
    expect(seen.map((s) => s.url)).toEqual([
      "https://www.foundit.in/middleware/jobsearch?start=0&sort=1&limit=15&query=python%20developer&locations=India&queryDerived=true&countries=India",
      "https://www.foundit.in/middleware/jobsearch?start=15&sort=1&limit=15&query=python%20developer&locations=India&queryDerived=true&countries=India",
    ]);
    expect(seen[0].opts).toMatchObject({ browserUA: true, headers: { referer: "https://www.foundit.in/srp/results?query=python%20developer&locations=India" } });
  });
  it("wellfound: role pages, ?page=2 while pages remain, at most max_pages", async () => {
    const seen: { url: string; opts: any }[] = [];
    await run(wellfoundSource, fakeFetch(() => raw("wellfound.html"), seen), scfg({ max_pages: 2 }));
    expect(seen.map((s) => s.url).slice(0, 3)).toEqual([
      "https://wellfound.com/role/l/artificial-intelligence-engineer/india",
      "https://wellfound.com/role/l/artificial-intelligence-engineer/india?page=2",
      "https://wellfound.com/role/l/machine-learning-engineer/india",
    ]);
    expect(seen.length).toBe(8);
  });
  it("builtin: per term; a full page (25 cards) leads to the next", async () => {
    const seen: { url: string; opts: any }[] = [];
    const c = config();
    c.search.terms = ["AI engineer"];
    const html = raw("builtin.html");
    const card = html.slice(html.indexOf('<div id="job-card-'), html.indexOf('<div id="job-card-', html.indexOf('<div id="job-card-') + 10));
    const full = html.replace(card, card.repeat(20));
    await run(builtinSource, fakeFetch((u) => (u.includes("page=") ? html : full), seen), scfg({ max_pages: 3 }), c);
    expect(seen.map((s) => s.url)).toEqual([
      "https://builtin.com/jobs?search=AI%20engineer&country=IND&allLocations=true",
      "https://builtin.com/jobs?search=AI%20engineer&country=IND&allLocations=true&page=2",
    ]);
  });
  it("yc, arcdev, cutshort, internshala: fixed page lists", async () => {
    const urls = async (src: Source) => {
      const seen: { url: string; opts: any }[] = [];
      await run(src, fakeFetch(() => "<html></html>", seen));
      return seen.map((s) => s.url);
    };
    expect(await urls(ycSource)).toEqual(["https://www.ycombinator.com/jobs/role/software-engineer/india", "https://www.ycombinator.com/jobs/role/software-engineer/remote"]);
    expect((await urls(arcdevSource)).length).toBe(5);
    expect(await urls(internshalaSource)).toEqual(["https://internshala.com/jobs/artificial-intelligence-ai-jobs/", "https://internshala.com/jobs/python-django-jobs/"]);
  });
  it("a block stops the source for the day with what it has, never retried", async () => {
    let n = 0;
    const r = await run(
      arcdevSource,
      fakeFetch(() => (++n === 2 ? (new BlockedError(403, "https://arc.dev/x", "HTTP 403") as any) : raw("arcdev.html"))),
    );
    expect(r.stopped).toBe("blocked");
    expect(r.errors).toEqual(["arcdev: blocked today (HTTP 403)"]);
    expect(r.jobs.length).toBe(5);
    expect(n).toBe(2);
  });
  it("every scraper is registered, in config.yaml, and off by default", () => {
    const cfg = loadConfig();
    const built = new Set(SEARCH_SOURCE_LIST.map((s) => s.name));
    for (const s of SCRAPER_SOURCES) {
      expect(built.has(s.name), s.name).toBe(true);
      expect(cfg.sources[s.name]?.enabled, s.name).toBe(false);
    }
  });
});

describe("FreeJobAlert (government jobs; the index flow is in freejobalert.test.ts)", () => {
  it("is off by default in config.yaml", () => expect(loadConfig().govt.sources.freejobalert).toBe(false));
  it("a real post page gives the official notice, apply and site links", () => {
    expect(parseListingPage(raw("freejobalert-post.html"))).toMatchObject({
      notification_url: "https://iihr.res.in/sites/default/files/Advertisement%20SRF%20CHES,%20Chettalli%2001.12.2026.pdf",
      official_url: "https://iihr.res.in",
    });
  });
  it("isFreeJobAlert matches its host only", () => {
    expect(isFreeJobAlert("https://www.freejobalert.com/articles/x")).toBe(true);
    expect(isFreeJobAlert("https://freejobalert.com.evil.example/x")).toBe(false);
    expect(isFreeJobAlert("not a url")).toBe(false);
  });
});
