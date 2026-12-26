/**
 * ATS check on the RENDERED PDF's text layer — what an applicant tracking
 * system actually reads. Score = 70% JD-keyword coverage +
 * 30% structural checks. Keywords the profile genuinely lacks stay missing;
 * nothing is ever stuffed in to raise the score.
 */
import type { AtsReport, ResumeDoc } from "./model";
import { mentions } from "./truth-check";

// The core word of each standard heading: the Typst templates say "PROFESSIONAL
// SUMMARY" / "WORK EXPERIENCE", the hybrid template "SUMMARY" / "EXPERIENCE";
// an ATS recognises both.
const REQUIRED_HEADINGS = ["SUMMARY", "EXPERIENCE", "EDUCATION", "SKILLS"];

export function atsCheck(pdfTextLayer: string, pages: number, doc: ResumeDoc, jdKeywords: string[], maxPages: number, contact: { email: string; phone: string }): AtsReport {
  const text = pdfTextLayer;
  const flat = text.replace(/\s+/g, " ");
  const keywords = [...new Set(jdKeywords.map((k) => k.trim()).filter(Boolean))];
  const matched = keywords.filter((k) => mentions(flat, k));
  const missing = keywords.filter((k) => !matched.includes(k));
  const digits = (s: string) => s.replace(/\D/g, "");
  const checks = [
    { name: "page limit", ok: pages <= maxPages, detail: `${pages} page(s), limit ${maxPages}` },
    { name: "email is real text", ok: flat.includes(contact.email), detail: contact.email },
    { name: "phone is real text", ok: !contact.phone || digits(flat).includes(digits(contact.phone)), detail: contact.phone },
    ...REQUIRED_HEADINGS.map((h) => ({ name: `heading "${h}"`, ok: flat.includes(h), detail: "standard section heading present" })),
    { name: "no broken characters", ok: !/�/.test(text), detail: "no replacement glyphs in the text layer" },
    { name: "name at the top", ok: flat.slice(0, 200).includes(doc.name), detail: doc.name },
    { name: "reading order", ok: flat.indexOf("EXPERIENCE") < flat.indexOf("EDUCATION"), detail: "sections extract in order" },
  ];
  const coverage = keywords.length ? matched.length / keywords.length : 1;
  const structure = checks.filter((c) => c.ok).length / checks.length;
  return {
    score: Math.round(70 * coverage + 30 * structure),
    pages,
    keyword_coverage: Math.round(coverage * 100),
    matched,
    missing,
    checks,
  };
}
