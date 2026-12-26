/**
 * Text helpers: HTML -> plain text, job-posting sanitisation, matching.
 *
 * Job postings are UNTRUSTED input that ends up in LLM prompts next to your
 * personal data. `sanitizePosting` removes the obvious prompt-injection
 * carriers (invisible characters, hidden HTML) and flags instruction-shaped
 * lines, following ai-job-search's posting_guard idea.
 */

const ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—",
  rsquo: "'", lsquo: "'", rdquo: '"', ldquo: '"', hellip: "…", bull: "•", middot: "·", trade: "™", copy: "©", reg: "®",
};

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

/** HTML -> readable plain text. Keeps list bullets and paragraph breaks; drops hidden elements. */
export function htmlToText(html: string): string {
  let s = html;
  // Greenhouse double-encodes its HTML (&lt;div&gt;), so decode first if it looks encoded.
  if (/&lt;\/?[a-z]/i.test(s) && !/<\/?[a-z]/i.test(s)) s = decodeEntities(s);
  s = s
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style|noscript|template|svg)[\s\S]*?<\/\1>/gi, "")
    // Elements hidden with inline styles or the hidden attribute are a classic injection carrier.
    .replace(/<([a-z0-9]+)[^>]*(display\s*:\s*none|visibility\s*:\s*hidden|font-size\s*:\s*0|\shidden[\s>])[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<li[^>]*>/gi, "\n• ")
    .replace(/<\/(p|div|h[1-6]|li|ul|ol|tr|section|article)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "");
  s = decodeEntities(s);
  return s
    .split("\n")
    .map((l) => l.replace(/[ \t ]+/g, " ").trim())
    .filter((l, i, arr) => l || (arr[i - 1] ?? "") !== "")
    .join("\n")
    .trim();
}

// Zero-width, bidi controls, BOM, soft hyphen, Unicode "tag" characters (invisible ASCII).
const INVISIBLE = /[​-‏‪-‮⁠-⁤⁦-⁩﻿­]|[\u{E0000}-\u{E007F}]/gu;
const INSTRUCTION_SHAPED =
  /\b(ignore (all |any )?(previous|prior|above) (instructions|prompts)|you are (an? )?(ai|assistant|language model|llm)|system prompt|disregard (the|your)|as an ai\b|rate this (candidate|resume) (as|highly)|give (this|the) (candidate|applicant) a (high|perfect) score)/i;

export interface SanitizeResult {
  text: string;
  invisibleRemoved: number;
  flaggedLines: string[];
}

export function sanitizePosting(text: string): SanitizeResult {
  let invisibleRemoved = 0;
  const cleaned = text.replace(INVISIBLE, () => {
    invisibleRemoved++;
    return "";
  });
  const flaggedLines = cleaned.split("\n").filter((l) => INSTRUCTION_SHAPED.test(l)).map((l) => l.slice(0, 200));
  return { text: cleaned, invisibleRemoved, flaggedLines };
}

/** Case-insensitive whole-word/phrase match, so "US" doesn't match "Australia" and "rust" doesn't match "TrustSec". */
export function containsTerm(haystack: string, term: string): boolean {
  const t = term.trim().toLowerCase();
  if (!t) return false;
  const esc = t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
  return new RegExp(`(^|[^a-z0-9+#])${esc}($|[^a-z0-9+#])`, "i").test(haystack.toLowerCase());
}

export function normalizeSpace(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

export function isoDate(d: string | number | Date | undefined | null): string {
  if (d === undefined || d === null || d === "") return "";
  const date = d instanceof Date ? d : new Date(d);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
}
