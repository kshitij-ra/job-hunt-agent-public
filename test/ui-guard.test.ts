/**
 * Guards for the design system: colours come from tokens, text sizes from the
 * type roles, and words from the label maps. Each rule names the file and line, so a failure says what to fix.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "..");

function files(dir: string): string[] {
  return readdirSync(join(root, dir), { withFileTypes: true }).flatMap((e) => {
    const p = `${dir}/${e.name}`;
    return e.isDirectory() ? files(p) : /\.(tsx?|css)$/.test(e.name) ? [p] : [];
  });
}

const UI = [...files("src/app"), ...files("src/components")];

/** Lines matching `pattern`, without comment lines (a comment may name the thing it forbids). */
function hits(pattern: RegExp, skip: (file: string) => boolean = () => false): string[] {
  return UI.filter((f) => !skip(f)).flatMap((f) =>
    readFileSync(join(root, f), "utf8")
      .split(/\r?\n/)
      .flatMap((line, i) => (/^\s*(\/\/|\/?\*)/.test(line) || !pattern.test(line) ? [] : [`${relative(root, join(root, f)).replace(/\\/g, "/")}:${i + 1}: ${line.trim().slice(0, 120)}`])),
  );
}

const PALETTE = "zinc|gray|slate|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose";
const COLOUR_UTILITY = "bg|text|border|ring|from|to|via|fill|stroke|outline|divide|accent|decoration|shadow";
const tokens = (f: string) => f === "src/app/tokens.css";

describe("design-system guard", () => {
  it("finds the UI files", () => expect(UI.length).toBeGreaterThan(50));

  it("no raw palette classes (use tokens)", () => {
    expect(hits(new RegExp(`\\b(${COLOUR_UTILITY})-(${PALETTE})-\\d`), tokens)).toEqual([]);
  });
  it("no dark: colour overrides (tokens switch by themselves)", () => {
    expect(hits(new RegExp(`dark:(hover:|focus:|group-hover:)?(${COLOUR_UTILITY})-`), tokens)).toEqual([]);
  });
  it("no pixel text sizes (use the type roles)", () => {
    expect(hits(/text-\[\d+px\]/)).toEqual([]);
  });
  it("no legacy utilities or the legacy component file", () => {
    expect(hits(/className="(?:[^"]*\s)?(btn|btn-primary|card|input|label|link|table)(?:\s[^"]*)?"/)).toEqual([]);
    expect(hits(/from "@\/components\/ui"/)).toEqual([]);
  });
  it("motion names its properties and never eases in", () => {
    expect(hits(/transition-all|transition:\s*all|ease-in(?![-\w])/)).toEqual([]);
  });
});

describe("copy guard", () => {
  it("plurals use plural(), never (s)", () => {
    expect(hits(/\w\(s\)(?!\s*=>)(?=[^)\]]*["'`<])/)).toEqual([]);
  });
  it("raw enum values never reach the screen", () => {
    const enums = "status|materials_status|eligibility|liveness|gap_type|remote|found_by|doc_status|confidence";
    expect(hits(new RegExp(`>\\s*\\{\\w+\\.(${enums})\\}\\s*<|·\\s*\\{\\w+\\.(${enums})\\}`))).toEqual([]);
  });
});
