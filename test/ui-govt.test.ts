import { describe, expect, it } from "vitest";
import type { Row } from "../src/lib/schema";
import { activeFilterChips, clearFiltersHref, countActive } from "../src/lib/ui/filters";
import { excludableByOrg, GOVT_CHIPS, GOVT_FILTER_KEYS, GOVT_MORE_KEYS, govtBack, govtParams, govtViews, noticeHref, toGovtFilters, withStatus } from "../src/lib/ui/govt-filters";
import { govtNextStep, type GovtStepInput } from "../src/lib/ui/govt-next-step";

const TODAY = "2026-12-22";
const row = (o: Partial<Row> = {}): Row => ({
  id: "g1", title: "", organization: "CDAC", post_names: "", notes: "", status: "new", eligibility: "yes", level: "psu", role_category: "it_software", application_end: "2026-12-26",
  relevance: "", date_found: "", doc_status: "fetched", kit_link: "", needs_me_reason: "", excluded_reason: "", exam_date: "", application_no: "", ...(o as Row),
});

describe("govtNextStep", () => {
  const step = (o: Partial<Row> = {}, rest: Partial<GovtStepInput> = {}) => govtNextStep({ row: row(o), days: 4, hasNotice: true, hasProfile: true, ...rest });

  it("needs you: shows the reason first, whatever else is true", () => {
    const s = step({ status: "needs_me", needs_me_reason: "Upload a photo" }, { hasNotice: false, days: -2 });
    expect(s).toMatchObject({ tone: "attention", body: "Upload a photo." });
    expect(s.actions[0]).toBe("open_apply");
    expect(step({ status: "needs_me" }).body).toMatch(/See the notes/);
  });
  it("not read: read the notice, or check it yourself when it couldn't be reached", () => {
    expect(step({ eligibility: "", doc_status: "pending" }, { hasNotice: false })).toMatchObject({ title: "Read the notice", actions: ["read", "open_notice"] });
    expect(step({ doc_status: "unreachable" }, { hasNotice: false }).actions).toEqual(["open_notice", "read"]);
    expect(step({ doc_status: "no_link" }, { hasNotice: false }).title).toBe("Find the official notice");
  });
  it("eligible without a kit: build it", () => {
    expect(step()).toMatchObject({ title: "Build the application kit", actions: ["build_kit", "open_notice"] });
    expect(step().body).toContain("Closes in 4 days.");
    expect(step({}, { days: null }).body).not.toMatch(/Closes|deadline/i);
  });
  it("unverified: the notice comes before the kit", () => {
    expect(step({ eligibility: "maybe" }).actions[0]).toBe("open_notice");
    expect(step({ eligibility: "maybe", kit_link: "https://x" })).toMatchObject({ title: "Apply on the official site", tone: "warning" });
  });
  it("kit ready: apply", () => {
    expect(step({ kit_link: "https://x" })).toMatchObject({ tone: "success", actions: ["open_apply", "open_kit"] });
    expect(step({ kit_link: "https://x", status: "applying" }).title).toMatch(/apply agent/);
  });
  it("not eligible, or no profile: never offers the kit", () => {
    expect(step({ eligibility: "no" }).actions).toEqual(["see_criteria", "recheck"]);
    expect(step({}, { hasProfile: false }).actions).not.toContain("build_kit");
  });
  it("closed: only when you hadn't applied", () => {
    expect(step({}, { days: -3 })).toMatchObject({ title: "Applications have closed" });
    expect(step({ status: "applied", application_no: "A-7" }, { days: -3 }).body).toContain("A-7");
    expect(step({}, { days: 0 }).title).toBe("Build the application kit");
  });
  it("outcomes", () => {
    expect(step({ status: "exam_scheduled", exam_date: "2027-01-10" }).body).toContain("Sun, 10 Jan");
    expect(step({ status: "exam_scheduled", exam_date: "March 2027" }).body).toContain("March 2027");
    expect(step({ status: "excluded", excluded_reason: "too far" }).body).toBe("Reason: too far. Change its status to bring it back.");
    for (const status of ["selected", "rejected", "missed"]) expect(step({ status }).title).toBeTruthy();
  });
});

describe("government list params", () => {
  it("keeps known params, drops the default view and reads the old empty status as all", () => {
    expect(govtParams({ status: "active", q: " isro ", msg: "Saved", eligibility: ["yes", "no"], level: "" })).toEqual({ q: "isro", eligibility: "yes" });
    expect(govtParams({ status: "" })).toEqual({ status: "all" });
    expect(toGovtFilters({}).status).toBe("active");
    expect(toGovtFilters({ status: "all", limit: "200" })).toEqual({ status: "" });
  });
  it("chips name each filter and remove only it", () => {
    const p = govtParams({ status: "new", eligibility: "maybe", level: "psu", category: "it_software", due: "7", sort: "found" });
    const chips = activeFilterChips(p, GOVT_CHIPS, "/govt");
    expect(chips.map((c) => c.label)).toEqual(["Check eligibility", "Employer: PSU", "Work: IT and software", "Closing within 7 days"]);
    expect(chips[3].removeHref).not.toContain("due=");
    expect(chips[3].removeHref).toContain("status=new");
    expect(countActive(p, GOVT_MORE_KEYS)).toBe(4);
    expect(clearFiltersHref("/govt", p, GOVT_FILTER_KEYS)).toBe("/govt?status=new&sort=found");
  });
  it("back links only lead to the government list", () => {
    expect(govtBack("/govt?due=7")).toBe("/govt?due=7");
    for (const bad of [undefined, "", "//evil.example", "https://evil.example", "/govtevil", "/jobs"]) expect(govtBack(bad)).toBe("/govt");
    const href = noticeHref("g1", "/govt?q=a%26b&due=7");
    expect(new URL(href, "http://x").searchParams.get("back")).toBe("/govt?q=a%26b&due=7");
  });
});

describe("government list counts", () => {
  const rows = withStatus([row({ status: "" }), row({ status: "shortlisted", eligibility: "no" }), row({ status: "excluded" }), row({ status: "missed" }), row({ status: "applied", organization: "ISRO" })]);
  const count = (label: string, p = {}) => govtViews(rows, p, TODAY).find((v) => v.label === label)?.count;

  it("match what each view shows, other filters included", () => {
    expect([count("Active"), count("New"), count("All"), count("Excluded"), count("Missed deadline")]).toEqual([3, 1, 5, 1, 1]);
    expect(count("Active", { eligibility: "no" })).toBe(1);
  });
  it("hide rare empty views unless one is open", () => {
    expect(count("Selected")).toBeUndefined();
    expect(govtViews(rows, { status: "selected" }, TODAY).find((v) => v.active)?.label).toBe("Selected");
    expect(govtViews(rows, {}, TODAY)[0]).toMatchObject({ label: "Active", active: true, href: "/govt" });
  });
  it("organization counts follow the bulk action's rule", () => {
    expect(Object.fromEntries(excludableByOrg(rows))).toEqual({ CDAC: 2 });
  });
});
