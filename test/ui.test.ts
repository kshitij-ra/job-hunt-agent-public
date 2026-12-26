import * as lucide from "lucide-react";
import { describe, expect, it } from "vitest";
import { ConfigSchema, loadConfig } from "../src/lib/config";
import {
  ELIGIBILITY, FOUND_BY, GAP_TYPES, GOVT_DOC_STATUS, GOVT_LEVELS, GOVT_ROLE_CATEGORIES, GOVT_SOURCES, GOVT_STATUSES, LIVENESS, MATERIALS_STATUS, REMOTE, SOURCES, STATUSES,
} from "../src/lib/schema";
import { actorLabel, categoryLabel, confidenceLabel, dimensionLabel, docStatusLabel, foundByLabel, levelLabel, remoteLabel, sourceLabel } from "../src/lib/ui/labels";
import { daysLeftLabel, formatCount, formatDate, formatPercent, listFormat, plural, relativeTime, todayIso } from "../src/lib/ui/format";
import { humanize, statusMeta, TONES, type StatusKind } from "../src/lib/ui/status";

const KOLKATA = "Asia/Kolkata";

describe("status map covers every enum value", () => {
  const cases: [StatusKind, readonly string[]][] = [
    ["job", STATUSES],
    ["govt", GOVT_STATUSES],
    ["eligibility", [...ELIGIBILITY, ""]],
    ["gap", GAP_TYPES],
    ["materials", MATERIALS_STATUS],
    ["liveness", LIVENESS],
  ];
  for (const [kind, values] of cases) {
    it(`${kind}: every value has a label, tone, icon and description`, () => {
      for (const v of values) {
        const m = statusMeta(kind, v);
        expect(m.label, `${kind}:${v}`).toBeTruthy();
        expect(m.label, `${kind}:${v}`).not.toMatch(/_/);
        expect(TONES).toContain(m.tone);
        // The fallback for an unmapped value has an empty description, so this also proves a real entry exists.
        expect(m.description, `${kind}:${v}`).toBeTruthy();
      }
    });
  }

  it("every icon name exists in lucide-react", () => {
    const names = new Set<string>();
    for (const [kind, values] of cases) for (const v of values) names.add(statusMeta(kind, v).icon);
    for (const n of names) expect(n in lucide, n).toBe(true);
  });

  it("gives each state its tone", () => {
    expect(statusMeta("job", "needs_me").tone).toBe("attention");
    expect(statusMeta("job", "applied").tone).toBe("progress");
    expect(statusMeta("job", "rejected").tone).toBe("danger");
    expect(statusMeta("job", "excluded").tone).toBe("neutral");
    expect(statusMeta("govt", "exam_scheduled").tone).toBe("success");
    expect(statusMeta("eligibility", "maybe").tone).toBe("warning");
    expect(statusMeta("gap", "hard").tone).toBe("danger");
    expect(statusMeta("materials", "ready").tone).toBe("attention");
    expect(statusMeta("liveness", "closed").label).toBe("Posting closed");
  });

  it("an empty status means new, and unknown values never show an underscore", () => {
    expect(statusMeta("job", "").label).toBe("New");
    expect(statusMeta("govt", undefined).label).toBe("New");
    expect(statusMeta("eligibility", "").label).toBe("Not read yet");
    expect(statusMeta("job", "on_hold").label).toBe("On hold");
    expect(statusMeta("job", "constructor").label).toBe("Constructor");
    expect(statusMeta("liveness", "live").quiet).toBe(true);
    expect(statusMeta("liveness", "closed").quiet).toBeUndefined();
  });
});

describe("labels cover every enum value", () => {
  it("source (jobs and government)", () => {
    for (const v of [...SOURCES, ...GOVT_SOURCES]) {
      expect(sourceLabel(v), v).toBeTruthy();
      expect(sourceLabel(v), v).not.toMatch(/_/);
    }
    expect(sourceLabel("manual")).toBe("Added by you");
    expect(sourceLabel("jobspy_linkedin")).toBe("LinkedIn");
  });
  it("found_by, remote, level, category, doc status", () => {
    for (const v of FOUND_BY) expect(foundByLabel(v), v).toBeTruthy();
    for (const v of REMOTE.filter((x) => x !== "unknown")) expect(remoteLabel(v), v).toBeTruthy();
    for (const v of GOVT_LEVELS) expect(levelLabel(v), v).toBeTruthy();
    for (const v of GOVT_ROLE_CATEGORIES) expect(categoryLabel(v), v).toBeTruthy();
    for (const v of GOVT_DOC_STATUS) expect(docStatusLabel(v), v).toBeTruthy();
    expect(remoteLabel("unknown")).toBe("");
    expect(foundByLabel("pipeline")).toBe("Daily run");
    expect(levelLabel("psu")).toBe("PSU");
  });
  it("scoring dimensions match config.yaml's weights", () => {
    for (const k of Object.keys(loadConfig().scoring.weights)) expect(dimensionLabel(k), k).not.toMatch(/_/);
    expect(dimensionLabel("location_comp")).toBe("Location and pay");
    expect(confidenceLabel("low")).toBe("Low confidence");
  });
  it("history actors", () => {
    expect(actorLabel("dashboard:you@example.com")).toBe("You");
    expect(actorLabel("dashboard")).toBe("You");
    expect(actorLabel("pipeline")).toBe("Daily run");
    expect(actorLabel("claude-chrome")).toBe("Apply agent");
    expect(actorLabel("")).toBe("Unknown");
  });
});

describe("format: counts and plurals", () => {
  it("groups in the Indian style", () => {
    expect(formatCount(128400)).toBe("1,28,400");
    expect(formatCount(1284)).toBe("1,284");
    expect(formatCount(0)).toBe("0");
  });
  it("plural: 0, 1, 2", () => {
    expect(plural(0, "job")).toBe("0 jobs");
    expect(plural(1, "job")).toBe("1 job");
    expect(plural(2, "job")).toBe("2 jobs");
    expect(plural(1, "company", "companies")).toBe("1 company");
    expect(plural(2, "company", "companies")).toBe("2 companies");
    expect(plural(1284, "job")).toBe("1,284 jobs");
    expect(plural(1, "follow-up")).toBe("1 follow-up");
  });
  it("percent is whole, and a dash when the denominator is 0", () => {
    expect(formatPercent(1, 4)).toBe("25%");
    expect(formatPercent(2, 3)).toBe("67%");
    expect(formatPercent(3, 0)).toBe("—");
  });
  it("listFormat: no Oxford comma, and 'N more' past the limit", () => {
    expect(listFormat([])).toBe("");
    expect(listFormat(["Acme"])).toBe("Acme");
    expect(listFormat(["Acme", "Foo"])).toBe("Acme and Foo");
    expect(listFormat(["Acme", "Foo", "Bar"])).toBe("Acme, Foo and Bar");
    expect(listFormat(["Acme", "Foo", "Bar", "Baz"])).toBe("Acme, Foo and 2 more");
    expect(listFormat(["A", "B", "C", "D", "E", "F"], 3)).toBe("A, B and 4 more");
    expect(listFormat(["A", "B", "C", "D"], 4)).toBe("A, B, C and D");
  });
  it("daysLeftLabel", () => {
    expect(daysLeftLabel(0)).toBe("Closes today");
    expect(daysLeftLabel(1)).toBe("Closes tomorrow");
    expect(daysLeftLabel(5)).toBe("Closes in 5 days");
    expect(daysLeftLabel(-1)).toBe("Closed yesterday");
    expect(daysLeftLabel(-3)).toBe("Closed 3 days ago");
    expect(daysLeftLabel(null)).toBe("No deadline");
  });
});

describe("format: dates in the display time zone", () => {
  it("converts across midnight UTC (Asia/Kolkata is UTC+5:30)", () => {
    // 20:30 UTC on the 28th is 02:00 on the 29th in Kolkata.
    expect(formatDate("2026-10-28T20:30:00Z", KOLKATA, "short")).toBe("29 Oct");
    expect(formatDate("2026-10-28T20:30:00Z", "UTC", "short")).toBe("28 Oct");
    expect(formatDate("2026-10-28T20:30:00Z", KOLKATA, "datetime")).toBe("29 Oct, 02:00");
    expect(formatDate("2026-10-28T20:30:00Z", KOLKATA, "long")).toBe("Thu, 29 Oct");
    expect(todayIso(new Date("2026-10-28T19:00:00Z"), KOLKATA)).toBe("2026-10-29");
    expect(todayIso(new Date("2026-10-28T19:00:00Z"), "UTC")).toBe("2026-10-28");
  });
  it("a plain date never shifts with the zone", () => {
    expect(formatDate("2026-10-28", KOLKATA, "long")).toBe("Wed, 28 Oct");
    expect(formatDate("2026-10-28", "America/Los_Angeles", "short")).toBe("28 Oct");
    expect(formatDate("2026-10-28", KOLKATA, "datetime")).toBe("28 Oct");
    expect(formatDate("2026-10-28", KOLKATA, "short", true)).toBe("28 Oct 2026");
  });
  it("shows a dash for nothing or nonsense", () => {
    expect(formatDate("", KOLKATA)).toBe("—");
    expect(formatDate("not a date", KOLKATA)).toBe("—");
    expect(relativeTime("", new Date(), KOLKATA)).toBe("—");
  });
  it("spells September with three letters", () => {
    expect(formatDate("2026-09-05", KOLKATA)).toBe("5 Sep");
  });
});

describe("format: relative time at each threshold", () => {
  const now = new Date("2026-10-28T12:00:00Z"); // 17:30 in Kolkata
  const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();
  const MIN = 60_000;
  const H = 3_600_000;
  it("just now, minutes, hours", () => {
    expect(relativeTime(ago(0), now, KOLKATA)).toBe("just now");
    expect(relativeTime(ago(59_000), now, KOLKATA)).toBe("just now");
    expect(relativeTime(ago(MIN), now, KOLKATA)).toBe("1 min ago");
    expect(relativeTime(ago(12 * MIN), now, KOLKATA)).toBe("12 min ago");
    expect(relativeTime(ago(59 * MIN), now, KOLKATA)).toBe("59 min ago");
    expect(relativeTime(ago(H), now, KOLKATA)).toBe("1 h ago");
    expect(relativeTime(ago(3 * H), now, KOLKATA)).toBe("3 h ago");
    expect(relativeTime(ago(23 * H), now, KOLKATA)).toBe("23 h ago");
  });
  it("yesterday, days, then a date", () => {
    expect(relativeTime(ago(28 * H), now, KOLKATA)).toBe("yesterday");
    expect(relativeTime("2026-10-25T12:00:00Z", now, KOLKATA)).toBe("3 days ago");
    expect(relativeTime("2026-10-22T12:00:00Z", now, KOLKATA)).toBe("6 days ago");
    expect(relativeTime("2026-10-21T12:00:00Z", now, KOLKATA)).toBe("21 Oct");
    expect(relativeTime("2026-10-12T12:00:00Z", now, KOLKATA)).toBe("12 Oct");
  });
  it("adds the year when it isn't this year", () => {
    expect(relativeTime("2025-10-12T12:00:00Z", now, KOLKATA)).toBe("12 Oct 2025");
  });
  it("counts calendar days in the zone, not in UTC", () => {
    // 00:30 on the 29th in Kolkata.
    const lateNow = new Date("2026-10-28T19:00:00Z");
    // 22:30 on the 27th in Kolkata (26 h ago): two calendar days back in Kolkata, one in UTC.
    expect(relativeTime("2026-10-27T17:00:00Z", lateNow, KOLKATA)).toBe("2 days ago");
    expect(relativeTime("2026-10-27T17:00:00Z", lateNow, "UTC")).toBe("yesterday");
  });
  it("plain dates count whole days", () => {
    expect(relativeTime("2026-10-28", now, KOLKATA)).toBe("today");
    expect(relativeTime("2026-10-27", now, KOLKATA)).toBe("yesterday");
    expect(relativeTime("2026-10-24", now, KOLKATA)).toBe("4 days ago");
    expect(relativeTime("2026-10-01", now, KOLKATA)).toBe("1 Oct");
  });
  it("a time slightly in the future is 'just now'; further ahead is a date", () => {
    expect(relativeTime(new Date(now.getTime() + 20_000).toISOString(), now, KOLKATA)).toBe("just now");
    expect(relativeTime("2026-11-02T12:00:00Z", now, KOLKATA)).toBe("2 Nov");
  });
});

describe("config: dashboard.timezone", () => {
  it("defaults to Asia/Kolkata and is set in config.yaml", () => {
    expect(loadConfig().dashboard.timezone).toBe("Asia/Kolkata");
  });
  it("rejects a name that isn't a time zone", () => {
    const raw = structuredClone(loadConfig()) as any;
    raw.dashboard.timezone = "Mars/Olympus";
    expect(ConfigSchema.safeParse(raw).success).toBe(false);
    raw.dashboard.timezone = "Europe/London";
    expect(ConfigSchema.safeParse(raw).success).toBe(true);
  });
  it("a config without the dashboard section still validates", () => {
    const raw = structuredClone(loadConfig()) as any;
    delete raw.dashboard;
    const r = ConfigSchema.safeParse(raw);
    expect(r.success && r.data.dashboard.timezone).toBe("Asia/Kolkata");
  });
});
