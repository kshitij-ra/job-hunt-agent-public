import { describe, expect, it } from "vitest";
import {
  addDays, applyQueue, calibration, computeStats, filterJobs, followUpsDue, myScoreValues, overloadedCompanies, statusChangeValues, toCsv,
} from "../src/lib/dashboard/logic";
import { learnedEntry } from "../src/lib/github";
import { parseExperienceBank } from "../src/lib/experience";
import type { Row } from "../src/lib/schema";

const T = "2026-10-27";
const job = (p: Partial<Row>): Row => ({
  id: Math.random().toString(36).slice(2), title: "SDE", company: "Acme", location: "Pune", source: "lever", status: "new",
  final_score: "", ai_score: "", my_score: "", date_found: T, applied_date: "", response_date: "", follow_up_date: "", follow_up_count: "0",
  remote: "onsite", prep_needed: "no", materials_status: "none", deadline: "", posted_date: "", notes: "", matched_skills: "", missing_skills: "", ...p,
});

describe("stats", () => {
  it("counts funnel, sources and response rate", () => {
    const jobs = [
      job({ final_score: "80", status: "shortlisted", source: "greenhouse" }),
      job({ final_score: "70", status: "applied", applied_date: "2026-10-10" }),
      job({ final_score: "90", status: "interview", applied_date: "2026-10-01", response_date: "2026-10-05" }),
      job({ status: "new", date_found: "2026-10-01" }),
    ];
    const s = computeStats(jobs, T);
    expect(s.total).toBe(4);
    expect(s.foundToday).toBe(3);
    expect(s.scored).toBe(3);
    expect(s.applied).toBe(2);
    expect(s.responseRate).toBe(50);
    expect(s.funnel.find((f) => f.label === "Interview")!.count).toBe(1);
    expect(s.bySource[0]).toEqual({ label: "lever", count: 3 });
    expect(s.followUpsDue).toBe(1); // applied 10-10, no response, 7 days passed
  });
  it("calibration groups applied jobs by score band", () => {
    const cal = calibration([job({ final_score: "85", applied_date: "x", status: "interview" }), job({ final_score: "82", applied_date: "x", status: "applied" })]);
    expect(cal.find((b) => b.band === "80–89")).toEqual({ band: "80–89", applied: 2, responded: 1, rate: 50 });
  });
});

describe("follow-ups", () => {
  it("due when follow_up_date passed, no response, under the cap", () => {
    const jobs = [
      job({ id: "a", status: "applied", applied_date: "2026-10-01", follow_up_date: "2026-10-20" }),
      job({ id: "b", status: "applied", applied_date: "2026-10-25" }),
      job({ id: "c", status: "applied", applied_date: "2026-10-01", follow_up_count: "2" }),
      job({ id: "d", status: "applied", applied_date: "2026-10-01", response_date: "2026-10-03" }),
    ];
    expect(followUpsDue(jobs, T).map((r) => r.id)).toEqual(["a"]);
  });
  it("addDays", () => expect(addDays("2026-10-28", 7)).toBe("2026-11-04"));
});

describe("filters and queue", () => {
  const jobs = [
    job({ id: "1", title: "Backend SDE", final_score: "88", status: "shortlisted", missing_skills: "kafka (quick_learn)" }),
    job({ id: "2", title: "Frontend Dev", final_score: "55", status: "excluded" }),
    job({ id: "3", title: "Data Eng", final_score: "72", status: "ready_to_apply", deadline: "2026-10-28" }),
    job({ id: "4", title: "SRE", final_score: "91", status: "ready_to_apply" }),
  ];
  it("search, status=active, score range, sorting", () => {
    expect(filterJobs(jobs, { q: "kafka" }).map((r) => r.id)).toEqual(["1"]);
    expect(filterJobs(jobs, { status: "active" }).map((r) => r.id)).toEqual(["4", "1", "3"]);
    expect(filterJobs(jobs, { min: "70", max: "89" }).map((r) => r.id)).toEqual(["1", "3"]);
    expect(filterJobs(jobs, { sort: "title", dir: "asc" }).map((r) => r.title)).toEqual(["Backend SDE", "Data Eng", "Frontend Dev", "SRE"]);
  });
  it("apply queue puts imminent deadlines first, then score", () => {
    expect(applyQueue(jobs, T).map((r) => r.id)).toEqual(["3", "4"]);
  });
  it("flags companies with too many active applications", () => {
    const many = [job({ status: "applied" }), job({ status: "interview" }), job({ status: "applying" })];
    expect(overloadedCompanies(many, 2)).toEqual([{ company: "Acme", active: 3 }]);
  });
});

describe("mutations", () => {
  it("applied sets applied/follow-up dates; responses set response_date", () => {
    expect(statusChangeValues(job({}), "applied", T, 7)).toEqual({ status: "applied", applied_date: T, follow_up_date: "2026-11-03" });
    expect(statusChangeValues(job({ applied_date: "2026-10-01" }), "interview", T, 7)).toMatchObject({ response_date: T });
    expect(statusChangeValues(job({ excluded_reason: "x" }), "shortlisted", T, 7)).toMatchObject({ excluded_reason: "" });
  });
  it("my_score override drives final_score and can be cleared", () => {
    expect(myScoreValues(job({ ai_score: "70" }), "85")).toEqual({ my_score: "85", final_score: "85" });
    expect(myScoreValues(job({ ai_score: "70", my_score: "85" }), "")).toEqual({ my_score: "", final_score: "70" });
    expect(() => myScoreValues(job({}), "150")).toThrow();
  });
  it("CSV escapes quotes/commas and neutralises formulas", () => {
    const csv = toCsv([{ a: 'He said "hi", ok', b: "=HYPERLINK(1)" }], ["a", "b"]);
    expect(csv).toBe('a,b\n"He said ""hi"", ok",\'=HYPERLINK(1)');
  });
});

describe("mark learned", () => {
  it("produces an experience-bank entry the parser understands", () => {
    const md = "## learned | Skills learned\n" + learnedEntry("Kafka", "Built a Kafka consumer\nfor order events", "https://github.com/x/y", T);
    const [e] = parseExperienceBank(md);
    expect(e).toMatchObject({ id: "learned.kafka", section: "learned", link: "https://github.com/x/y", skills: ["Kafka"] });
    expect(e.bullets).toEqual(["Built a Kafka consumer for order events"]);
    expect(e.ownership).toContain("built alone");
  });
});
