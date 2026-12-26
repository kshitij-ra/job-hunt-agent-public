/**
 * Renders a ResumeDoc to PDF and DOCX, and reads a PDF's text layer back for
 * the ATS check.
 *
 * Two PDF engines:
 * - Typst (`classic`, `campus`): one npm dependency with prebuilt native
 *   binaries, compiles in milliseconds, real selectable text.
 * - A Chromium browser (`hybrid`): HTML/CSS from
 *   html.ts printed by browser.ts.
 */
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import type { NodeCompiler } from "@myriaddreamin/typst-ts-node-compiler";
import { AlignmentType, BorderStyle, Document, LevelFormat, Packer, Paragraph, TabStopType, TextRun } from "docx";
import { pdfText } from "../pdf";
import { REPO_ROOT } from "../paths";
import { withBrowser } from "./browser";
import { renderHybridHtml, type Accent } from "./html";
import { loadHybridAssets } from "./html-assets";
import type { ResumeDoc } from "./model";

const TEMPLATES = join(REPO_ROOT, "templates");

let compiler: NodeCompiler | null = null;
function typst(): NodeCompiler {
  if (compiler) return compiler;
  const fontDir = join(TEMPLATES, "fonts");
  const fontBlobs = readdirSync(fontDir).filter((f) => f.endsWith(".ttf")).map((f) => readFileSync(join(fontDir, f)));
  // Loaded on first use, not at import: every dashboard page imports this file
  // through actions.ts, and only the printing routes ship the native compiler
  // (next.config.ts), so a top-level import would crash the other pages.
  const { NodeCompiler: Compiler } = createRequire(import.meta.url)("@myriaddreamin/typst-ts-node-compiler") as typeof import("@myriaddreamin/typst-ts-node-compiler");
  compiler = Compiler.create({ workspace: TEMPLATES, fontArgs: [{ fontBlobs }] });
  return compiler;
}

export interface RenderOptions {
  /** Accent colour for the hybrid template. */
  accent?: Accent;
}

/**
 * Renders the PDF and reports its page count (used to fit the page limit).
 * `classic` and `campus` are Typst; `hybrid` is HTML printed by a browser.
 */
export async function renderPdf(doc: ResumeDoc, template = "classic", opts: RenderOptions = {}): Promise<{ pdf: Buffer; pages: number }> {
  if (template === "hybrid") return renderHtmlPdf(doc, opts);
  return renderTypstPdf(doc, template);
}

/** Prints the hybrid HTML template to an A4 PDF with the shared browser. */
export async function renderHtmlPdf(doc: ResumeDoc, opts: RenderOptions = {}): Promise<{ pdf: Buffer; pages: number }> {
  const html = renderHybridHtml(doc, { accent: opts.accent ?? "navy", assets: loadHybridAssets() });
  return withBrowser(async (browser) => {
    const page = await browser.newPage();
    try {
      await page.setContent(html, { waitUntil: "load" });
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      const pdf = Buffer.from(await page.pdf({ preferCSSPageSize: true, printBackground: true }));
      const { pages } = await pdfText(pdf);
      return { pdf, pages };
    } finally {
      await page.close().catch(() => {});
    }
  });
}

function renderTypstPdf(doc: ResumeDoc, template: string): { pdf: Buffer; pages: number } {
  const c = typst();
  const mainFileContent = readFileSync(join(TEMPLATES, `resume-${template}.typ`), "utf8");
  const result = c.compile({ mainFileContent, inputs: { data: JSON.stringify(doc) } });
  const compiled = result.result;
  if (!compiled) {
    const err = result.takeError() ?? result.takeDiagnostics();
    throw new Error(`Typst compile failed: ${JSON.stringify(err?.shortDiagnostics ?? "unknown error")}`.slice(0, 1500));
  }
  return { pdf: c.pdf(compiled), pages: compiled.numOfPages };
}

export { pdfText };

// ---------------------------------------------------------------- DOCX
const FONT = "Calibri"; // a standard font every ATS and Word install has

function heading(text: string): Paragraph {
  return new Paragraph({
    spacing: { before: 160, after: 60 },
    border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: "000000", space: 1 } },
    children: [new TextRun({ text: text.toUpperCase(), bold: true, size: 22, font: FONT })],
  });
}

function bullet(text: string): Paragraph {
  return new Paragraph({ numbering: { reference: "bullets", level: 0 }, spacing: { after: 30 }, children: [new TextRun({ text, size: 20, font: FONT })] });
}

/** Line with left text and right-aligned text (dates) using a tab stop, not a table. */
function splitLine(left: TextRun[], right: string): Paragraph {
  return new Paragraph({
    tabStops: [{ type: TabStopType.RIGHT, position: 10_000 }],
    spacing: { before: 80, after: 20 },
    children: [...left, new TextRun({ text: `\t${right}`, size: 20, font: FONT })],
  });
}

export async function renderDocx(d: ResumeDoc): Promise<Buffer> {
  const children: Paragraph[] = [
    new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: d.name, bold: true, size: 34, font: FONT })] }),
    ...(d.headline ? [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: d.headline, size: 21, font: FONT })] })] : []),
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 80 }, children: [new TextRun({ text: d.contact_line, size: 18, font: FONT })] }),
  ];
  if (d.summary) children.push(heading("Professional Summary"), new Paragraph({ children: [new TextRun({ text: d.summary, size: 20, font: FONT })] }));
  if (d.experience.length) {
    children.push(heading("Work Experience"));
    for (const e of d.experience) {
      children.push(splitLine([new TextRun({ text: e.title, bold: true, size: 20, font: FONT }), new TextRun({ text: ` — ${e.employer}`, size: 20, font: FONT })], e.dates));
      if (e.location) children.push(new Paragraph({ children: [new TextRun({ text: e.location, italics: true, size: 18, font: FONT })] }));
      children.push(...e.bullets.map(bullet));
    }
  }
  if (d.projects.length) {
    children.push(heading("Projects"));
    for (const p of d.projects) {
      children.push(new Paragraph({ spacing: { before: 60 }, children: [new TextRun({ text: p.name, bold: true, size: 20, font: FONT }), ...(p.link ? [new TextRun({ text: ` | ${p.link}`, size: 18, font: FONT })] : [])] }));
      children.push(...p.bullets.map(bullet));
    }
  }
  if (d.education.length) {
    children.push(heading("Education"));
    for (const e of d.education) {
      children.push(splitLine([new TextRun({ text: e.line, bold: true, size: 20, font: FONT })], e.dates));
      if (e.detail) children.push(new Paragraph({ children: [new TextRun({ text: e.detail, italics: true, size: 18, font: FONT })] }));
    }
  }
  if (d.certifications.length) {
    children.push(heading("Certifications"));
    for (const c of d.certifications) children.push(new Paragraph({ children: [new TextRun({ text: c, size: 20, font: FONT })] }));
  }
  if (d.skills.length) {
    children.push(heading("Skills"));
    for (const s of d.skills) {
      children.push(new Paragraph({ children: [new TextRun({ text: `${s.category}: `, bold: true, size: 20, font: FONT }), new TextRun({ text: s.items, size: 20, font: FONT })] }));
    }
  }
  const doc = new Document({
    creator: d.name,
    title: `${d.name} - Resume`,
    numbering: { config: [{ reference: "bullets", levels: [{ level: 0, format: LevelFormat.BULLET, text: "•", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 360, hanging: 220 } } } }] }] },
    sections: [{ properties: { page: { margin: { top: 720, bottom: 720, left: 820, right: 820 } } }, children }],
  });
  return Buffer.from(await Packer.toBuffer(doc));
}
