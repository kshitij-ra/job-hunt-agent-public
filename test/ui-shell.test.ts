import { describe, expect, it } from "vitest";
import type { Row } from "../src/lib/schema";
import { ALL_ITEMS, isActivePath, MORE_ITEMS, navBadge, navCounts, pageTitle, TAB_ITEMS } from "../src/lib/ui/nav";
import { addRecent, buildPaletteIndex, matchScore, MAX_ENTRIES, parseRecent, search, type RecentEntry } from "../src/lib/ui/palette";

const TODAY = "2026-12-22";
const FOLLOW_UP = { days: 7, max_follow_ups: 2 };

describe("navCounts", () => {
  const jobs: Row[] = [
    { id: "1", status: "ready_to_apply" },
    { id: "2", status: "ready_to_apply" },
    { id: "3", status: "needs_me" },
    { id: "4", status: "applied", applied_date: "2026-12-01" },
    { id: "5", status: "applied", applied_date: "2026-12-21" },
    { id: "6", status: "applied", applied_date: "2026-12-01", follow_up_count: "2" },
  ];
  const govt: Row[] = [
    { id: "g1", status: "new", eligibility: "yes", application_end: "2026-12-25" },
    { id: "g2", status: "new", eligibility: "no", application_end: "2026-12-25" },
    { id: "g3", status: "applied", eligibility: "yes", application_end: "2026-12-25" },
    { id: "g4", status: "shortlisted", eligibility: "maybe", application_end: "2027-01-30" },
  ];

  it("counts the queue, what needs you, follow-ups due and deadlines within 7 days", () => {
    expect(navCounts(jobs, govt, FOLLOW_UP, TODAY)).toEqual({ queue: 2, needsYou: 1, followups: 1, govt: 1 });
  });

  it("words each badge, and shows none for zero", () => {
    const c = navCounts(jobs, govt, FOLLOW_UP, TODAY);
    expect(navBadge("queue", c)).toEqual({ count: 2, attention: true, text: "2 ready to apply, 1 needs you" });
    expect(navBadge("followups", c)).toEqual({ count: null, attention: true, text: "1 follow-up due" });
    expect(navBadge("govt", c)).toEqual({ count: 1, attention: false, text: "1 closing within 7 days" });
    const none = { queue: 0, needsYou: 0, followups: 0, govt: 0 };
    for (const key of ["queue", "followups", "govt"] as const) expect(navBadge(key, none)).toBeNull();
    expect(navBadge("queue", { ...none, needsYou: 2 })).toEqual({ count: null, attention: true, text: "2 need you" });
  });
});

describe("active path", () => {
  it("matches a section by prefix and Today only exactly", () => {
    expect(isActivePath("/jobs/abc", "/jobs")).toBe(true);
    expect(isActivePath("/jobs", "/jobs")).toBe(true);
    expect(isActivePath("/jobsearch", "/jobs")).toBe(false);
    expect(isActivePath("/", "/")).toBe(true);
    expect(isActivePath("/jobs", "/")).toBe(false);
  });

  it("titles the top bar from the nav", () => {
    expect(pageTitle("/")).toBe("Today");
    expect(pageTitle("/jobs/abc")).toBe("Jobs");
    expect(pageTitle("/govt/g_1")).toBe("Government jobs");
    expect(pageTitle("/nope")).toBe("Job Hunt");
  });

  it("reaches every page from the phone's tab bar or its More sheet", () => {
    expect([...TAB_ITEMS, ...MORE_ITEMS].map((i) => i.href).sort()).toEqual(ALL_ITEMS.map((i) => i.href).sort());
  });
});

describe("palette index", () => {
  const jobs: Row[] = [
    { id: "low", title: "QA Engineer", company: "Acme", status: "new", ai_score: "40", notes: "private", jd_url: "https://example.com" },
    { id: "gone", title: "Old role", company: "Acme", status: "excluded", ai_score: "99" },
    { id: "best", title: "IAM Engineer", company: "Initech", status: "shortlisted", ai_score: "70", my_score: "90" },
    { id: "", title: "No id", company: "Acme" },
  ];
  const govt: Row[] = [{ id: "g1", organization: "Sample Board", title: "Recruitment 2026", post_names: "Junior Engineer" }];

  it("carries only ids, names, status and score, best first and closed rows last", () => {
    const index = buildPaletteIndex(jobs, govt);
    expect(index.jobs).toEqual([
      { id: "best", title: "IAM Engineer", company: "Initech", status: "shortlisted", score: 90 },
      { id: "low", title: "QA Engineer", company: "Acme", status: "new", score: 40 },
      { id: "gone", title: "Old role", company: "Acme", status: "excluded", score: 99 },
    ]);
    expect(index.govt).toEqual([{ id: "g1", org: "Sample Board", post: "Junior Engineer", status: "new" }]);
  });

  it("caps the total", () => {
    const many = Array.from({ length: MAX_ENTRIES + 50 }, (_, i) => ({ id: `j${i}`, title: "T", company: "C" }));
    const index = buildPaletteIndex(many, govt);
    expect(index.jobs.length + index.govt.length).toBe(MAX_ENTRIES);
  });

  it("finds words in any order, word starts first", () => {
    expect(matchScore("IAM Engineer Initech", "initech iam")).toBeGreaterThan(0);
    expect(matchScore("IAM Engineer Initech", "initech python")).toBe(0);
    expect(search(["Miami desk", "IAM Engineer"], "iam", (s) => s, 5)).toEqual(["IAM Engineer", "Miami desk"]);
    expect(search(["a", "b"], "  ", (s) => s, 5)).toEqual([]);
  });

  it("keeps the last five opened, without repeats, and ignores bad storage", () => {
    let list: RecentEntry[] = [];
    for (const n of [1, 2, 3, 4, 5, 6, 3]) list = addRecent(list, { href: `/jobs/${n}`, title: `Job ${n}`, sub: "Acme" });
    expect(list.map((e) => e.href)).toEqual(["/jobs/3", "/jobs/6", "/jobs/5", "/jobs/4", "/jobs/2"]);
    expect(parseRecent(JSON.stringify(list))).toEqual(list);
    expect(parseRecent("not json")).toEqual([]);
    expect(parseRecent('{"a":1}')).toEqual([]);
    expect(parseRecent('[{"href":"https://example.com","title":"x","sub":""},{"href":"//example.com","title":"x","sub":""},null]')).toEqual([]);
  });
});
