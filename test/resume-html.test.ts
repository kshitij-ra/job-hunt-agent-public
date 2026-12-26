import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseExperienceBank } from "../src/lib/experience";
import { ACCENT_NAMES, escapeHtml, hybridSections, renderHybridHtml, SECTION_TITLES, text, type HybridAssets } from "../src/lib/materials/html";
import { loadHybridAssets } from "../src/lib/materials/html-assets";
import { buildResumeDoc, groupCertifications, periodYears, splitHeadline, type ResumeDoc, type Tailored } from "../src/lib/materials/model";
import { atsCheck } from "../src/lib/materials/ats";
import { findBrowser, withBrowser } from "../src/lib/materials/browser";
import { pdfText, renderPdf } from "../src/lib/materials/render";
import { projectNames, renderFitted } from "../src/lib/materials/resume";
import { loadProfile } from "../src/lib/profile";

const profile = loadProfile(join(__dirname, "fixtures", "profile"), new Date("2026-10-27"));
const bank = parseExperienceBank(profile.experienceBank);
const assets: HybridAssets = { fontCss: "/*fonts*/", label: (a, n) => `data:image/png;base64,${a}-${n}` };

function tailored(over: Partial<Tailored> = {}): Tailored {
  return {
    jd_keywords: ["Python"],
    headline: "Backend Engineer | Python, FastAPI, PostgreSQL",
    summary: "Backend engineer with 1 year of experience building Python services on PostgreSQL and AWS.",
    experience: [
      { employer_id: "finlytics", bullets: [{ text: "Designed and built a FastAPI + Celery reconciliation service with a truth-check step.", source_ids: ["finlytics.recon-service"] }] },
      { employer_id: "cloudnest", bullets: [{ text: "Built a React + TypeScript monitoring dashboard.", source_ids: ["cloudnest.dashboard"] }] },
    ],
    projects: [{ entry_id: "projects.url-shortener", bullets: [{ text: "Wrote a Go URL shortener.", source_ids: ["projects.url-shortener"] }] }],
    skills: [{ category: "Languages", items: ["Python", "Go"] }],
    stretch_notes: [],
    ...over,
  };
}
const doc = (over: Partial<Tailored> = {}) => buildResumeDoc(profile.facts, tailored(over), projectNames(bank));
const html = (d: ResumeDoc) => renderHybridHtml(d, { accent: "navy", assets });
/** Visible text order: tags stripped, entities decoded enough for checks. */
const visible = (h: string) => h.replace(/<style>[\s\S]*?<\/style>/, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("resume doc fields for the hybrid template", () => {
  it("splits the headline into role and tagline", () => {
    expect(splitHeadline("Backend Engineer | Python, FastAPI")).toEqual({ role: "Backend Engineer", tagline: "Python, FastAPI" });
    expect(splitHeadline("Data Engineer — Spark, Airflow")).toEqual({ role: "Data Engineer", tagline: "Spark, Airflow" });
    expect(splitHeadline("Software Engineer, Platform")).toEqual({ role: "Software Engineer, Platform", tagline: "" });
  });
  it("lists contact items, groups certifications by issuer and keeps facts verbatim", () => {
    const d = doc();
    expect(d.role).toBe("Backend Engineer");
    expect(d.contact).toContain(profile.facts.contact.email);
    expect(d.contact_line).toBe(d.contact!.join("  |  "));
    expect(d.education[0].degree).toBe(profile.facts.education[0].degree);
    const groups = groupCertifications([
      { name: "A", issuer: "Amazon Web Services", date: "2024-02", credential_id: "" },
      { name: "B", issuer: "CNCF", date: "2026-08", credential_id: "" },
      { name: "C", issuer: "Amazon Web Services", date: "2023-01", credential_id: "" },
    ]);
    expect(groups).toEqual([{ issuer: "Amazon Web Services", items: "A (2024); C (2023)" }, { issuer: "CNCF", items: "B (2026)" }]);
    const badges = groupCertifications([
      { name: "Skill badge: Build a Data Warehouse", issuer: "Google Cloud", date: "2026-10", credential_id: "" },
      { name: "Associate Engineer", issuer: "Google Cloud", date: "2026-09", credential_id: "" },
      { name: "Skill badge: Set Up a Network", issuer: "Google Cloud", date: "2026-09", credential_id: "" },
    ]);
    expect(badges).toEqual([{ issuer: "Google Cloud", items: "Associate Engineer (2026); skill badges: Build a Data Warehouse, Set Up a Network (2026)" }]);
  });
  it("takes project years and tech from the experience bank", () => {
    expect(periodYears("2025-11 to 2026-04")).toBe("2025 – 2026");
    expect(periodYears("2026-02 to 2026-03")).toBe("2026");
    expect(periodYears("")).toBe("");
    const p = doc().projects[0];
    const entry = bank.find((e) => e.id === "projects.url-shortener")!;
    expect(p.tech).toBe(entry.skills.slice(0, 4).join(", ") || undefined);
  });
});

describe("hybrid HTML template", () => {
  it("escapes text so content can't inject markup", () => {
    expect(escapeHtml(`<b>&"'`)).toBe("&lt;b&gt;&amp;&quot;&#39;");
    const h = html(doc({ summary: 'Uses <script>alert(1)</script> & "quotes".' }));
    expect(h).not.toContain("<script>");
    expect(h).toContain("&lt;script&gt;");
  });
  it("keeps hyphenated words on one line", () => {
    expect(text("a truth-check step")).toBe('a <span class="nw">truth-check</span> step');
    expect(html(doc())).toContain('<span class="nw">truth-check</span>');
  });
  it("has every section, in order, with plain-word headings", () => {
    const h = html(doc());
    const headings = [...h.matchAll(/<h2[^>]*>([^<]*)<\/h2>/g)].map((m) => m[1]);
    const expected = SECTION_TITLES.filter((t) => t !== "Certifications" || profile.facts.certifications.length);
    expect(headings).toEqual(expected);
    for (const t of headings) expect(t).toMatch(/^[A-Za-z]+$/);
  });
  it("puts the name first and the whole contact list in the header", () => {
    const d = doc();
    const v = visible(html(d));
    const [first, ...rest] = d.name.split(" ");
    expect(v.trimStart().startsWith(`${d.name} - Resume`)).toBe(true); // <title>
    expect(v).toContain(`${first} ${rest.join(" ")}`);
    for (const c of d.contact!) expect(v).toContain(escapeHtml(c));
  });
  it("uses no symbol bullets or decorative text", () => {
    const v = visible(html(doc()));
    expect(v).not.toMatch(/[→■›•▸◆]/);
    expect(html(doc())).not.toMatch(/<svg/);
  });
  it("numbers sections with PNG labels in the chosen accent", () => {
    const h = renderHybridHtml(doc(), { accent: "teal", assets });
    expect(h).toContain("data:image/png;base64,teal-1");
    expect(h).toContain("--accent:#0f766e");
  });
  it("leaves out empty sections and renumbers the rest", () => {
    const d = { ...doc({ projects: [] }), cert_groups: [], certifications: [] };
    const titles = hybridSections(d).map((s) => s.title);
    expect(titles).toEqual(["Summary", "Experience", "Skills", "Education"]);
    expect(html(d)).toContain("navy-4)");
    expect(html(d)).not.toContain("navy-5)");
  });
  it("renders records saved before the hybrid fields existed", () => {
    const { role, tagline, contact, cert_groups, ...old } = doc();
    void role, void tagline, void cert_groups;
    const v = visible(html(old as ResumeDoc));
    expect(v).toContain("Backend Engineer");
    expect(v).toContain(contact![0]);
  });
  it("marks [EXAMPLE] placeholders", () => {
    const h = html(doc({ summary: "[EXAMPLE] Built N things." }));
    expect(h).toContain('<span class="ex">[EXAMPLE]</span> Built N things.');
  });
});

describe("finding a browser", () => {
  const winEnv = { PROGRAMFILES: "C:\\PF", "PROGRAMFILES(X86)": "C:\\PF86" };
  it("prefers RESUME_BROWSER_PATH, then Edge, then Chrome", () => {
    const all = () => true;
    expect(findBrowser({ platform: "win32", env: { ...winEnv, RESUME_BROWSER_PATH: "D:\\b.exe" }, exists: all })).toEqual({ kind: "local", path: "D:\\b.exe", source: "RESUME_BROWSER_PATH" });
    expect(findBrowser({ platform: "win32", env: winEnv, exists: all })).toMatchObject({ kind: "local", source: "Edge" });
    expect(findBrowser({ platform: "linux", env: {}, exists: (p) => p === "/usr/bin/google-chrome" })).toEqual({ kind: "local", path: "/usr/bin/google-chrome", source: "Chrome" });
  });
  it("uses serverless Chromium only on serverless hosts, and nothing otherwise", () => {
    const none = () => false;
    expect(findBrowser({ platform: "linux", env: { VERCEL: "1" }, exists: none })).toEqual({ kind: "serverless" });
    expect(findBrowser({ platform: "linux", env: {}, exists: none })).toBeNull();
    // A wrong explicit path is an error, not a silent fallback.
    expect(findBrowser({ platform: "win32", env: { ...winEnv, RESUME_BROWSER_PATH: "D:\\missing.exe" }, exists: (p) => !p.includes("missing") })).toBeNull();
  });
});

// Real browser renders: run where Edge/Chrome is installed (your PC,
// GitHub's Ubuntu runners); skipped elsewhere with the reason in the name.
const browser = findBrowser();
describe.skipIf(!browser || browser.kind !== "local")(`hybrid PDF (browser: ${browser && browser.kind === "local" ? browser.source : "none found, skipped"})`, () => {
  it("prints a one-page A4 PDF with real text", async () => {
    const d = doc();
    const { pdf, pages } = await renderPdf(d, "hybrid", { accent: "navy" });
    expect(pages).toBe(1);
    const { text: layer } = await pdfText(pdf);
    expect(layer).toContain(profile.facts.contact.email);
    expect(layer).toContain("truth-check");
  }, 60_000);
  it("fits an over-long resume to one page within the render cap", async () => {
    const many = Array.from({ length: 9 }, (_, i) => ({ text: `Designed and built a FastAPI + Celery reconciliation service, version ${i + 1}, with tests and on-call runbooks for the team.`, source_ids: ["finlytics.recon-service"] }));
    const t = tailored({ experience: [{ employer_id: "finlytics", bullets: many }, { employer_id: "cloudnest", bullets: many.slice(0, 6) }] });
    const fitted = await renderFitted(profile, bank, t, 1, "hybrid", { accent: "navy" });
    expect(fitted.pages).toBe(1);
    const bullets = (x: Tailored) => x.experience.reduce((n, e) => n + e.bullets.length, 0);
    expect(bullets(fitted.tailored)).toBeLessThan(bullets(t)); // it really had to trim
  }, 120_000);

  it("reads cleanly for an ATS: name first, six plain headings, order, contact intact", async () => {
    const d: ResumeDoc = { ...doc(), cert_groups: [{ issuer: "Amazon Web Services", items: "Solutions Architect – Associate (2024)" }] };
    const { pdf, pages } = await renderPdf(d, "hybrid", { accent: "navy" });
    const { text: layer } = await pdfText(pdf);
    const lines = layer.split("\n").map((l) => l.trim()).filter(Boolean);
    expect(lines.slice(0, 2).join(" ")).toContain(d.name);
    const c = profile.facts.contact;
    expect(layer).toContain(c.email);
    expect(layer).toContain(c.linkedin.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, ""));
    expect(layer.replace(/\D/g, "")).toContain(c.phone.replace(/\D/g, ""));
    // Each heading is its own line and exactly the word: no "01", no content merged in.
    for (const h of SECTION_TITLES) expect(lines).toContain(h.toUpperCase());
    const order = [d.experience[0].title, d.projects[0].name, d.skills[0].category, "Amazon Web Services", d.education[0].institution!].map((s) => layer.indexOf(s));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(layer).not.toMatch(/[■›→▌✦•◆]/);
    expect(layer).not.toMatch(/\b\w( \w){4,}\b/); // no letter-spaced words
    const ats = atsCheck(layer, pages, d, ["Python", "FastAPI"], 1, c);
    expect(ats.checks.filter((x) => !x.ok)).toEqual([]);
  }, 60_000);

  it("stays readable in black and white for every accent (WCAG contrast)", async () => {
    const lum = ([r, g, b]: number[]) => {
      const f = (c: number) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const ratio = (a: number[], b: number[]) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
    const fails: string[] = [];
    await withBrowser(async (b) => {
      const page = await b.newPage();
      for (const accent of ACCENT_NAMES) {
        await page.setContent(renderHybridHtml(doc(), { accent, assets: loadHybridAssets() }), { waitUntil: "load" });
        const samples = await page.evaluate(`(() => {
          const parse = (s) => (s.match(/[\\d.]+/g) || []).map(Number);
          const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c.length === 3 || (c.length === 4 && c[3] > 0.5)) return c.slice(0, 3); } return [255, 255, 255]; };
          const out = [];
          for (const el of document.querySelectorAll("body *")) {
            const own = [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim()).map((n) => n.textContent.trim()).join(" ");
            if (!own) continue;
            const cs = getComputedStyle(el);
            out.push({ c: parse(cs.color).slice(0, 3), bg: bgOf(el), pt: parseFloat(cs.fontSize) * 0.75, bold: Number(cs.fontWeight) >= 600, text: own.slice(0, 30) });
          }
          return out;
        })()`) as { c: number[]; bg: number[]; pt: number; bold: boolean; text: string }[];
        expect(samples.length).toBeGreaterThan(30);
        for (const s of samples) {
          const need = s.pt >= 14 || (s.pt >= 11 && s.bold) ? 3 : 4.5;
          const r = ratio(s.c, s.bg);
          if (r < need && s.text !== "[EXAMPLE]") fails.push(`${accent}: "${s.text}" ${r.toFixed(2)}:1`);
        }
      }
      await page.close();
    });
    expect(fails).toEqual([]);
  }, 120_000);
});

describe("bundled assets", () => {
  it("loads every font and a label for every accent and section", () => {
    const a = loadHybridAssets();
    expect(a.fontCss.match(/@font-face/g)).toHaveLength(5);
    for (const accent of ACCENT_NAMES) for (let n = 1; n <= SECTION_TITLES.length; n++) expect(a.label(accent, n)).toMatch(/^data:image\/png;base64,iVBOR/);
  });
});
