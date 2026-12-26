// Pure helpers behind the Jobs list and the Follow-ups page.
import { describe, expect, it } from "vitest";
import { excludableByCompany, parseLimit, statusFilter, statusView } from "../src/lib/ui/filters";
import { followUpDate, followUpNote, waitingFollowUps } from "../src/lib/ui/followup-note";

describe("jobs list URL state", () => {
  it("shows active jobs by default, and everything only when asked", () => {
    expect(statusView(undefined)).toBe("active");
    expect(statusView("")).toBe("active");
    expect(statusView("interview")).toBe("interview");
    expect(statusFilter("active")).toBe("active");
    expect(statusFilter(statusView("all"))).toBeUndefined();
  });
  it("never shows less than a page, whatever the URL says", () => {
    expect(parseLimit(undefined, 100)).toBe(100);
    expect(parseLimit("300", 100)).toBe(300);
    for (const bad of ["abc", "-5", "0", "", "Infinity"]) expect(parseLimit(bad, 100)).toBe(100);
  });
  it("counts only the jobs a company exclusion would mark", () => {
    const rows = ["new", "shortlisted", "needs_me", "", "applied", "interview", "offer", "rejected", "excluded"].map((status) => ({ company: "Acme", status }));
    const counts = excludableByCompany([...rows, { company: "Done", status: "applied" }]);
    expect(counts.get("Acme")).toBe(4);
    expect(counts.get("Done")).toBe(0);
  });
});

describe("follow-up note", () => {
  it("is filled from the row and the name", () => {
    expect(followUpNote({ company: "Groww", title: "Backend Engineer", appliedOn: "28 Oct", name: "Asha Rao" })).toBe(
      "Hi hiring team at Groww,\n\nI applied for the Backend Engineer role on 28 Oct and wanted to check in. I'm still very interested.\n\nThanks for your time,\nAsha Rao",
    );
  });
  it("leaves out what isn't known instead of inventing it", () => {
    const note = followUpNote({ company: " ", title: "SRE" });
    expect(note).toBe("Hi,\n\nI recently applied for the SRE role and wanted to check in. I'm still very interested.\n\nThanks for your time,");
    expect(note).not.toMatch(/undefined|[[\]{}]/);
  });
});

describe("waiting follow-ups", () => {
  const row = (p: Record<string, string>) => ({ status: "applied", applied_date: "2026-10-20", follow_up_date: "", follow_up_count: "", response_date: "", ...p });
  it("falls back to the applied date plus the configured days", () => {
    expect(followUpDate(row({}), 7)).toBe("2026-10-27");
    expect(followUpDate(row({ follow_up_date: "2026-11-01" }), 7)).toBe("2026-11-01");
    expect(followUpDate(row({ applied_date: "" }), 7)).toBe("");
  });
  it("counts what isn't due and finds the next date you can act on", () => {
    const due = row({ id: "due" });
    const rows = [
      due,
      row({ id: "later", follow_up_date: "2026-11-09" }),
      row({ id: "next", follow_up_date: "2026-11-05" }),
      row({ id: "used-up", follow_up_date: "2026-11-01", follow_up_count: "2" }),
      row({ id: "other", status: "interview" }),
    ];
    expect(waitingFollowUps(rows, [due], 7, 2)).toEqual({ count: 3, next: "2026-11-05" });
    expect(waitingFollowUps([due], [due], 7, 2)).toEqual({ count: 0, next: null });
  });
});
