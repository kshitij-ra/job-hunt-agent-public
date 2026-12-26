// Pure helpers behind the component library (src/lib/ui/*). The components
// themselves are checked on /dev/ui; this covers the logic they read.
import { describe, expect, it } from "vitest";
import { deadlineKind, deadlineText, scoreBand, scoreLabel } from "../src/lib/ui/bands";
import { activeFilterChips, clearFiltersHref, countActive, limitHref, showingLabel, sortHref, sortState, statusCounts, toQuery, withParams, type ChipSpec } from "../src/lib/ui/filters";
import { fieldLabel, groupHistory, type HistoryRow } from "../src/lib/ui/timeline";
import { isBlank, splitUnchanged } from "../src/lib/ui/text";

const T = { apply: 75, shortlist: 60 };

describe("score bands", () => {
  it("follow the pipeline thresholds", () => {
    expect(scoreBand(75, T)).toBe("apply");
    expect(scoreBand(74, T)).toBe("shortlist");
    expect(scoreBand(60, T)).toBe("shortlist");
    expect(scoreBand(59, T)).toBe("below");
    expect(scoreBand(0, T)).toBe("below");
    expect(scoreBand(null, T)).toBe("unscored");
    expect(scoreBand(undefined, T)).toBe("unscored");
    expect(scoreBand(Number.NaN, T)).toBe("unscored");
  });
  it("name the band in the accessible label", () => {
    expect(scoreLabel(82, T)).toBe("Score 82, above your apply threshold");
    expect(scoreLabel(68, T)).toBe("Score 68, shortlist range");
    expect(scoreLabel(46, T)).toBe("Score 46, below shortlist");
    expect(scoreLabel(null, T)).toBe("Not scored yet");
  });
  it("name your own score and the AI's", () => {
    expect(scoreLabel(90, T, { ai: 72 })).toBe("Your score 90, above your apply threshold. AI scored 72.");
    expect(scoreLabel(90, T, { ai: null })).toContain("Not scored by the AI.");
  });
});

describe("deadline urgency", () => {
  it("is red within 3 days, amber within 7, quiet once passed", () => {
    expect(deadlineKind(0)).toBe("urgent");
    expect(deadlineKind(3)).toBe("urgent");
    expect(deadlineKind(4)).toBe("soon");
    expect(deadlineKind(7)).toBe("soon");
    expect(deadlineKind(8)).toBe("later");
    expect(deadlineKind(-1)).toBe("past");
    expect(deadlineKind(null)).toBe("none");
  });
  it("reads as a sentence", () => {
    expect(deadlineText(2)).toBe("Closes in 2 days");
    expect(deadlineText(0)).toBe("Closes today");
    expect(deadlineText(-3)).toBe("Closed 3 days ago");
    expect(deadlineText(null)).toBe("No closing date");
  });
});

describe("sorting", () => {
  const p = { q: "go", status: "active", sort: "score", dir: "desc", limit: "200", msg: "Saved" };
  it("flips a descending column to ascending and starts others descending", () => {
    expect(sortState(p, "score")).toBe("desc");
    expect(sortState({ ...p, dir: "asc" }, "score")).toBe("asc");
    expect(sortState(p, "title")).toBeNull();
    expect(sortHref("/jobs", p, "score")).toBe("/jobs?q=go&status=active&sort=score&dir=asc");
    expect(sortHref("/jobs", { ...p, dir: "asc" }, "score")).toBe("/jobs?q=go&status=active&sort=score&dir=desc");
    expect(sortHref("/jobs", p, "title")).toBe("/jobs?q=go&status=active&sort=title&dir=desc");
    expect(sortHref("/jobs", p, "title", { firstDir: "asc" })).toBe("/jobs?q=go&status=active&sort=title&dir=asc");
  });
  it("treats the default sort as active when the URL has none", () => {
    expect(sortState({}, "score", "score")).toBe("desc");
    expect(sortState({}, "title", "score")).toBeNull();
    expect(sortHref("/jobs", {}, "score", { defaultSort: "score" })).toBe("/jobs?sort=score&dir=asc");
  });
  it("drops the page size, the message and its tone", () => {
    const href = sortHref("/jobs", p, "date");
    expect(href).not.toContain("limit");
    expect(href).not.toContain("msg");
  });
});

describe("query strings", () => {
  it("keeps order and drops empty values", () => {
    expect(toQuery({ a: "1", b: "", c: undefined, d: "x y" })).toBe("a=1&d=x+y");
  });
  it("applies changes and removes a param set to undefined", () => {
    expect(withParams("/jobs", { a: "1", b: "2" }, { b: undefined, c: "3" })).toBe("/jobs?a=1&c=3");
    expect(withParams("/jobs", { msg: "hi" })).toBe("/jobs");
  });
});

describe("page size", () => {
  it("grows limit and keeps the other params, dropping only the message", () => {
    expect(limitHref("/jobs", { q: "go", sort: "score", msg: "Saved", limit: "100" }, 200)).toBe("/jobs?q=go&sort=score&limit=200");
  });
});

describe("filter chips", () => {
  const specs: Record<string, ChipSpec> = {
    status: { label: "Status", value: (v) => (v === "shortlisted" ? "Shortlisted" : v) },
    min: { label: "Score", chip: (v) => `Score ≥ ${v}` },
    company: { label: "Company" },
  };
  const filters = { status: "shortlisted", min: "70", company: "", sort: "score", q: "go" };
  it("makes one chip per active filter, in spec order, and ignores keys with no spec", () => {
    const chips = activeFilterChips(filters, specs, "/jobs");
    expect(chips.map((c) => c.label)).toEqual(["Status: Shortlisted", "Score ≥ 70"]);
  });
  it("removing a chip keeps the other params", () => {
    const [status, min] = activeFilterChips(filters, specs, "/jobs");
    expect(status.removeHref).toBe("/jobs?min=70&sort=score&q=go");
    expect(min.removeHref).toBe("/jobs?status=shortlisted&sort=score&q=go");
  });
  it("labels the remove button with the filter it removes", () => {
    const [status, min] = activeFilterChips(filters, specs, "/jobs");
    expect(status.removeLabel).toBe("Remove filter: Status Shortlisted");
    expect(min.removeLabel).toBe("Remove filter: Score ≥ 70");
  });
  it("shows nothing when no filter is active", () => {
    expect(activeFilterChips({ sort: "score" }, specs, "/jobs")).toEqual([]);
  });
  it("clears every filter but keeps the sort", () => {
    expect(clearFiltersHref("/jobs", filters, ["status", "min", "company", "q"])).toBe("/jobs?sort=score");
  });
  it("counts the hidden filters that are set", () => {
    expect(countActive({ company: "Acme", source: "", remote: "remote" }, ["company", "source", "remote", "prep"])).toBe(2);
  });
});

describe("status counts and the showing line", () => {
  it("counts by status, treating empty as new, and 'active' excludes closed ones", () => {
    const c = statusCounts([{ status: "" }, { status: "new" }, { status: "shortlisted" }, { status: "excluded" }, { status: "rejected" }]);
    expect(c.all).toBe(5);
    expect(c.new).toBe(2);
    expect(c.shortlisted).toBe(1);
    expect(c.active).toBe(3);
  });
  it("reads 'Showing 1–100 of 1,284' with Indian grouping", () => {
    expect(showingLabel(100, 1284)).toBe("Showing 1–100 of 1,284");
    expect(showingLabel(100, 128400)).toBe("Showing 1–100 of 1,28,400");
    expect(showingLabel(500, 12)).toBe("Showing 1–12 of 12");
    expect(showingLabel(0, 0)).toBe("Nothing to show");
  });
});

describe("timeline grouping", () => {
  const row = (ts: string, actor: string, field: string, o = "", n = ""): HistoryRow => ({ ts, actor, field, old: o, new: n });
  it("groups consecutive changes by one actor within a minute and sorts newest first", () => {
    const entries = groupHistory([
      row("2026-11-08T10:00:00Z", "dashboard:me", "status", "new", "excluded"),
      row("2026-11-08T10:00:20Z", "dashboard:me", "excluded_reason", "", "Not a fit"),
      row("2026-11-08T09:00:00Z", "pipeline", "materials_status", "none", "ready"),
    ]);
    expect(entries).toHaveLength(2);
    expect(entries[0].actor).toBe("dashboard:me");
    expect(entries[0].changes.map((c) => c.field)).toEqual(["excluded_reason", "status"]);
    expect(entries[1].actor).toBe("pipeline");
  });
  it("does not group across actors, or past the window", () => {
    expect(groupHistory([row("2026-11-08T10:00:00Z", "a", "x"), row("2026-11-08T10:00:10Z", "b", "y")])).toHaveLength(2);
    expect(groupHistory([row("2026-11-08T10:00:00Z", "a", "x"), row("2026-11-08T10:02:00Z", "a", "y")])).toHaveLength(2);
  });
  it("keeps rows with an unreadable time, last, and never groups them", () => {
    const entries = groupHistory([row("not a time", "a", "x"), row("2026-11-08T10:00:00Z", "a", "y"), row("also bad", "a", "z")]);
    expect(entries).toHaveLength(3);
    expect(entries[0].changes[0].field).toBe("y");
  });
  it("labels fields for people", () => {
    expect(fieldLabel("my_score")).toBe("Your score");
    expect(fieldLabel("some_new_column")).toBe("Some new column");
  });
});

describe("text helpers", () => {
  it("isBlank treats empty things as blank and real content as not", () => {
    for (const v of [null, undefined, false, "", "   ", [], [null, " "]]) expect(isBlank(v)).toBe(true);
    for (const v of ["x", 0, true, ["a"]]) expect(isBlank(v)).toBe(false);
  });
  it("splitUnchanged folds only a long run, keeping its ends", () => {
    const lines = (n: number) => Array.from({ length: n }, (_, i) => `line ${i + 1}`).join("\n");
    expect(splitUnchanged(lines(6)).hidden).toBe("");
    const s = splitUnchanged(lines(12));
    expect(s.head).toBe("line 1\nline 2");
    expect(s.tail).toBe("line 11\nline 12");
    expect(s.hiddenLines).toBe(8);
    expect(s.hidden.split("\n")).toHaveLength(8);
  });
});
