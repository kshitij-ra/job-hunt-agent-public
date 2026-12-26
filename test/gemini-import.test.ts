import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { newJobRow } from "../src/lib/discovery";
import { fetchLinkedPosting, type FetchDeps } from "../src/lib/gemini-fetch";
import {
  classifyLink, classifyRows, cleanCompany, companyMatches, findLeads, formatReport, geminiNote, leadLine, leadsNote, parseDelimited, parseGeminiTable,
  reasonCounts, titleMatches, unlinkedCompanies, verifyFetched, type RowResult,
} from "../src/lib/gemini-import";
import { HttpError } from "../src/lib/http";
import { importRunRow } from "../src/lib/import-run";
import { SOURCES } from "../src/lib/schema";

const sample = readFileSync("test/fixtures/gemini-table.md", "utf8");
const UUID_A = "aaaaaaaa-1111-4111-8111-111111111111";
const UUID_B = "bbbbbbbb-2222-4222-8222-222222222222";

describe("parseGeminiTable", () => {
  const rows = parseGeminiTable(sample);
  it("reads the sample table: 30 rows, markdown stripped, links extracted", () => {
    expect(rows).toHaveLength(30);
    expect(rows[0]).toMatchObject({
      index: 1, source: "Ashby ATS", role: "Software Engineer (India)", company: "Northwind", location: "Bengaluru, India", experience: "1–3 yrs",
      link: `https://jobs.ashbyhq.com/Northwind/${UUID_A}`,
    });
    expect(rows[0].ctc).toBe("₹15.0 – ₹20.0 LPA (Estimated via HireDoor)");
    expect(rows[3].link).toBe("http://job-boards.greenhouse.io/orbit42/jobs/1000001");
    expect(rows[29].company).toBe("Prism Systems");
  });
  it("ignores text before and after, and finds several tables", () => {
    const text = `Here are today's jobs:\n\n${sample}\n\nLet me know if you want more!\n\n| Role | Company | Link |\n|---|---|---|\n| Dev | Acme | https://jobs.lever.co/acme/${UUID_A} |\n`;
    const all = parseGeminiTable(text);
    expect(all).toHaveLength(31);
    expect(all[30]).toMatchObject({ role: "Dev", company: "Acme", source: "", ctc: "" });
  });
  it("tolerates reordered and renamed columns, bold and italics, bare and angle-bracket links", () => {
    const t = [
      "| **Company** | **Job Title** | _Apply link_ | Salary |",
      "| :--- | :---: | --- | --- |",
      `| **Acme** | *Backend Dev* | <https://jobs.lever.co/acme/${UUID_A}> | ~10 LPA |`,
      "| Beta | Data Eng | https://boards.greenhouse.io/beta/jobs/123. | |",
    ].join("\n");
    const r = parseGeminiTable(t);
    expect(r.map((x) => [x.company, x.role, x.link])).toEqual([
      ["Acme", "Backend Dev", `https://jobs.lever.co/acme/${UUID_A}`],
      ["Beta", "Data Eng", "https://boards.greenhouse.io/beta/jobs/123"],
    ]);
    expect(r[0].ctc).toBe("~10 LPA");
  });
  it("keeps escaped pipes inside a cell", () => {
    const r = parseGeminiTable("| Role | Company | Link |\n|---|---|---|\n| Dev \\| Ops | Acme | none |");
    expect(r[0].role).toBe("Dev | Ops");
    expect(r[0].link).toBe("");
  });
  it("reads CSV with quoted fields and TSV", () => {
    const csv = `Source,Role,Company,Location,Exp Level,CTC / Estimate,Link\nAshby,"Engineer, Platform",Acme,"Pune, India",0-2,10 LPA,[Apply](https://jobs.ashbyhq.com/acme/${UUID_A})\n`;
    expect(parseGeminiTable(csv)[0]).toMatchObject({ role: "Engineer, Platform", company: "Acme", location: "Pune, India", link: `https://jobs.ashbyhq.com/acme/${UUID_A}` });
    const tsv = "Role\tCompany\tLink\nDev\tAcme\thttps://example.com/x\n";
    expect(parseGeminiTable(tsv)[0]).toMatchObject({ role: "Dev", company: "Acme", link: "https://example.com/x" });
    expect(parseDelimited('a,"b\nc",d\n', ",")).toEqual([["a", "b\nc", "d"]]);
  });
  it("returns nothing for text that has no table", () => {
    expect(parseGeminiTable("I could not find any jobs today.")).toEqual([]);
  });
});

describe("classifyLink", () => {
  const kind = (u: string) => classifyLink(u).kind;
  it("reads ATS posting URLs", () => {
    expect(classifyLink(`https://jobs.ashbyhq.com/Northwind/${UUID_A}/application`)).toMatchObject({ kind: "posting", site: "ashby", org: "Northwind", id: UUID_A });
    expect(classifyLink("https://boards.greenhouse.io/codeloft/jobs/1000002?gh_src=x")).toMatchObject({ site: "greenhouse", org: "codeloft", id: "1000002" });
    expect(classifyLink("http://job-boards.greenhouse.io/orbit42/jobs/1000001").canonical).toBe("https://boards.greenhouse.io/orbit42/jobs/1000001");
    expect(classifyLink("https://boards.greenhouse.io/embed/job_app?for=acme&token=555")).toMatchObject({ site: "greenhouse", org: "acme", id: "555" });
    expect(classifyLink(`https://jobs.lever.co/tailspin/${UUID_B}/apply`)).toMatchObject({ site: "lever", org: "tailspin", id: UUID_B });
    expect(classifyLink("https://apply.workable.com/bluebird-intl1/j/A1B2C3D4E5")).toMatchObject({ site: "workable", org: "bluebird-intl1", id: "A1B2C3D4E5" });
    expect(classifyLink("https://jobs.smartrecruiters.com/ServiceNow/743999876543210-associate-software-engineer")).toMatchObject({ site: "smartrecruiters", org: "ServiceNow", id: "743999876543210" });
    expect(classifyLink("https://acme.recruitee.com/o/backend-dev")).toMatchObject({ site: "recruitee", org: "acme" });
    expect(classifyLink("https://acme.breezy.hr/p/abc123def-backend")).toMatchObject({ site: "breezy", org: "acme" });
  });
  it("reads job-site posting URLs", () => {
    expect(classifyLink("https://www.workatastartup.com/jobs/12345")).toMatchObject({ kind: "posting", site: "yc", id: "12345" });
    expect(classifyLink("https://www.ycombinator.com/companies/relay-ai/jobs/abc123-full-stack").kind).toBe("listing"); // no numeric id: can't be sure
    expect(classifyLink("https://www.ycombinator.com/companies/relay-ai/jobs/12345-full-stack")).toMatchObject({ kind: "posting", site: "yc" });
    expect(kind("https://www.linkedin.com/jobs/view/3912345678")).toBe("posting");
    expect(kind("https://in.indeed.com/viewjob?jk=abcdef1234567890")).toBe("posting");
    expect(kind("https://www.instahyre.com/job-293058-software-engineer-at-acme-bengaluru/")).toBe("posting");
    expect(kind("https://www.naukri.com/job-listings-python-developer-acme-pune-0-to-2-years-101125001234")).toBe("posting");
    expect(kind("https://wellfound.com/jobs/3000123-backend-engineer")).toBe("posting");
    expect(kind("https://himalayas.app/companies/acme/jobs/senior-engineer-123")).toBe("posting");
  });
  it("reads a careers page with a job id as a posting, and a search page as a listing", () => {
    expect(classifyLink("https://careers.acme.com/global/en/job/1234567/Software-Engineer")).toMatchObject({ kind: "posting", site: "careers", org: "careers.acme.com" });
    expect(classifyLink("https://acme.wd5.myworkdayjobs.com/en-US/Acme/job/Pune/Software-Engineer_JR12345")).toMatchObject({ kind: "posting", site: "careers" });
    expect(kind("https://acme.com/careers?gh_jid=4567890")).toBe("posting");
    expect(kind("https://careers.acme.com/search?q=python")).toBe("listing");
    expect(kind("https://acme.com/careers")).toBe("listing");
    expect(kind("https://acme.com")).toBe("listing");
  });
  it("rejects list pages", () => {
    for (const u of [
      "https://www.naukri.com/junior-python-developer-jobs", "https://www.instahyre.com/entry-level-sde-1-jobs-in-noida/", "https://cutshort.io/jobs/remote-python-jobs",
      "https://www.weekday.works/jobs/remote-it-fresher-jobs", "https://in.indeed.com/q-entry-level-software-engineer,-remote-jobs.html", "https://himalayas.app/jobs/software-engineer",
      "https://boards.greenhouse.io/acme", "https://jobs.lever.co/acme", "https://jobs.ashbyhq.com/acme", "https://apply.workable.com/acme/", "https://www.linkedin.com/jobs/search/?keywords=python",
    ]) expect(kind(u), u).toBe("listing");
  });
  it("tells aggregators and empty links apart", () => {
    for (const u of ["https://www.nexisgrow.com/tech-job/contoso-assoc-software-engineer-hyderabad-00001", "https://jobfound.org/job/northwind-is-hiring", "https://hiredoor.in/jobs/software-engineer-000001", "https://www.ansly.in/jobs/cccccccc-3333-4333-8333-333333333333"])
      expect(kind(u), u).toBe("aggregator");
    for (const u of ["", "N/A", "see company site", "mailto:a@b.com"]) expect(kind(u), u).toBe("none");
  });
});

describe("classifyRows on the sample table", () => {
  const c = classifyRows(parseGeminiTable(sample));
  const byReason = (r: string) => c.filter((x) => x.reject?.reason === r).map((x) => x.row.index);
  it("sends only the five ATS postings on to be fetched", () => {
    expect(c.filter((x) => !x.reject).map((x) => x.row.company)).toEqual(["Northwind", "Bluebird Studios", "orbit42", "Codeloft", "Tailspin"]);
  });
  it("rejects shared links for every row that uses them", () => {
    expect(byReason("shared")).toEqual([7, 8, 9, 12, 13, 14, 16, 17, 18, 19, 20, 21, 22, 23, 25, 26, 28, 29, 30]);
  });
  it("rejects listings, aggregators and the YC posting (no fetcher) with a reason each", () => {
    expect(byReason("listing")).toEqual([10, 24, 27]);
    expect(byReason("aggregator")).toEqual([3, 11]);
    expect(byReason("unsupported")).toEqual([15]);
    expect(c.find((x) => x.row.index === 15)!.reject!.detail).toMatch(/already searches/);
  });
  it("names the other companies in a shared-link reason", () => {
    expect(c.find((x) => x.row.index === 21)!.reject!.detail).toMatch(/Margie Systems, Lakeside Technologies, Coho Energy/);
  });
  it("treats two rows with one link and one company and role as no conflict", () => {
    const rows = parseGeminiTable(`| Role | Company | Link |\n|-|-|-|\n| Dev | Acme | https://jobs.lever.co/acme/${UUID_A} |\n| Dev | Acme Inc | https://jobs.lever.co/acme/${UUID_A}/apply |`);
    expect(classifyRows(rows).every((x) => !x.reject)).toBe(true);
  });
});

describe("matching a fetched posting to its row", () => {
  it("company: the API's name, or the board id, may differ in form", () => {
    expect(companyMatches("Bluebird Studios", undefined, "bluebird-intl1")).toBe(true);
    expect(companyMatches("Relay.ai (YC S20)", undefined, "relayai")).toBe(true);
    expect(companyMatches("Tailspin", "Tailspin Technologies", "tailspin")).toBe(true);
    expect(companyMatches("Woodgrove", undefined, "careers.woodgrove.com")).toBe(true);
    expect(companyMatches("Margie Systems", undefined, "northwind")).toBe(false);
    expect(companyMatches("Margie Systems", "Northwind", "northwind")).toBe(false);
  });
  it("title: needs most of the shorter title's words", () => {
    expect(titleMatches("Software Engineer Intern / New Grad", "Software Engineer Intern, New Grad (Bengaluru)")).toBe(true);
    expect(titleMatches("Backend Software Engineer - App Dev", "Backend Software Engineer")).toBe(true);
    expect(titleMatches("Backend Golang Developer", "Senior Marketing Manager")).toBe(false);
  });
  const row = parseGeminiTable(sample)[0];
  const link = classifyLink(row.link);
  const posting = { source: "ashby", source_job_id: "aaaaaaaa", company: "x", title: "Software Engineer", location: "Bengaluru", remote: "onsite", url: "u", apply_url: "u", posted_date: "", deadline: "", salary: "", jd_text: "jd", jd_quality: "full" } as const;
  it("verifyFetched builds a gemini job with the real title and the row's company", () => {
    const v = verifyFetched(row, link, { posting: { ...posting } });
    expect(v).toMatchObject({ ok: true, posting: { source: "gemini", company: "Northwind", title: "Software Engineer", location: "Bengaluru" } });
    expect(verifyFetched(row, link, { posting: { ...posting } }, "Northwind Health")).toMatchObject({ ok: true, posting: { company: "Northwind Health" } });
  });
  it("verifyFetched rejects another company's or another role's posting", () => {
    const other = { ...row, company: "Margie Systems" };
    expect(verifyFetched(other, link, { posting: { ...posting } })).toMatchObject({ ok: false });
    const r = verifyFetched(row, link, { posting: { ...posting, title: "Head of Sales" } });
    expect(r).toMatchObject({ ok: false });
    expect((r as { detail: string }).detail).toMatch(/Head of Sales/);
  });
  it("Gemini's CTC goes only into notes, labelled unverified, and never into a ctc_ column", () => {
    const note = geminiNote(row);
    expect(note).toMatch(/unverified: ₹15\.0 – ₹20\.0 LPA/);
    const r = newJobRow({ ...posting, source: "gemini", id: "j_1", prerank: 5, notes: note }, "gemini", "now");
    expect(r.notes).toBe(note);
    expect(Object.keys(r).filter((k) => k.startsWith("ctc"))).toEqual([]);
    expect(r.found_by).toBe("gemini");
    expect(geminiNote({ ...row, ctc: "" })).not.toMatch(/CTC/);
    expect(SOURCES).toContain("gemini");
  });
});

describe("leads", () => {
  const rows = parseGeminiTable(
    [
      "| Role | Company | Link |", "|-|-|-|",
      `| Dev | Newco | https://jobs.lever.co/newco/${UUID_A} |`,
      `| Dev | Newco Labs | https://jobs.lever.co/newco/${UUID_B} |`,
      `| Dev | Northwind | https://jobs.ashbyhq.com/Northwind/${UUID_A} |`,
      `| Dev | Wrong Co | https://jobs.lever.co/someoneelse/${UUID_A} |`,
      "| Dev | Acme, Inc: Pune | https://acme.recruitee.com/o/backend-dev |",
      "| Dev | Woodgrove | https://www.weekday.works/jobs/x |",
    ].join("\n"),
  );
  const c = classifyRows(rows);
  const leads = findLeads(c, [{ name: "Northwind", ats: "ashby", token: "Northwind" }]);
  it("lists boards that companies.yaml lacks, once each, only when the name fits", () => {
    expect(leads.map((l) => [l.name, l.ats, l.token])).toEqual([["Newco", "lever", "newco"], ["Acme, Inc: Pune", "recruitee", "acme"]]);
  });
  it("prints a paste-ready line, quoting awkward names", () => {
    expect(leadLine(leads[0])).toBe("  - { name: Newco, ats: lever, token: newco }");
    expect(leadLine(leads[1])).toBe('  - { name: "Acme, Inc: Pune", ats: recruitee, token: acme }');
  });
  it("lists companies without a usable link, minus known ones and leads", () => {
    expect(unlinkedCompanies(c, [{ name: "Northwind" }], leads)).toEqual(["Woodgrove"]);
    expect(leadsNote(leads, ["Woodgrove"])).toBe("gemini leads: Newco (lever:newco); Acme, Inc: Pune (recruitee:acme); no board link: Woodgrove");
    expect(leadsNote([], [])).toBe("");
  });
  it("cleans a company name", () => expect(cleanCompany("Relay.ai (YC S20)")).toBe("Relay.ai"));
});

describe("report", () => {
  it("counts by reason and prints every row", () => {
    const c = classifyRows(parseGeminiTable(sample));
    const results: RowResult[] = c.map((x) => ({ row: x.row, link: x.link, outcome: x.reject ? "rejected" : "imported", reason: x.reject?.reason, detail: x.reject?.detail ?? "ok" }));
    expect(reasonCounts(results)).toEqual({ imported: 5, aggregator: 2, shared: 19, listing: 3, unsupported: 1 });
    const text = formatReport(results, [], ["Woodgrove"]);
    expect(text).toMatch(/^30 row\(s\): imported=5/);
    expect(text.match(/#\s?\d+ /g)).toHaveLength(30);
    expect(text).toMatch(/companies:resolve/);
  });
  it("the runs row begins with import:gemini and carries the leads note", () => {
    const run = importRunRow({ runId: "r", started: "a", finished: "b", foundBy: "pipeline", source: "gemini", calls: 0, stats: { fetched: 30 }, label: "import:gemini t.md", errors: ["rejected: shared=19", "gemini leads: X"] });
    expect(run.errors).toBe("import:gemini t.md | rejected: shared=19 | gemini leads: X");
  });
});

describe("fetchLinkedPosting", () => {
  const jd = "We are hiring an engineer to build backend services in Python. You will work with a small team, own features end to end, and ship weekly.";
  const make = (routes: Record<string, unknown>): FetchDeps & { calls: string[] } => {
    const calls: string[] = [];
    return {
      calls,
      json: async (url: string) => {
        calls.push(url);
        const hit = routes[url];
        if (hit === undefined) throw new HttpError(404, url);
        return hit as never;
      },
      text: async (url: string) => {
        calls.push(url);
        return String(routes[url] ?? "");
      },
      robots: async () => true,
    };
  };
  const info = (u: string) => classifyLink(u);
  it("Greenhouse: the single-job endpoint", async () => {
    const url = "https://boards.greenhouse.io/acme/jobs/55";
    const deps = make({ "https://boards-api.greenhouse.io/v1/boards/acme/jobs/55": { id: 55, title: "Engineer", absolute_url: url, location: { name: "Pune, India" }, content: `<p>${jd}</p>`, company_name: "Acme" } });
    const r = await fetchLinkedPosting(info(url), url, deps);
    expect(r.posting).toMatchObject({ source_job_id: "55", title: "Engineer", location: "Pune, India", jd_quality: "full" });
    expect(r.company).toBe("Acme");
    expect(r.posting.jd_text).toContain("Python");
  });
  it("Lever: falls back to the EU API on a 404", async () => {
    const url = `https://jobs.lever.co/acme/${UUID_A}`;
    const deps = make({ [`https://api.eu.lever.co/v0/postings/acme/${UUID_A}`]: { id: UUID_A, text: "Engineer", hostedUrl: url, categories: { location: "Remote" }, descriptionPlain: jd } });
    const r = await fetchLinkedPosting(info(url), url, deps);
    expect(r.posting.title).toBe("Engineer");
    expect(deps.calls).toHaveLength(2);
  });
  it("Ashby: one board request serves every posting on that board", async () => {
    const board = { jobs: [{ id: UUID_A, title: "Software Engineer", location: "Bengaluru", jobUrl: "u", descriptionPlain: jd }, { id: UUID_B, title: "Designer", location: "Bengaluru", jobUrl: "u2", descriptionPlain: jd }] };
    const deps = make({ "https://api.ashbyhq.com/posting-api/job-board/Acme?includeCompensation=true": board });
    const cache = new Map();
    const a = `https://jobs.ashbyhq.com/Acme/${UUID_A}`;
    const b = `https://jobs.ashbyhq.com/Acme/${UUID_B}`;
    expect((await fetchLinkedPosting(info(a), a, deps, cache)).posting.title).toBe("Software Engineer");
    expect((await fetchLinkedPosting(info(b), b, deps, cache)).posting.title).toBe("Designer");
    expect(deps.calls).toHaveLength(1);
    const gone = "https://jobs.ashbyhq.com/Acme/99999999-1111-4111-8111-111111111111";
    await expect(fetchLinkedPosting(info(gone), gone, deps, cache)).rejects.toThrow(/not on the Acme Ashby board/);
  });
  it("Ashby: retries the lowercase board name on a 404", async () => {
    const deps = make({ "https://api.ashbyhq.com/posting-api/job-board/acme?includeCompensation=true": { jobs: [{ id: UUID_A, title: "Software Engineer", location: "Pune", jobUrl: "u", descriptionPlain: jd }] } });
    const a = `https://jobs.ashbyhq.com/Acme/${UUID_A}`;
    expect((await fetchLinkedPosting(info(a), a, deps)).posting.title).toBe("Software Engineer");
  });
  it("SmartRecruiters: a fullLocation of bare commas falls back to city and country", async () => {
    const deps = make({ "https://api.smartrecruiters.com/v1/companies/ServiceNow/postings/743999876543211": { id: "743999876543211", name: "Assoc Software Engineer", location: { fullLocation: ", , ", city: "Hyderabad", country: "in" }, jobAd: { sections: { jobDescription: { title: "Job", text: `<p>${jd}</p>` } } } } });
    const u = "https://jobs.smartrecruiters.com/ServiceNow/743999876543211-assoc-software-engineer";
    expect((await fetchLinkedPosting(info(u), u, deps)).posting.location).toBe("Hyderabad, IN");
  });
  it("Recruitee: finds the offer slug on the board", async () => {
    const deps = make({ "https://acme.recruitee.com/api/offers/": { offers: [{ id: 9, title: "Backend Dev", careers_url: "https://acme.recruitee.com/o/backend-dev", location: "Pune, India", description: `<p>${jd}</p>` }] } });
    const u = "https://acme.recruitee.com/o/backend-dev";
    expect((await fetchLinkedPosting(info(u), u, deps)).posting).toMatchObject({ source: "recruitee", source_job_id: "9", title: "Backend Dev" });
  });
  it("Breezy: finds the id on the board and reads the page's JSON-LD", async () => {
    const page = "https://acme-labs.breezy.hr/p/abc123def456-backend-engineer-india";
    const ld = `<script type="application/ld+json">${JSON.stringify({ "@type": "JobPosting", description: `<p>${jd}</p>` })}</script>`;
    const deps = make({ "https://acme-labs.breezy.hr/json": [{ id: "abc123def456", name: "Backend Engineer (India)", url: page, location: { name: "India", country: { id: "IN" } } }], [page]: ld });
    const r = await fetchLinkedPosting(info(page), page, deps);
    expect(r.posting).toMatchObject({ source: "breezy", title: "Backend Engineer (India)", jd_quality: "full" });
    expect(r.posting.jd_text).toContain("Python");
  });
  it("Workable: finds the shortcode on the board", async () => {
    const deps = make({ "https://www.workable.com/api/accounts/bluebird-intl1?details=true": { jobs: [{ title: "Software Engineer I", shortcode: "A1B2C3D4E5", city: "Pune", country: "India", description: `<p>${jd}</p>` }] } });
    const u = "https://apply.workable.com/bluebird-intl1/j/A1B2C3D4E5";
    expect((await fetchLinkedPosting(info(u), u, deps)).posting).toMatchObject({ source_job_id: "A1B2C3D4E5", title: "Software Engineer I" });
  });
  it("SmartRecruiters: the detail endpoint", async () => {
    const deps = make({ "https://api.smartrecruiters.com/v1/companies/Acme/postings/743999876543210": { id: "743999876543210", name: "Engineer", location: { city: "Pune", country: "in" }, company: { name: "Acme" }, jobAd: { sections: { jobDescription: { title: "Job", text: `<p>${jd}</p>` } } } } });
    const u = "https://jobs.smartrecruiters.com/Acme/743999876543210-engineer";
    expect((await fetchLinkedPosting(info(u), u, deps)).company).toBe("Acme");
  });
  it("a careers page: reads JSON-LD, honours robots.txt", async () => {
    const u = "https://careers.acme.com/job/1234567/engineer";
    const ld = JSON.stringify({ "@type": "JobPosting", title: "Engineer", description: `<p>${jd}</p>`, hiringOrganization: { name: "Acme" }, jobLocation: { address: { addressLocality: "Pune", addressCountry: "IN" } } });
    const deps = make({ [u]: `<script type="application/ld+json">${ld}</script>` });
    const r = await fetchLinkedPosting(info(u), u, deps);
    expect(r).toMatchObject({ company: "Acme", posting: { title: "Engineer", location: "Pune, IN" } });
    await expect(fetchLinkedPosting(info(u), u, { ...deps, robots: async () => false })).rejects.toThrow(/robots/);
    const none = make({ [u]: "<html>app shell</html>" });
    await expect(fetchLinkedPosting(info(u), u, none)).rejects.toThrow(/no schema.org JobPosting/);
  });
  it("explains a 404 and refuses a posting without a description", async () => {
    const url = "https://boards.greenhouse.io/acme/jobs/55";
    await expect(fetchLinkedPosting(info(url), url, make({}))).rejects.toThrow(/not found \(HTTP 404\)/);
    const bare = make({ "https://boards-api.greenhouse.io/v1/boards/acme/jobs/55": { id: 55, title: "Engineer", absolute_url: url, content: "" } });
    await expect(fetchLinkedPosting(info(url), url, bare)).rejects.toThrow(/no readable description/);
  });
});

describe("placeholder companies", () => {
  it("are left out of the no-link list", () => {
    const mk = (company: string) => ({ row: { index: 1, source: "", role: "x", company, location: "", experience: "", ctc: "", link: "" }, link: { kind: "none" as const, reason: "" }, reject: { reason: "none" as const, detail: "" } });
    expect(unlinkedCompanies([mk("Instahyre"), mk("Foundit Verified Drive"), mk("Weekday Partner Startup"), mk("Acme")], [], [])).toEqual(["Acme"]);
  });
});
