import { describe, expect, it } from "vitest";
import { GOVT_STATUSES, STATUSES } from "../src/lib/schema";
import { friendlyError, saveFailed } from "../src/lib/ui/errors";
import { bulkStatusMessage, excludedGroupsMessage, scoreMessage, statusMessage } from "../src/lib/ui/messages";
import { STATUS_GROUPS } from "../src/lib/ui/status-groups";

describe("status menu groups", () => {
  it("hold every status exactly once", () => {
    expect(STATUS_GROUPS.job.flatMap((g) => g.statuses).sort()).toEqual([...STATUSES].sort());
    expect(STATUS_GROUPS.govt.flatMap((g) => g.statuses).sort()).toEqual([...GOVT_STATUSES].sort());
  });
});

describe("action messages", () => {
  it("name statuses by label and include the follow-up date", () => {
    expect(statusMessage("job", "ready_to_apply")).toBe("Moved to Ready to apply");
    expect(statusMessage("job", "applied", "2026-11-04")).toBe("Marked as applied. Follow-up reminder set for 4 Nov");
    expect(statusMessage("govt", "applied")).toBe("Marked as applied");
    expect(statusMessage("job", "offer")).toBe("Offer received!");
    expect(bulkStatusMessage("job", 3, "excluded")).toBe("3 jobs moved to Excluded");
    expect(bulkStatusMessage("govt", 1, "applied")).toBe("Marked 1 notice as applied");
  });
  it("list the excluded companies and count the hidden rows", () => {
    expect(excludedGroupsMessage("job", ["Acme", "Foo"], 14)).toBe("Excluded Acme and Foo: 14 jobs hidden, and future searches skip them");
    expect(excludedGroupsMessage("govt", ["CDAC"], 1)).toBe("Excluded CDAC: 1 notice hidden, and future runs skip it");
    expect(excludedGroupsMessage("govt", [], 0)).toMatch(/^Nothing to exclude/);
    expect(scoreMessage("82")).toBe("Your score saved: 82");
  });
});

describe("friendly errors", () => {
  it("classify Sheet, sign-in and other failures", () => {
    expect(friendlyError(new Error("Quota exceeded for quota metric 'Read requests'")).kind).toBe("sheet");
    expect(friendlyError(new Error("request failed with 503")).kind).toBe("sheet");
    expect(friendlyError(new Error("Not signed in")).reason).toBe("Your sign-in expired.");
    expect(friendlyError(new Error("x is not a function")).kind).toBe("unknown");
    expect(saveFailed(new Error("fetch failed"))).toBe("Couldn't save. The Google Sheet didn't respond. Try again");
    expect(saveFailed(new Error("No PDF printer\nstack"))).toBe("Couldn't finish that: No PDF printer. Try again");
  });
});
