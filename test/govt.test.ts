/**
 * Government jobs: listing parsers, eligibility rules, status logic.
 * The pages in this file are small synthetic ones shaped like the real ones.
 */
import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/lib/config";
import { ageOn, checkAge, checkEducation, checkExam, checkNotice, feeFor, quoteFound, relaxationFor } from "../src/lib/govt/eligibility";
import type { Notice, NoticePost } from "../src/lib/govt/extract";
import { daysUntil, deadlinesSoon, filterGovt, govtStatusValues } from "../src/lib/govt/logic";
import { govtId, noticeValues } from "../src/lib/govt/pass";
import type { GovtProfile } from "../src/lib/govt/profile";
import { isKnownListing, looksOld, parseListingPage, parseOfficialPage, rankListing } from "../src/lib/govt/sources";
import type { Profile } from "../src/lib/profile";

const cfg = loadConfig();
const g: GovtProfile = {
  date_of_birth: "2003-04-15", gender: "male", category: "GEN", pwbd: false, ex_serviceman: false, domicile_state: "Maharashtra", nationality: "Indian",
  languages: ["English", "Hindi", "Marathi"], schooling: {}, graduation: { degree: "B.Tech", discipline: "Computer Science and Engineering", institution: "", university: "", year: 2025, cgpa: 8.6, percentage: 81 },
  exams: [{ name: "GATE", year: 2025, paper: "CS", score: 612, all_india_rank: 4520 }], form_details: {}, documents: { photo: "photo.jpg" },
};
const profile = { totalMonths: 14, internshipMonths: 6, facts: { name: "A", employment: [], education: [] } } as unknown as Profile;

const post = (o: Partial<NoticePost> = {}): NoticePost => ({
  post_name: "Engineer (CS)", vacancies: 10, pay: "Level 10",
  education: { text: "B.E./B.Tech in CSE", quote: "B.E./B.Tech in Computer Science", degrees: ["B.E.", "B.Tech"], disciplines: ["Computer Science"], min_percentage: 60 },
  age: { min: 21, max: 28, cutoff_date: "2026-10-01", quote: "not more than 28 years" },
  relaxations: [{ category: "OBC-NCL", years: 3, quote: "OBC 3 years" }],
  experience: { months: null, text: "", quote: "" },
  exam: { name: "", papers: [], years: [], quote: "" },
  domicile_state: "", language: "", other_conditions: [], ...o,
});
const notice = (posts: NoticePost[], o: Partial<Notice> = {}): Notice => ({
  organization: "Example PSU Ltd", advt_no: "ADV/1/2026", level: "psu", state: "", role_category: "it_software", posts,
  dates: { application_start: "2026-10-20", application_end: "2026-11-20", fee_last_date: "", exam_date: "" },
  fees: [{ category: "General/OBC/EWS", amount_inr: 500 }, { category: "SC/ST/PwBD", amount_inr: 0 }],
  application_mode: "online", apply_url: "", documents_required: [], photo_signature_specs: "", selection_process: "", how_to_apply: [], relevance: 80, relevance_reason: "", ...o,
});
const DOC = "Essential: B.E./B.Tech in Computer Science with 60%. Age: not more than 28 years as on 01.10.2026. Relaxation: OBC 3 years.";

describe("listing parsers", () => {
  it("reads the Important Links table, ignoring the aggregator's own and social links", () => {
    const html = `<div class="entry-content"><p>Summary text.</p><h2>Important Links</h2><table><tr><th>Link</th><th>Url</th></tr>
      <tr><td>Official Notification PDF</td><td><a href="https://org.gov.in/advt-12.pdf">Download</a></td></tr>
      <tr><td>Apply Online</td><td><a href="https://org.gov.in/apply">Apply</a></td></tr>
      <tr><td>Official Website</td><td><a href="https://org.gov.in">Visit</a></td></tr>
      <tr><td>Join us</td><td><a href="https://t.me/agg">Telegram</a></td></tr></table><h2>FAQs</h2><a href="https://other-ad.example/x.pdf">ad</a></div><!--/.entry-content-->`;
    expect(parseListingPage(html)).toMatchObject({ notification_url: "https://org.gov.in/advt-12.pdf", apply_url: "https://org.gov.in/apply", official_url: "https://org.gov.in" });
  });

  it("finds notices on an official careers page and groups a notice's links", () => {
    const html = `<ul>
      <li><a href="Rec11.html">Advt No. ABC/01/2026 dated 26.10.2026 - Inviting online applications for Scientist/Engineer 'SC'</a></li>
      <li><a href="Rec09.html">Advt No. ABC/09/2025 dated 27.05.2025 - Recruitment of Technician</a></li>
      <li><a href="Res.html">Result of written test for Advt ABC/03/2026</a></li>
      <li><a href="/about">About us and our history</a></li></ul>
      <div class="card"><div class="accordion lateral collapsed"><p>RECRUITMENT OF SPECIALIST OFFICERS (IT) ON REGULAR BASIS</p><p>ADVERTISEMENT NO: X/2026-27/30</p></div>
      <div class="accordion-content collapse"><ul><li>DOWNLOAD ADVERTISEMENT <a href="/docs/adv-30-hindi.pdf">Hindi</a> / <a href="/docs/adv-30.pdf">English</a></li>
      <li><a href="https://apply.example.in/30/apply">APPLY ONLINE</a></li></ul></div></div>`;
    const out = parseOfficialPage(html, { name: "ABC", url: "https://abc.gov.in/careers/index.html" }, "2026-10-27");
    expect(out.map((l) => l.url)).toEqual(["https://abc.gov.in/careers/Rec11.html", "https://abc.gov.in/docs/adv-30.pdf"]);
    expect(out[1].title).toBe("ABC: RECRUITMENT OF SPECIALIST OFFICERS (IT) ON REGULAR BASIS ADVERTISEMENT NO: X/2026-27/30");
    expect(out[1].apply_url).toBe("https://apply.example.in/30/apply");
  });

  it("detects stale notices from dates in text or file names", () => {
    expect(looksOld("dated 27.05.2025", "2026-10-27")).toBe(true);
    expect(looksOld("dated 26.10.2026", "2026-10-27")).toBe(false);
    expect(looksOld("https://x.in/docs/03012025_ADV.pdf", "2026-10-27")).toBe(true);
    expect(looksOld("no dates here", "2026-10-27")).toBe(false);
  });

  it("ranks headlines: strong > keyword > official baseline; skips results and excluded words", () => {
    const gc = cfg.govt;
    expect(rankListing("BEL Probationary Engineer Recruitment 2026 – Apply Online", gc).rank).toBe(1);
    expect(rankListing("NIT Project Associate Recruitment 2026 – Apply Online", gc).rank).toBe(0.5);
    expect(rankListing("SSC CGL Result 2026 Out", gc).rank).toBe(0);
    expect(rankListing("AIIMS Nursing Officer Recruitment 2026", gc).rank).toBe(0);
    expect(rankListing("ISRO: Advt No. ICRB:01:2026 dated 26.10.2026", gc, "official").rank).toBe(0.4);
  });

  it("knows a listing it has seen (same URL, or same headline within 7 days)", () => {
    const l = { title: "CSIR CGCRI Project Associate I Recruitment 2026", url: "https://agg/x2", published: "2026-10-27", source: "freejobalert" as const };
    expect(isKnownListing(l, [{ listing_url: "https://agg/x1", title: "CSIR CGCRI Project Associate - I Recruitment 2026", date_found: "2026-10-26" }])).toBe(true);
    expect(isKnownListing(l, [{ listing_url: "https://agg/x1", title: "CSIR CGCRI Project Associate - I Recruitment 2026", date_found: "2026-09-01" }])).toBe(false);
    expect(govtId("https://x.gov.in/a.pdf")).toMatch(/^g_[0-9a-f]{10}$/);
  });
});

describe("eligibility", () => {
  it("computes completed age on a date", () => {
    expect(ageOn("2003-04-15", "2026-04-14")).toEqual({ years: 22, months: 11 });
    expect(ageOn("2003-04-15", "2026-04-15")).toEqual({ years: 23, months: 0 });
  });

  it("applies the upper age limit as 'not reached limit+1' and adds stated relaxations", () => {
    expect(checkAge(post(), g, "", "2026-10-27").check.verdict).toBe("yes");
    expect(checkAge(post({ age: { min: 21, max: 22, cutoff_date: "2026-10-01", quote: "q" } }), g, "", "2026-10-27").check.verdict).toBe("no");
    // 23y 5m on cut-off: max 23 still OK (hasn't turned 24).
    expect(checkAge(post({ age: { min: null, max: 23, cutoff_date: "2026-10-01", quote: "q" } }), g, "", "2026-10-27").check.verdict).toBe("yes");
    const obc = { ...g, category: "OBC-NCL" as const };
    expect(relaxationFor(post(), obc)).toEqual({ years: 3, assumed: "" });
    expect(checkAge(post({ age: { min: null, max: 21, cutoff_date: "2026-10-01", quote: "q" } }), obc, "", "2026-10-27").check.verdict).toBe("yes"); // 21+3
    // Relaxation not stated: assumed from the usual rule, so only "maybe".
    expect(checkAge(post({ age: { min: null, max: 21, cutoff_date: "2026-10-01", quote: "q" }, relaxations: [] }), obc, "", "2026-10-27").check.verdict).toBe("maybe");
  });

  it("matches degree, discipline and percentage", () => {
    expect(checkEducation(post(), g).verdict).toBe("yes");
    expect(checkEducation(post({ education: { ...post().education, degrees: ["M.Tech", "MCA"] } }), g).verdict).toBe("no");
    expect(checkEducation(post({ education: { ...post().education, disciplines: ["Civil Engineering"] } }), g).verdict).toBe("no");
    expect(checkEducation(post({ education: { ...post().education, degrees: ["Graduate in any discipline"], disciplines: ["any"] } }), g).verdict).toBe("yes");
    expect(checkEducation(post({ education: { ...post().education, min_percentage: 85 } }), g).verdict).toBe("no");
    expect(checkEducation(post(), { ...g, graduation: { ...g.graduation, percentage: null } }).verdict).toBe("maybe");
  });

  it("checks a required qualifying exam", () => {
    expect(checkExam(post({ exam: { name: "GATE", papers: ["CS"], years: [2025, 2026], quote: "q" } }), g)?.verdict).toBe("yes");
    expect(checkExam(post({ exam: { name: "GATE", papers: ["CS"], years: [2026], quote: "q" } }), g)?.verdict).toBe("no");
    expect(checkExam(post({ exam: { name: "GATE", papers: ["EC"], years: [], quote: "q" } }), g)?.verdict).toBe("no");
    expect(checkExam(post(), g)).toBeNull();
  });

  it("finds quotes despite line breaks and punctuation", () => {
    expect(quoteFound("Not more than 28 years as on 01.10.2026", "Age:\nnot more than 28\nyears as on 01-10-2026")).toBe(true);
    expect(quoteFound("not more than 28 years", DOC)).toBe(true);
    expect(quoteFound("invented requirement", DOC)).toBe(false);
  });

  it("downgrades unverified criteria to maybe and never says yes without the official text", () => {
    const n = notice([post()]);
    expect(checkNotice(n, g, profile, DOC, { haveOfficialText: true, today: "2026-10-27" }).verdict).toBe("yes");
    expect(checkNotice(n, g, profile, "unrelated text", { haveOfficialText: true, today: "2026-10-27" }).verdict).toBe("maybe");
    expect(checkNotice(n, g, profile, "", { haveOfficialText: false, today: "2026-10-27" }).verdict).toBe("maybe");
    const noQuote = notice([post({ age: { ...post().age, quote: "" } })]);
    expect(checkNotice(noQuote, g, profile, DOC, { haveOfficialText: true, today: "2026-10-27" }).best?.checks[0].verdict).toBe("maybe");
  });

  it("picks the best post, flags closed notices and finds the candidate's fee", () => {
    const n = notice([post({ post_name: "Civil", education: { ...post().education, disciplines: ["Civil"] } }), post()]);
    const r = checkNotice(n, g, profile, DOC, { haveOfficialText: true, today: "2026-12-01" });
    expect(r.best?.post).toBe("Engineer (CS)");
    expect(r.closed).toBe(true);
    expect(feeFor(n, g)).toBe("INR 500");
    expect(feeFor(n, { ...g, category: "SC" })).toBe("nil (exempt)");
  });
});

describe("status decisions", () => {
  const row = { id: "g_1", status: "new", apply_url: "" };
  const values = (r: ReturnType<typeof checkNotice>, n: Notice, rw: Record<string, string> = row) => noticeValues(rw, n, r, cfg.govt, []);
  it("shortlists eligible + relevant, excludes ineligible, marks closed as missed, leaves your statuses alone", () => {
    const n = notice([post()]);
    expect(values(checkNotice(n, g, profile, DOC, { haveOfficialText: true, today: "2026-10-27" }), n).status).toBe("shortlisted");
    const old = notice([post({ age: { ...post().age, max: 20, quote: "not more than 28 years" } })]);
    expect(values(checkNotice(old, g, profile, DOC, { haveOfficialText: true, today: "2026-10-27" }), old).status).toBe("excluded");
    expect(values(checkNotice(n, g, profile, DOC, { haveOfficialText: true, today: "2026-12-01" }), n).status).toBe("missed");
    const mine = values(checkNotice(n, g, profile, DOC, { haveOfficialText: true, today: "2026-10-27" }), n, { ...row, status: "applied" });
    expect(mine.status).toBeUndefined();
    expect(noticeValues(row, n, checkNotice(n, g, profile, DOC, { haveOfficialText: true, today: "2026-10-27" }), cfg.govt, [{ type: "company", value: "Example PSU Limited" }]).status).toBe("excluded");
  });
});

describe("dashboard logic", () => {
  const rows = [
    { id: "a", status: "new", eligibility: "yes", application_end: "2026-10-30", relevance: "50", title: "A", organization: "Org A", post_names: "", notes: "", level: "psu", role_category: "it_software", date_found: "2026-10-20" },
    { id: "b", status: "shortlisted", eligibility: "maybe", application_end: "2026-11-30", relevance: "90", title: "B", organization: "Org B", post_names: "", notes: "", level: "bank", role_category: "banking_finance", date_found: "2026-10-21" },
    { id: "c", status: "missed", eligibility: "yes", application_end: "2026-10-01", relevance: "70", title: "C", organization: "Org C", post_names: "", notes: "", level: "psu", role_category: "it_software", date_found: "2026-09-01" },
  ];
  it("filters, sorts by deadline and lists what closes soon", () => {
    expect(filterGovt(rows, { status: "active" }, "2026-10-27").map((r) => r.id)).toEqual(["a", "b"]);
    expect(filterGovt(rows, { status: "active", sort: "relevance" }, "2026-10-27").map((r) => r.id)).toEqual(["b", "a"]);
    expect(filterGovt(rows, { due: "7" }, "2026-10-27").map((r) => r.id)).toEqual(["a"]);
    expect(deadlinesSoon(rows, "2026-10-27", 7).map((r) => r.id)).toEqual(["a"]);
    expect(daysUntil("2026-10-30", "2026-10-27")).toBe(3);
  });
  it("records applied date + application number, and clears reasons when leaving a state", () => {
    expect(govtStatusValues({ status: "applying" }, "applied", "2026-10-27", { applicationNo: "R-1" })).toEqual({ status: "applied", applied_date: "2026-10-27", application_no: "R-1" });
    expect(govtStatusValues({ status: "needs_me", needs_me_reason: "otp" }, "ready_to_apply", "2026-10-27", {})).toEqual({ status: "ready_to_apply", needs_me_reason: "" });
  });
});
