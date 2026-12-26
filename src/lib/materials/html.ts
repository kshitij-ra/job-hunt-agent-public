/**
 * The "hybrid" resume template: ResumeDoc -> one self-contained HTML page,
 * printed to PDF by a browser (browser.ts).
 *
 * ATS rules the markup keeps:
 * - each heading is the plain word on its own line, above its content;
 * - one column, standard disc bullets, no symbols in the text;
 * - decorations (section numbers) are PNG images, never text, so they stay
 *   out of the PDF's text layer;
 * - a hyphenated word never breaks across lines, so "truth-check" never
 *   reads back as "truthcheck".
 *
 * Pure: assets (fonts, labels) are passed in, so tests need no browser or files.
 */
import type { ResumeDoc } from "./model";
import { splitHeadline } from "./model";

/** The tested accent colours. */
export const ACCENTS = {
  navy: "#1e3a8a",
  blue: "#1d4ed8",
  teal: "#0f766e",
  emerald: "#047857",
  crimson: "#9f1239",
  rust: "#9a3412",
  charcoal: "#27272a",
  violet: "#5b21b6",
} as const;
export type Accent = keyof typeof ACCENTS;
export const ACCENT_NAMES = Object.keys(ACCENTS) as [Accent, ...Accent[]];

export interface HybridAssets {
  /** `@font-face` rules for Instrument Serif, Source Serif 4 and JetBrains Mono. */
  fontCss: string;
  /** Section-number image URL (data URI) for section n (1-based) in an accent. */
  label: (accent: Accent, n: number) => string;
}

export const SECTION_TITLES = ["Summary", "Experience", "Projects", "Skills", "Certifications", "Education"] as const;

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** Escapes text and keeps hyphenated words on one line. */
export function text(s: string): string {
  return escapeHtml(s).replace(/\S*\w-\w\S*/g, (w) => `<span class="nw">${w}</span>`);
}

/** Sample-data bullets start with "[EXAMPLE]"; it is shown in amber so it can't be missed. */
function bulletText(s: string): string {
  const m = s.match(/^\[EXAMPLE\]\s*/);
  return m ? `<span class="ex">[EXAMPLE]</span> ${text(s.slice(m[0].length))}` : text(s);
}

const CSS = `@page{size:A4;margin:0}*{box-sizing:border-box}html,body{margin:0;background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact}
p{margin:0}ul{margin:4px 0 0;padding-left:15px;list-style:disc}li{margin:2.5px 0}.item{break-inside:avoid}.item+.item{margin-top:8px}
.row{display:flex;justify-content:space-between;align-items:baseline;gap:12px}.d{white-space:nowrap}h1 .sp{letter-spacing:0;word-spacing:.15em}
.nw{white-space:nowrap}
.hl .sep{font-size:0}.hl .tag{margin-left:8px}
h2{margin:0}h2::before{content:"";display:inline-block;background:var(--mark) no-repeat left center/contain;vertical-align:middle}
.kv{margin:2.5px 0}.kv b::after{content:" "}section{break-inside:avoid}.ex{color:#b45309;font-weight:500}
body{font:9.6pt/1.5 "Source Serif 4",Georgia,serif;color:#111;padding:13mm 15mm;font-optical-sizing:auto}
header{display:grid;grid-template-columns:1fr auto;column-gap:8mm;align-items:end;padding-bottom:10px}
h1{grid-column:1;font:400 44pt/.9 "Instrument Serif",serif;margin:0;letter-spacing:-.01em}h1 .l{font-style:italic;color:var(--accent)}
.hl{grid-column:1;margin-top:7px;font-size:10.5pt}.role{font-weight:700}.tag{color:#3f3f46;font-style:italic;font-weight:600}
.contact{grid-column:2;grid-row:1/3;display:block;text-align:right;font:400 7.9pt/1.7 "JetBrains Mono",monospace;color:#27272a}.contact span{display:block;white-space:nowrap}
section{margin-top:9px}
h2{margin:0 0 5px;padding:2.5px 8px;background:#d9d9d9;border:1px solid #111;font:700 9.6pt "Source Serif 4",serif;text-transform:uppercase;letter-spacing:.02em}
h2::before{width:12px;height:12px;margin-right:7px;vertical-align:-1px}
.sc{padding:0 4px}
.t{font-weight:700}.o{font-weight:400}.d{font-weight:700;font-style:italic}
li::marker{color:#111}.kv b{font-weight:700}.sub{color:#3f3f46}`;

interface Item {
  title: string;
  org: string;
  dates: string;
  bullets?: string[];
  detail?: string;
}

function item(i: Item): string {
  const org = i.org ? `<span class="o">, ${text(i.org)}</span>` : "";
  const bullets = i.bullets?.length ? `<ul>${i.bullets.map((b) => `<li>${bulletText(b)}</li>`).join("")}</ul>` : "";
  const detail = i.detail ? `<div class="sub">${text(i.detail)}</div>` : "";
  return `<div class="item"><div class="row"><div class="t">${text(i.title)}${org}</div><div class="d">${escapeHtml(i.dates)}</div></div>${bullets}${detail}</div>`;
}

function kv(rows: { key: string; value: string }[]): string {
  return rows.map((r) => `<div class="kv">${r.key ? `<b>${text(r.key)}:</b> ` : ""}<span>${text(r.value)}</span></div>`).join("");
}

/** The sections in template order, each with its inner HTML; empty sections are left out. */
export function hybridSections(doc: ResumeDoc): { title: (typeof SECTION_TITLES)[number]; html: string }[] {
  const certRows = doc.cert_groups?.length
    ? doc.cert_groups.map((g) => ({ key: g.issuer, value: g.items }))
    : doc.certifications.map((c) => ({ key: "", value: c }));
  const sections: { title: (typeof SECTION_TITLES)[number]; html: string }[] = [
    { title: "Summary", html: doc.summary ? `<p>${bulletText(doc.summary)}</p>` : "" },
    {
      title: "Experience",
      html: doc.experience.map((e) => item({ title: e.title, org: [e.employer, e.location].filter(Boolean).join(", "), dates: e.dates, bullets: e.bullets })).join(""),
    },
    {
      title: "Projects",
      html: doc.projects.map((p) => item({ title: p.name, org: [p.tech, p.link].filter(Boolean).join(", "), dates: p.dates ?? "", bullets: p.bullets })).join(""),
    },
    { title: "Skills", html: kv(doc.skills.map((s) => ({ key: s.category, value: s.items }))) },
    { title: "Certifications", html: kv(certRows) },
    {
      title: "Education",
      html: doc.education
        .map((e) =>
          item({
            title: e.degree ?? e.line,
            org: e.institution ?? "",
            dates: e.dates,
            detail: e.detail.split(/\s+\|\s+/).filter(Boolean).join(", "),
          }),
        )
        .join(""),
    },
  ];
  return sections.filter((s) => s.html);
}

export function renderHybridHtml(doc: ResumeDoc, opts: { accent: Accent; assets: HybridAssets }): string {
  const accent = ACCENTS[opts.accent] ? opts.accent : "navy";
  const { role, tagline } = doc.role !== undefined ? { role: doc.role, tagline: doc.tagline ?? "" } : splitHeadline(doc.headline);
  const contact = doc.contact ?? doc.contact_line.split(/\s+\|\s+/).filter(Boolean);
  const parts = doc.name.trim().split(/\s+/);
  const last = parts.length > 1 ? parts.pop()! : "";
  const name = `${escapeHtml(parts.join(" "))}${last ? `<span class="sp"> </span><span class="l">${escapeHtml(last)}</span>` : ""}`;
  const headline = role
    ? `<div class="hl"><span class="role">${text(role)}</span>${tagline ? `<span class="sep">, </span><span class="tag">${text(tagline)}</span>` : ""}</div>`
    : "";
  const sections = hybridSections(doc)
    .map((s, i) => `<section><h2 style="--mark:url(${opts.assets.label(accent, i + 1)})">${s.title}</h2><div class="sc">${s.html}</div></section>`)
    .join("\n");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(doc.name)} - Resume</title>
<style>${opts.assets.fontCss}
:root{--accent:${ACCENTS[accent]}}
${CSS}</style></head><body><header><h1>${name}</h1>${headline}<div class="contact">${contact.map((c) => `<span>${escapeHtml(c)}</span>`).join(" ")}</div></header>
<main>
${sections}
</main></body></html>`;
}
