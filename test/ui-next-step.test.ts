// The job page's pure logic: the "next step" rules, its URLs, and plain words for the checks.
import { describe, expect, it } from "vitest";
import { MATERIALS_STATUS, STATUSES, type Row } from "../src/lib/schema";
import { atsLabel, issueLabel, issueWhere, jobHref, jobTab, parseBreakdown, safeBack, truthWords } from "../src/lib/ui/job-page";
import { nextStep, type NextStepContext } from "../src/lib/ui/next-step";

const ctx: NextStepContext = { today: "2026-11-10", now: new Date("2026-11-10T10:00:00Z"), tz: "Asia/Kolkata", followUpDays: 7, maxFollowUps: 2, shortlistThreshold: 54 };
const step = (over: Row) => nextStep({ id: "j_1", company: "Acme", status: "new", materials_status: "", final_score: "70", ...over } as Row, ctx);

describe("nextStep: one case per rule", () => {
  it("closed posting wins before anything is submitted", () => {
    expect(step({ liveness: "closed", status: "shortlisted" })).toMatchObject({ kind: "posting_closed", title: "This posting looks closed" });
    expect(step({ liveness: "closed", status: "needs_me" }).kind).toBe("posting_closed");
    expect(step({ liveness: "closed", status: "applied", follow_up_date: "2026-11-20" }).kind).toBe("waiting");
    expect(step({ liveness: "closed", status: "excluded" }).kind).toBe("closed_out");
  });
  it("needs_me shows the reason", () => {
    expect(step({ status: "needs_me", needs_me_reason: "create an account" })).toMatchObject({ kind: "needs_me", body: "Create an account", tone: "attention" });
    expect(step({ status: "needs_me" }).body).toContain("Check the notes");
  });
  it("applying", () => expect(step({ status: "applying", materials_status: "ready" }).kind).toBe("applying"));
  it("prep_first names the skills", () => {
    expect(step({ status: "prep_first", quick_learn_skills: "Kafka; gRPC" })).toMatchObject({ kind: "learn_first", title: "Learn Kafka and gRPC first" });
    expect(step({ status: "prep_first", missing_skills: "kafka (quick_learn); k8s (hard)" }).title).toBe("Learn kafka first");
    expect(step({ status: "prep_first" }).title).toBe("Learn the missing skills first");
  });
  it("shortlisted without materials, or after a failure", () => {
    expect(step({ status: "shortlisted" })).toMatchObject({ kind: "generate", tone: "info" });
    expect(step({ status: "shortlisted", materials_status: "failed" })).toMatchObject({ kind: "generate", tone: "danger" });
  });
  it("materials running, then stuck after two hours", () => {
    const running = step({ status: "shortlisted", materials_status: "generating", last_updated: "2026-11-10T09:48:00Z" });
    expect(running).toMatchObject({ kind: "materials_running" });
    expect(running.body).toContain("12 min ago");
    expect(step({ status: "shortlisted", materials_status: "queued", last_updated: "2026-11-10T07:00:00Z" }).kind).toBe("materials_stuck");
    expect(step({ status: "shortlisted", materials_status: "queued" }).kind).toBe("materials_running");
  });
  it("materials ready, also when the job is already in the queue", () => {
    expect(step({ status: "shortlisted", materials_status: "ready" }).kind).toBe("review_materials");
    const queued = step({ status: "ready_to_apply", materials_status: "ready" });
    expect(queued.kind).toBe("review_materials");
    expect(queued.body).toContain("aren't approved");
  });
  it("approved but not in the queue", () => expect(step({ status: "shortlisted", materials_status: "approved" }).kind).toBe("queue_approved"));
  it("ready to apply, with and without materials", () => {
    expect(step({ status: "ready_to_apply", materials_status: "approved" }).kind).toBe("apply");
    expect(step({ status: "ready_to_apply" }).kind).toBe("apply_without_materials");
    expect(step({ status: "ready_to_apply", materials_status: "failed" }).body).toContain("failed");
  });
  it("applied with a follow-up due", () => {
    expect(step({ status: "applied", applied_date: "2026-11-01", follow_up_date: "2026-11-08" })).toMatchObject({ kind: "follow_up", title: "Follow up with Acme" });
  });
  it("applied and waiting", () => {
    const s = step({ status: "applied", applied_date: "2026-11-08", follow_up_date: "2026-11-15" });
    expect(s.kind).toBe("waiting");
    expect(s.body).toBe("Applied on 8 Nov. Follow up on 15 Nov if they haven't replied.");
    expect(step({ status: "applied", follow_up_count: "2", follow_up_date: "2026-11-01" }).body).toContain("2 times");
  });
  it("interview and offer", () => {
    expect(step({ status: "interview", materials_status: "ready" })).toMatchObject({ kind: "responded", title: "Interview stage" });
    expect(step({ status: "offer" })).toMatchObject({ kind: "responded", title: "Offer" });
  });
  it("new: below the threshold, above it, and not scored", () => {
    expect(step({ final_score: "40", missing_skills: "go (quick_learn); java (hard)" })).toMatchObject({ kind: "weak_match", title: "Not a strong match", body: "The biggest gap is java (hard gap)." });
    expect(step({ final_score: "40" }).body).toContain("54");
    expect(step({ final_score: "54" }).kind).toBe("undecided");
    expect(step({ final_score: "" }).kind).toBe("unscored");
    expect(step({ status: "", final_score: "0" }).kind).toBe("weak_match");
  });
  it("excluded and rejected", () => {
    expect(step({ status: "excluded", excluded_reason: "not eligible: 8 years" })).toMatchObject({ kind: "closed_out", title: "Excluded", body: "Not eligible: 8 years" });
    expect(step({ status: "rejected" })).toMatchObject({ kind: "closed_out", title: "Rejected" });
  });
  it("always says something, for every combination and for unknown values", () => {
    for (const status of [...STATUSES, "", "something_new"])
      for (const materials_status of [...MATERIALS_STATUS, "", "odd"]) {
        const s = step({ status, materials_status });
        expect(s.title && s.body, `${status}/${materials_status}`).toBeTruthy();
        expect(s.title + s.body).not.toMatch(/undefined|NaN|\w_\w/);
      }
  });
});

describe("job page URLs", () => {
  it("accept only the jobs list as the way back", () => {
    expect(safeBack("/jobs?status=shortlisted&q=a%20b")).toBe("/jobs?status=shortlisted&q=a%20b");
    expect(safeBack("/jobs")).toBe("/jobs");
    for (const bad of [undefined, "", "//evil.com", "/jobs/../x", "/jobsite", "https://evil.com/jobs", "javascript:alert(1)", "/queue"]) expect(safeBack(bad)).toBeUndefined();
  });
  it("keep the list in the tab links", () => {
    expect(jobHref("j_1", "overview")).toBe("/jobs/j_1");
    const href = jobHref("j_1", "materials", "/jobs?q=go&min=60");
    const q = new URL(href, "http://x").searchParams;
    expect([q.get("tab"), q.get("back")]).toEqual(["materials", "/jobs?q=go&min=60"]);
  });
  it("fall back to the overview tab", () => {
    expect(jobTab("activity")).toBe("activity");
    expect(jobTab("nope")).toBe("overview");
    expect(jobTab(undefined)).toBe("overview");
  });
});

describe("plain words for the checks", () => {
  it("truth check", () => {
    expect(truthWords("")).toBeNull();
    expect(truthWords("pass")).toEqual({ label: "Every claim is supported", flagged: false });
    expect(truthWords("pass: 0 P0, 2 P1")).toEqual({ label: "2 claims to double-check", flagged: false });
    expect(truthWords("flagged: 1 P0, 1 P1")).toEqual({ label: "1 unsupported claim, 1 claim to double-check", flagged: true });
    expect(truthWords("flagged: cover letter")?.label).toContain("cover letter");
  });
  it("issue types and places", () => {
    const names = new Map([["acme", "Acme Corp"], ["projects.sso", "SSO demo"]]);
    expect(issueLabel("invented_metric")).toBe("Number isn't in your profile");
    expect(issueLabel("review:weak_verb")).toBe("Weak verb");
    expect(issueWhere("experience.acme[1]", names)).toBe("Acme Corp, bullet 2");
    expect(issueWhere("experience.acme.0", names)).toBe("Acme Corp, bullet 1");
    expect(issueWhere("projects.projects.sso[0]", names)).toBe("SSO demo, bullet 1");
    expect(issueWhere("skills.Languages", names)).toBe("Skills, Languages");
    expect(issueWhere("headline", names)).toBe("Headline");
    expect(issueWhere("experience[0]", names)).toBe("Experience");
  });
  it("ATS checks and the score breakdown", () => {
    expect(atsLabel('heading "SKILLS"', false)).toBe("Skills heading missing");
    expect(atsLabel("page limit", true)).toBe("Fits the page limit");
    expect(atsLabel("Single column", true)).toBe("Single column");
    expect(parseBreakdown("skills=80 junk growth=x role_fit=0")).toEqual([{ key: "skills", value: 80 }, { key: "role_fit", value: 0 }]);
  });
});
