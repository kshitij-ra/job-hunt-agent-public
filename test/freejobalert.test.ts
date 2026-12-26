/**
 * FreeJobAlert as an index of government jobs (off by default):
 * only the configured list pages (state pages filtered by state; J&K is the
 * one state supported so far), a conservative
 * pre-filter before any detail page, official links from the detail page,
 * never FreeJobAlert's own text as the notice, a mirrored-PDF fallback, and
 * cross-source dedupe by advertisement number + organisation. Fixtures are
 * trimmed real pages.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadConfig, type Config } from "../src/lib/config";
import {
  advtKey, fjaDate, knownNotice, mentionsJk, mentionsLadakh, mirrorPdf, parseFjaList, prefilter, prefilterSummary, sameOrganization, stateRowKept, type FjaRow,
} from "../src/lib/govt/freejobalert";
import { govtPass } from "../src/lib/govt/pass";
import { fetchFreeJobAlert, parseListingPage } from "../src/lib/govt/sources";
import { BlockedError } from "../src/lib/http";

const raw = (f: string) => readFileSync(join(__dirname, "fixtures", "scrapers", f), "utf8");
const TODAY = "2026-11-05";
const row = (o: Partial<FjaRow> = {}): FjaRow => ({
  section: "Other All India", posted: "2026-11-04", board: "ABC", post: "Engineer – 2 Posts", qualification: "B.Tech/B.E", advt_no: "1/2026",
  last_date: "2026-12-01", last_date_text: "01-12-2026", url: "https://www.freejobalert.com/articles/abc-1", ...o,
});
function fakeFetch(bodies: (url: string, opts: any) => string | Error, seen: { url: string; opts: any }[] = []) {
  return (async (url: string, o: any = {}) => {
    seen.push({ url, opts: o });
    const b = bodies(url, o);
    if (b instanceof Error) throw b;
    return b;
  }) as any;
}

describe("list pages", () => {
  it("central page: every section's rows, with date, board, post, qualification, advt no, last date, detail URL", () => {
    const rows = parseFjaList(raw("fja-central.html"));
    expect(new Set(rows.map((r) => r.section))).toEqual(new Set(["Other All India"])); // UPSC/SSC/Fellow were empty that day
    expect(rows.length).toBe(30);
    expect(rows[0]).toEqual({
      section: "Other All India", posted: "2026-11-05", board: "RRC NR", post: "Drama Artist, Classical Kathak Dancer – 2 Posts", qualification: "12TH, ITI, 10TH, Diploma",
      advt_no: "RRC/NR/02/2026/CQ", last_date: "2026-12-06", last_date_text: "06-12-2026", url: "https://www.freejobalert.com/articles/rrc-nr-recruitment-2026-drama-artist-kathak-dancer-3078735",
    });
  });
  it("state page: J&K section only; Ladakh bodies (LAHDC) dropped unless the row also says J&K", () => {
    const all = parseFjaList(raw("fja-state.html"));
    expect(new Set(all.map((r) => r.section))).toEqual(new Set(["Himachal Pradesh", "Jammu and Kashmir", "Jharkhand"]));
    const jk = all.filter((r) => stateRowKept(r, ["jammu_and_kashmir"]));
    expect(jk.every((r) => r.section === "Jammu and Kashmir")).toBe(true);
    expect(jk.length).toBe(23); // 25 rows in the section, 2 LAHDC (Ladakh) rows dropped
    expect(jk.some((r) => /LAHDC/.test(r.board))).toBe(false);
    expect(jk.find((r) => r.board === "JKSSB")).toMatchObject({ post: "Junior Engineer (Civil) – 458 Posts", advt_no: "11 of 2026", last_date: "2026-12-29" });
    expect(stateRowKept(row({ section: "Jammu and Kashmir", board: "LAHDC", post: "Jammu & Kashmir and Ladakh joint post" }), ["jammu_and_kashmir"])).toBe(true);
    expect(stateRowKept(row({ section: "Jammu and Kashmir" }), [])).toBe(false);
  });
  it("J&K and Ladakh matching", () => {
    for (const s of ["Jammu and Kashmir", "JKSSB", "JK High Court", "J&K Bank", "J&amp;K Police", "Kashmir University", "IIT Jammu"]) expect(mentionsJk(s), s).toBe(true);
    for (const s of ["Jharkhand", "Ladakh", "LAHDC SSRB", "Punjab"]) expect(mentionsJk(s), s).toBe(false);
    for (const s of ["Ladakh", "LAHDC KSSRB", "Leh district", "Kargil"]) expect(mentionsLadakh(s), s).toBe(true);
  });
  it("dates parse only when clean", () => {
    expect(fjaDate("05/11/2026")).toBe("2026-11-05");
    expect(fjaDate("06-12-2026")).toBe("2026-12-06");
    for (const s of ["", "–", "Notify Soon", "31-02-2026", "2026-12-01", "Extended"]) expect(fjaDate(s), s).toBe("");
  });
  it("page changed → 'layout changed', not zero rows", () => {
    expect(() => parseFjaList("<html><body>New design</body></html>")).toThrow(/layout changed: FreeJobAlert list page has no h4.latsec sections/);
    expect(() => parseFjaList(raw("fja-central.html").replace(/<tr class="lattrbord/g, '<tr class="row'))).toThrow(/layout changed: FreeJobAlert sections have no tr.lattrbord rows/);
    expect(() => parseFjaList(raw("fja-central.html").replace(/class="latcmb"/g, 'class="more"'))).toThrow(/layout changed: FreeJobAlert rows have no Get Details link/);
  });
});

describe("pre-filter (conservative: when in doubt, keep)", () => {
  const kept = (o: Partial<FjaRow>) => prefilter([row(o)], TODAY).keep.length === 1;
  it("drops rows whose qualification names only low qualifications and no degree", () => {
    for (const q of ["10TH", "12TH, ITI, 10TH, Diploma", "8TH, 10TH", "ITI", "Diploma", "Nursing", "MBBS", "MBBS, MS/MD, DNB", "GNM"]) expect(kept({ qualification: q }), q).toBe(false);
  });
  it("keeps every ambiguous or mixed qualification", () => {
    for (const q of ["", "Various", "As per notification", "Any Graduate", "Graduate", "B.Tech/10th/12th", "Diploma, B.Tech/B.E", "10TH, Any Graduate", "Post Graduate", "12TH, Graduate", "See notification", "???", "10th pass or graduate"]) {
      expect(kept({ qualification: q }), q).toBe(true);
    }
  });
  it("drops an expired row only when the date parses and has passed", () => {
    expect(kept({ last_date: "2026-11-04", last_date_text: "04-11-2026" })).toBe(false);
    expect(kept({ last_date: TODAY, last_date_text: "05-11-2026" })).toBe(true); // closes today
    expect(kept({ last_date: "", last_date_text: "Notify Soon" })).toBe(true);
    expect(kept({ last_date: "", last_date_text: "" })).toBe(true);
  });
  it("drops admit cards, results, answer keys, syllabus and exam dates; keeps 'date extended' rows", () => {
    for (const p of ["Admit Card 2026", "Result 2026 Out", "Final Answer Key", "Syllabus and Exam Pattern", "Exam Date 2026"]) expect(kept({ post: p }), p).toBe(false);
    expect(kept({ post: "Engineer", url: "https://www.freejobalert.com/articles/abc-admit-card-2026-1" })).toBe(false);
    expect(kept({ post: "Junior Engineer – Last Date Extended" })).toBe(true);
    expect(kept({ post: "Resultant Force Engineer" })).toBe(true);
  });
  it("on the real pages, and the audit line names the count and samples", () => {
    const rows = [...parseFjaList(raw("fja-central.html")), ...parseFjaList(raw("fja-state.html")).filter((r) => stateRowKept(r, ["jammu_and_kashmir"]))];
    const { keep, dropped } = prefilter(rows, TODAY);
    expect(keep.length + dropped.length).toBe(rows.length);
    expect(dropped.find((d) => d.row.board === "RRC NR")?.reason).toBe("qualification only 12TH, ITI, 10TH, Diploma");
    expect(keep.some((r) => r.board === "JKSSB" && /Civil/.test(r.post))).toBe(true); // "Diploma, B.Tech/B.E": kept
    const line = prefilterSummary(dropped);
    expect(line).toMatch(/^govt freejobalert pre-filter \(note, not an error\): dropped \d+ row\(s\) before opening them \(/);
    expect(line).toMatch(/e\.g\. "/);
    expect(prefilterSummary([])).toBe("");
  });
});

describe("cross-source dedupe", () => {
  it("advertisement numbers are normalised", () => {
    expect(advtKey("Advt. No. 11 of 2026")).toBe(advtKey("11 OF 2026"));
    expect(advtKey("DETAILED ADVERTISEMENT NOTICE NO. 09 OF 2026")).toBe("09of2026");
    expect(advtKey("–")).toBe("");
    expect(advtKey("")).toBe("");
  });
  it("organisations match by name or abbreviation", () => {
    expect(sameOrganization("JKSSB", "Jammu and Kashmir Services Selection Board")).toBe(true);
    expect(sameOrganization("CSIR IIIM", "CSIR IIIM Jammu")).toBe(true);
    expect(sameOrganization("JKSSB", "JKPSC")).toBe(false);
    expect(sameOrganization("", "x")).toBe(false);
  });
  it("a row is known by its FreeJobAlert URL, or by advt no + organisation from another source", () => {
    const known = [{ id: "g_1", listing_url: "", notification_url: "https://jkssb.nic.in/x.pdf", advt_no: "Advt. No. 11 of 2026", organization: "Jammu and Kashmir Services Selection Board" }];
    expect(knownNotice({ url: "https://www.freejobalert.com/articles/jkssb-je-1", advt_no: "11 of 2026", board: "JKSSB" }, known)).toBe(true);
    expect(knownNotice({ url: "https://www.freejobalert.com/articles/jkssb-je-2", advt_no: "10 of 2026", board: "JKSSB" }, known)).toBe(false);
    expect(knownNotice({ url: "https://www.freejobalert.com/articles/other", advt_no: "11 of 2026", board: "JKPSC" }, known)).toBe(false);
    expect(knownNotice({ url: "https://www.freejobalert.com/articles/a", advt_no: "", board: "X" }, [{ listing_url: "https://www.freejobalert.com/articles/a" }])).toBe(true);
  });
});

describe("detail pages: official links only", () => {
  it("JKSSB and IIT Jammu: the official notification PDF on the recruiter's own domain", () => {
    expect(parseListingPage(raw("fja-detail-jkssb.html"))).toMatchObject({ notification_url: "https://jkssb.nic.in/Pdf/Advertisement_11OF2026_27102026.pdf", official_url: "https://www.jkssb.nic.in" });
    expect(parseListingPage(raw("fja-detail-iitjammu.html"))).toMatchObject({ notification_url: "https://www.iitjammu.ac.in/Advertisements/Contract/2026/Outsource%20HR-%2080.pdf", apply_url: "https://apply.iitjammu.ac.in" });
    expect(mirrorPdf(raw("fja-detail-jkssb.html"))).toBe(""); // the PDF is on jkssb.nic.in, not a mirror
  });
  it("a PDF hosted on FreeJobAlert or a CDN is a mirror", () => {
    const html = `<h2>Important Links</h2><table><tr><td>Notification</td><td><a href="https://img.freejobalert.com/uploads/2026/11/jkpsc-advt.pdf">PDF</a></td></tr><tr><td>Official</td><td><a href="https://jkpsc.nic.in">site</a></td></tr></table>`;
    expect(mirrorPdf(html)).toBe("https://img.freejobalert.com/uploads/2026/11/jkpsc-advt.pdf");
    expect(parseListingPage(html).notification_url).toBe(""); // never taken as the official notice
    // An official WordPress site's own upload is not a mirror (BEL).
    expect(mirrorPdf(`<h2>Important Links</h2><a href="https://bel-india.in/wp-content/uploads/2026/10/External-Ad-2026-English-1.pdf">Notification</a>`)).toBe("");
    expect(mirrorPdf(`<h2>Important Links</h2><a href="https://d1abc.cloudfront.net/x/advt.pdf">PDF</a>`)).toBe("https://d1abc.cloudfront.net/x/advt.pdf");
  });
});

// Pinned: config.yaml has FreeJobAlert off and lists only the central page.
const PAGES: Config["govt"]["freejobalert_pages"] = [
  { url: "https://www.freejobalert.com/government-jobs/" },
  { url: "https://www.freejobalert.com/state-government-jobs/", states: ["jammu_and_kashmir"] },
];

describe("fetchFreeJobAlert: only the configured pages", () => {
  it("config lists exactly the central page, and FreeJobAlert is off by default", () => {
    expect(loadConfig().govt.freejobalert_pages).toEqual([{ url: "https://www.freejobalert.com/government-jobs/" }]);
    expect(loadConfig().govt.sources.freejobalert).toBe(false);
  });
  it("reads each page with the browser UA and block detection; state rows filtered", async () => {
    const seen: { url: string; opts: any }[] = [];
    const r = await fetchFreeJobAlert(PAGES, fakeFetch((u) => (u.includes("state") ? raw("fja-state.html") : raw("fja-central.html")), seen), async () => {});
    expect(seen.map((s) => s.url)).toEqual(["https://www.freejobalert.com/government-jobs/", "https://www.freejobalert.com/state-government-jobs/"]);
    expect(seen.every((s) => s.opts.browserUA && s.opts.detectBlocks && s.opts.retries === 0)).toBe(true);
    expect(r.rows.length).toBe(30 + 23);
    expect(r.rows.some((x) => x.section === "Himachal Pradesh")).toBe(false);
  });
  it("a block stops the rest and adds nothing", async () => {
    const seen: { url: string; opts: any }[] = [];
    const r = await fetchFreeJobAlert(PAGES, fakeFetch(() => new BlockedError(403, "x", "HTTP 403"), seen), async () => {});
    expect(seen.length).toBe(1);
    expect(r).toMatchObject({ rows: [], blocked: true });
    expect(r.errors[0]).toMatch(/blocked today \(HTTP 403\)/);
  });
});

describe("govtPass with FreeJobAlert (fake Sheet, stubbed network)", () => {
  afterEach(() => vi.unstubAllGlobals());
  function fakeSheet(tabs: Record<string, Record<string, string>[]>) {
    const appended: Record<string, Record<string, string>[]> = {};
    const updated: { tab: string; key: string; values: Record<string, string> }[] = [];
    return {
      appended, updated,
      sheet: {
        read: async (tab: string) => ({ rows: structuredClone(tabs[tab] ?? []) }),
        append: async (tab: string, rows: Record<string, string>[]) => void (appended[tab] = [...(appended[tab] ?? []), ...rows]),
        updateByKey: async (tab: string, ups: { key: string; values: Record<string, string> }[]) => void updated.push(...ups.map((u) => ({ tab, ...u }))),
      } as any,
    };
  }
  function stubNetwork(seen: string[]) {
    vi.stubGlobal("fetch", async (url: string) => {
      seen.push(url);
      const page = (body: string, type = "text/html") => new Response(body, { status: 200, headers: { "content-type": type } });
      if (url.endsWith("/robots.txt")) return page("User-agent: *\nAllow: /\n", "text/plain");
      if (url === "https://www.freejobalert.com/government-jobs/") return page(raw("fja-central.html"));
      if (url === "https://www.freejobalert.com/state-government-jobs/") return page(raw("fja-state.html"));
      if (/jkssb-junior-engineer-civil/.test(url)) return page(raw("fja-detail-jkssb.html"));
      if (/iit-jammu/.test(url)) return page(raw("fja-detail-iitjammu.html"));
      if (/freejobalert\.com\/articles\//.test(url)) return page("<html><body><h2>Important Links</h2><table><tr><td>Notification</td><td>soon</td></tr></table></body></html>");
      return new Response("not found", { status: 404 });
    });
  }
  const cfg = () => {
    const c = structuredClone(loadConfig());
    c.govt.sources = { official: false, freejobalert: true };
    c.govt.freejobalert_pages = PAGES;
    c.govt.max_listings_per_run = 3;
    return c;
  };
  const opts = (o: object = {}) => ({ actor: "pipeline", check: false, kits: false, log: () => {}, pause: async () => {}, ...o }) as any;

  it("discovers new rows from the index: official links set, no FreeJobAlert text stored, pre-filter logged, capped", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${TODAY}T03:00:00Z`) });
    const seen: string[] = [];
    stubNetwork(seen);
    const { sheet, appended } = fakeSheet({ govt_jobs: [], govt_docs: [] });
    const r = await govtPass({ sheet, cfg: cfg(), profile: {} as any, govt: {} as any, llm: null, exclusions: [], opts: opts() });
    vi.useRealTimers();
    expect(r.errors.find((e) => /pre-filter/.test(e))).toMatch(/dropped \d+ row/);
    const added = appended.govt_jobs ?? [];
    expect(added.length).toBeGreaterThan(0);
    expect(added.length).toBeLessThanOrEqual(3); // max_listings_per_run
    const details = seen.filter((u) => /\/articles\//.test(u));
    expect(details.length).toBeLessThanOrEqual(3);
    for (const a of added) {
      expect(a.source).toBe("freejobalert");
      expect(a.listing_url).toMatch(/^https:\/\/www\.freejobalert\.com\/articles\//);
      if (a.notification_url) expect(a.notification_url).not.toMatch(/freejobalert/);
      else expect(a).toMatchObject({ doc_status: "no_link", notes: expect.stringMatching(/^official notice not found/) });
    }
    // FreeJobAlert's own text is never saved as a notice.
    expect((appended.govt_docs ?? []).every((d) => !d.doc_text)).toBe(true);
    // Only the two list pages, detail pages and robots.txt: no feed, sitemap or other FreeJobAlert page.
    expect(seen.filter((u) => /freejobalert/.test(u) && !/\/articles\/|robots\.txt$/.test(u))).toEqual(["https://www.freejobalert.com/government-jobs/", "https://www.freejobalert.com/state-government-jobs/"]);
  }, 60_000);

  it("skips a row whose advt no + organisation is already in the sheet from another source", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${TODAY}T03:00:00Z`) });
    const seen: string[] = [];
    stubNetwork(seen);
    const c = cfg();
    c.govt.max_listings_per_run = 100;
    const existing = { id: "g_official1", title: "JKSSB JE Civil", source: "official", organization: "Jammu and Kashmir Services Selection Board", advt_no: "Advertisement No. 11 of 2026", notification_url: "https://jkssb.nic.in/other.pdf", listing_url: "", status: "new", doc_status: "fetched" };
    const { sheet } = fakeSheet({ govt_jobs: [existing], govt_docs: [] });
    await govtPass({ sheet, cfg: c, profile: {} as any, govt: {} as any, llm: null, exclusions: [], opts: opts() });
    vi.useRealTimers();
    expect(seen.some((u) => /jkssb-junior-engineer-civil/.test(u))).toBe(false); // its detail page was never opened
  }, 120_000);

  it("check step: a FreeJobAlert row with no official notice is never extracted from FreeJobAlert text", async () => {
    stubNetwork([]);
    const fja = { id: "g_fja1", title: "ABC – Engineer", source: "freejobalert", listing_url: "https://www.freejobalert.com/articles/abc-1", notification_url: "", status: "new", doc_status: "pending", doc_attempts: "0", notes: "" };
    const { sheet, updated } = fakeSheet({ govt_jobs: [fja], govt_docs: [{ id: "g_fja1", doc_text: "FreeJobAlert summary text that must not be read", extraction_json: "", mirror_url: "" }] });
    const llm = { generateJson: async () => { throw new Error("the LLM must not be called"); } } as any;
    const r = await govtPass({ sheet, cfg: cfg(), profile: {} as any, govt: {} as any, llm, exclusions: [], opts: opts({ discover: false, check: true }) });
    expect(r.errors.filter((e) => /must not be called/.test(e))).toEqual([]);
    expect(updated.find((u) => u.key === "g_fja1")?.values).toMatchObject({ doc_status: "no_link", notes: "official notice not found" });
  });
});
