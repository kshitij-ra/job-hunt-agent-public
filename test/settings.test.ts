import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { ConfigSchema } from "../src/lib/config";
import { applySettings, commitMessage, fieldName, onName, seenName, SETTING_GROUPS, SettingsError, sourceList, yamlScalar } from "../src/lib/settings";

const real = readFileSync(join(__dirname, "..", "config", "config.yaml"), "utf8");
const cfgOf = (text: string) => ConfigSchema.parse(parse(text));
const p = (s: string) => s.split(".");

/** The form the page would post for the current config, untouched. */
function untouched(text: string): Record<string, string> {
  const cfg = cfgOf(text) as any;
  const form: Record<string, string> = {};
  for (const g of SETTING_GROUPS) {
    for (const f of g.fields) {
      const v = f.path.reduce((o, k) => o?.[k], cfg);
      if (f.kind === "bool") {
        form[seenName(f.path)] = "1";
        if (v === true) form[fieldName(f.path)] = "on";
      } else if (f.kind === "count") {
        form[seenName(f.path)] = "1";
        if (v > 0) form[onName(f.path)] = "on";
        form[fieldName(f.path)] = String(v > 0 ? v : f.onDefault);
      } else if (f.kind === "list") form[fieldName(f.path)] = (v as string[]).join("\n");
      else form[fieldName(f.path)] = v == null ? "" : String(v);
    }
  }
  for (const s of sourceList(cfg)) {
    form[seenName(["sources", s.name])] = "1";
    if (s.enabled) form[fieldName(["sources", s.name])] = "on";
  }
  return form;
}

describe("settings: applySettings", () => {
  it("an untouched form changes nothing", () => {
    const r = applySettings(real, untouched(real));
    expect(r.changes).toEqual([]);
    expect(r.text).toBe(real);
  });

  it("changes one value and leaves every other byte of the file alone", () => {
    // Relative to the current value, so the test survives their edits.
    const cur = cfgOf(real).scoring.apply_threshold;
    const next = cur === 70 ? 71 : 70;
    const form = { ...untouched(real), [fieldName(p("scoring.apply_threshold"))]: String(next) };
    const r = applySettings(real, form);
    expect(r.changes).toEqual([{ label: "Apply threshold", from: String(cur), to: String(next) }]);
    expect(cfgOf(r.text).scoring.apply_threshold).toBe(next);
    const a = real.split("\n");
    const b = r.text.split("\n");
    expect(b.length).toBe(a.length);
    const diff = a.map((l, i) => [l, b[i]]).filter(([x, y]) => x !== y);
    expect(diff).toEqual([[expect.stringContaining(`apply_threshold: ${cur}`), expect.stringContaining(`apply_threshold: ${next}`)]]);
  });

  it("keeps CRLF and LF line endings as they were", () => {
    const lf = real.replace(/\r\n/g, "\n");
    const crlf = lf.replace(/\n/g, "\r\n");
    const form = { ...untouched(lf), [fieldName(p("follow_up.days"))]: "9" };
    expect(applySettings(lf, form).text).not.toContain("\r");
    const out = applySettings(crlf, form).text;
    expect(out.split("\n").every((l, i, all) => i === all.length - 1 || l.endsWith("\r"))).toBe(true);
  });

  it("source switches edit the inline map without touching the alignment or comment", () => {
    const lf = real.replace(/\r\n/g, "\n");
    const line = lf.split("\n").find((l) => /^\s+jooble:/.test(l))!;
    const form = untouched(lf);
    delete form[fieldName(["sources", "jooble"])];
    const out = applySettings(lf, form).text.split("\n").find((l) => /^\s+jooble:/.test(l))!;
    expect(out).toBe(line.replace("enabled: true", "enabled: false"));
  });

  it("count fields: unticked writes 0, ticked from 0 uses the default", () => {
    const base = real.replace(/max_per_run: \d+/, "max_per_run: 5");
    const f = untouched(base);
    delete f[onName(p("materials.max_per_run"))];
    expect(cfgOf(applySettings(base, f).text).materials.max_per_run).toBe(0);

    const zero = real.replace(/max_per_run: \d+/, "max_per_run: 0");
    const g = { ...untouched(zero), [onName(p("materials.max_per_run"))]: "on", [fieldName(p("materials.max_per_run"))]: "" };
    expect(cfgOf(applySettings(zero, g).text).materials.max_per_run).toBe(5);
  });

  it("lists: removed items lose their line, new ones go at the end, comments inside the list stay", () => {
    const lf = real.replace(/\r\n/g, "\n");
    const cfg = cfgOf(lf);
    const kw = cfg.search.title_keywords;
    const wantedList = [...kw.filter((k) => k !== "programmer"), "agent developer", "  ", "agent developer"];
    const r = applySettings(lf, { ...untouched(lf), [fieldName(p("search.title_keywords"))]: wantedList.join("\n") });
    expect(cfgOf(r.text).search.title_keywords).toEqual([...kw.filter((k) => k !== "programmer"), "agent developer"]);
    expect(r.changes).toEqual([{ label: "Title keywords", from: `${kw.length} item(s)`, to: `${kw.length} item(s)` }]);
    const comments = (s: string) => s.split("\n").filter((l) => l.trim().startsWith("#"));
    expect(comments(r.text)).toEqual(comments(lf));
    expect(r.text.split("\n").length).toBe(lf.split("\n").length);
  });

  it("lists: several items removed at once", () => {
    const lf = real.replace(/\r\n/g, "\n");
    const r = applySettings(lf, { ...untouched(lf), [fieldName(p("search.title_exclude"))]: "intern\nsenior\nhead of" });
    expect(cfgOf(r.text).search.title_exclude).toEqual(["intern", "senior", "head of"]);
  });

  it("quotes strings only when YAML would misread them", () => {
    expect(yamlScalar("ai engineer")).toBe("ai engineer");
    expect(yamlScalar("ai/ml")).toBe("ai/ml");
    expect(yamlScalar("yes")).toBe('"yes"');
    expect(yamlScalar("c#")).toBe('"c#"');
    expect(yamlScalar("a: b")).toBe('"a: b"');
    expect(yamlScalar("123")).toBe('"123"');
    expect(yamlScalar(70)).toBe("70");
    expect(yamlScalar(null)).toBe("null");
  });

  it("switches a job source off and on", () => {
    const cfg = cfgOf(real);
    const on = sourceList(cfg).find((s) => s.enabled)!;
    const form = untouched(real);
    delete form[fieldName(["sources", on.name])];
    const r = applySettings(real, form);
    expect((cfgOf(r.text).sources as any)[on.name].enabled).toBe(false);
    expect(r.changes).toEqual([{ label: `Source ${on.name}`, from: "on", to: "off" }]);
  });

  it("refuses invalid values with a readable message and writes nothing", () => {
    const bad = (k: string, v: string) => () => applySettings(real, { ...untouched(real), [fieldName(p(k))]: v });
    expect(bad("scoring.apply_threshold", "120")).toThrow(SettingsError);
    expect(bad("scoring.apply_threshold", "abc")).toThrow(/enter a number/);
    expect(bad("scoring.max_llm_jobs_per_run", "2.5")).toThrow(/whole number/);
    expect(bad("materials.template", "fancy")).toThrow(/pick one of/);
    expect(bad("scoring.shortlist_threshold", "90")).toThrow(/shortlist threshold can't be above/);
  });

  it("an empty CTC preference saves as no preference", () => {
    const r = applySettings(real, { ...untouched(real), [fieldName(p("preferences.min_ctc_lpa"))]: "" });
    expect(cfgOf(r.text).preferences.min_ctc_lpa).toBeNull();
  });

  it("fields missing from the form are left alone", () => {
    expect(applySettings(real, {}).changes).toEqual([]);
  });

  it("commit message lists each change", () => {
    const m = commitMessage([{ label: "Apply threshold", from: "75", to: "70" }], "me@example.com");
    expect(m.split("\n")[0]).toBe("Settings: Apply threshold 75 → 70");
    expect(m).toContain("- Apply threshold: 75 → 70");
  });

  it("every field points at a real config value", () => {
    const cfg = cfgOf(real) as any;
    for (const g of SETTING_GROUPS) for (const f of g.fields) expect(f.path.reduce((o, k) => (o == null ? o : o[k]), cfg), f.path.join(".")).not.toBeUndefined();
  });
});
