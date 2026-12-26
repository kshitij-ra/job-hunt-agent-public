/**
 * FreeJobAlert as an INDEX of government jobs:
 *
 * 1. Read only the list pages in `govt.freejobalert_pages`: the central
 *    government jobs page (every row) and, if listed, the state government
 *    jobs page (only the sections and rows for its `states`; Jammu & Kashmir
 *    is the one state the parser supports so far).
 * 2. Drop rows that are clearly not for an engineering graduate before any further request
 *    (`prefilter`, conservative: when in doubt, keep).
 * 3. For a new row, open its FreeJobAlert detail page ONLY to find the
 *    official links (notification PDF / website / apply) on the recruiting
 *    body's own domain. FreeJobAlert's own text is never the notice.
 * 4. The official notice is then read by the normal government pipeline.
 *
 * Everything here is pure and tested (test/freejobalert.test.ts) against
 * trimmed real pages.
 */
import { normalizeCompany } from "../dedupe";
import { decodeEntities, htmlToText, normalizeSpace } from "../text";

import { FJA_STATES } from "../schema";
export { FJA_STATES };
export type FjaState = (typeof FJA_STATES)[number];

export interface FjaRow {
  /** Section heading on the list page ("UPSC", "Jammu and Kashmir"). */
  section: string;
  posted: string; // YYYY-MM-DD or ""
  board: string;
  post: string;
  qualification: string;
  advt_no: string;
  /** YYYY-MM-DD, or "" when the cell isn't a clean date. */
  last_date: string;
  /** The raw last-date cell, for the log. */
  last_date_text: string;
  /** FreeJobAlert detail page. */
  url: string;
}

const cell = (row: string, cls: string) => normalizeSpace(htmlToText(row.match(new RegExp(`<td class="${cls}"[^>]*>([\\s\\S]*?)</td>`))?.[1] ?? ""));

/** "05/11/2026" or "06-12-2026" → "2026-11-05"; anything else → "". Pure. */
export function fjaDate(s: string): string {
  const m = s.trim().match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (!m) return "";
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d ? dt.toISOString().slice(0, 10) : "";
}

/**
 * A FreeJobAlert list page: `<h4 class="latsec">Section</h4>` followed by a
 * table of `<tr class="lattrbord ...">` rows (date, board, post,
 * qualification, advt no, last date, "Get Details" link). Placeholder rows
 * ("No jobs are currently available") have no link and are skipped. Throws
 * "layout changed: ..." when the sections or row cells are missing.
 */
export function parseFjaList(html: string): FjaRow[] {
  const heads = [...html.matchAll(/<h4 class="latsec">([\s\S]*?)<\/h4>/g)];
  if (!heads.length) throw new Error("layout changed: FreeJobAlert list page has no h4.latsec sections");
  const out: FjaRow[] = [];
  let rowsSeen = 0;
  let dataRows = 0;
  heads.forEach((h, i) => {
    const section = normalizeSpace(htmlToText(h[1]));
    const body = html.slice(h.index! + h[0].length, heads[i + 1]?.index ?? html.length);
    for (const [row] of body.matchAll(/<tr class="lattrbord[\s\S]*?<\/tr>/g)) {
      rowsSeen++;
      if (/<td class="latcpb"/.test(row)) dataRows++;
      const href = row.match(/<td class="latcmb"[\s\S]*?href="([^"]+)"/)?.[1];
      if (!href) continue;
      const lastText = cell(row, "latclb");
      out.push({
        section,
        posted: fjaDate(cell(row, "latcpb")),
        board: cell(row, "latcr"),
        post: cell(row, "latceb"),
        qualification: cell(row, "latcqb"),
        advt_no: cell(row, "latcab").replace(/^[–—-]$/, ""),
        last_date: fjaDate(lastText),
        last_date_text: lastText,
        url: decodeEntities(href),
      });
    }
  });
  if (dataRows && !out.length) throw new Error("layout changed: FreeJobAlert rows have no Get Details link (td.latcmb)");
  if (!rowsSeen) throw new Error("layout changed: FreeJobAlert sections have no tr.lattrbord rows");
  return out;
}

// ---------------------------------------------------------------- states
const JK = /\bjammu\b|\bkashmir\b|\bj\s*&\s*k\b|\bjk/i;
const LADAKH = /\bladakh\b|\blahdc\b|\bleh\b|\bkargil\b/i;
/** Text names Jammu & Kashmir ("Jammu", "Kashmir", "J&K", "JK…" as in JKSSB). Pure. */
export const mentionsJk = (s: string) => JK.test(decodeEntities(s));
/** Text names Ladakh (a separate UT). Pure. */
export const mentionsLadakh = (s: string) => LADAKH.test(decodeEntities(s));

/**
 * Whether a state-page row belongs to one of `states`. J&K: the row sits in
 * the "Jammu and Kashmir" section, and it isn't a Ladakh body's row (LAHDC,
 * Leh, Kargil) unless the row itself also names J&K. Pure.
 */
export function stateRowKept(row: Pick<FjaRow, "section" | "board" | "post" | "url">, states: readonly FjaState[]): boolean {
  if (!states.includes("jammu_and_kashmir")) return false;
  if (!mentionsJk(row.section) || mentionsLadakh(row.section)) return false;
  const own = `${row.board} ${row.post} ${row.url.split("/").pop() ?? ""}`;
  return !(mentionsLadakh(own) && !mentionsJk(own));
}

// ---------------------------------------------------------------- pre-filter (conservative)
const NOT_RECRUITMENT = /\b(admit card|hall ticket|call letter|results?|answer key|syllabus|exam (date|schedule|city)|exam pattern|merit list|cut ?off|score ?card|interview (date|schedule)|document verification)\b/i;
/**
 * Qualifications that alone mean the post isn't for an engineering
 * graduate. A row is dropped only if EVERY listed qualification is one of
 * these and no degree is named at all.
 */
const DENY_QUAL = /^(8th|10th|12th|matric(ulation)?|intermediate|iti|diploma|nursing|gnm|anm|b\.?\s?sc\.? nursing|mbbs|bds|ms\/md|md\/ms|dnb)$/i;
const NAMES_A_DEGREE = /\b(graduate|degree|bachelor|master|b\.?\s?tech|b\.?\s?e\b|m\.?\s?tech|m\.?\s?e\b|b\.?\s?sc|m\.?\s?sc|bca|mca|b\.?\s?com|ba\b|b\.?a\b|mba|pgdm|ph\.?d|any)/i;

export interface FjaDrop {
  row: FjaRow;
  reason: string;
}

/**
 * Drops, before any request: rows whose last date parses cleanly and has
 * passed; admit card / result / answer key / syllabus / exam date rows; and
 * rows whose qualification names only low qualifications from DENY_QUAL and
 * no degree. Anything else (empty, "Various", "As per notification", "Any
 * Graduate", "B.Tech/10th/12th", unparseable) is kept: eligibility is
 * decided later by code from the official notice. "Date extended" rows are
 * kept here; if the notice is already in the sheet, dedupe skips them. Pure.
 */
export function prefilter(rows: FjaRow[], today: string): { keep: FjaRow[]; dropped: FjaDrop[] } {
  const keep: FjaRow[] = [];
  const dropped: FjaDrop[] = [];
  for (const row of rows) {
    const what = `${row.post} ${row.url.split("/").pop() ?? ""}`;
    const items = row.qualification.split(",").map((s) => s.trim()).filter(Boolean);
    let reason = "";
    if (row.last_date && row.last_date < today) reason = `last date ${row.last_date_text} has passed`;
    else if (NOT_RECRUITMENT.test(what.replace(/-/g, " "))) reason = `not a recruitment notice (${what.replace(/-/g, " ").match(NOT_RECRUITMENT)![0]})`;
    else if (items.length && items.every((q) => DENY_QUAL.test(q)) && !NAMES_A_DEGREE.test(row.qualification)) reason = `qualification only ${row.qualification}`;
    if (reason) dropped.push({ row, reason });
    else keep.push(row);
  }
  return { keep, dropped };
}

/** One line for runs.errors: how many the pre-filter dropped, with a few samples. Pure. */
export function prefilterSummary(dropped: FjaDrop[], samples = 3): string {
  if (!dropped.length) return "";
  const by = new Map<string, number>();
  for (const d of dropped) {
    const k = d.reason.startsWith("last date") ? "expired" : d.reason.startsWith("not a recruitment") ? "not recruitment" : "qualification";
    by.set(k, (by.get(k) ?? 0) + 1);
  }
  const counts = [...by].map(([k, n]) => `${k} ${n}`).join(", ");
  const eg = dropped.slice(0, samples).map((d) => `"${d.row.board}: ${d.row.post.slice(0, 50)}" (${d.reason})`).join("; ");
  return `govt freejobalert pre-filter (note, not an error): dropped ${dropped.length} row(s) before opening them (${counts}); e.g. ${eg}`;
}

// ---------------------------------------------------------------- notice identity (cross-source dedupe)
/** "Advt. No. 11 of 2026" → "11of2026"; too short or digit-free → "" (not a usable key). Pure. */
export function advtKey(advt: string): string {
  const k = decodeEntities(advt).toLowerCase().replace(/\b(advt|advertisement|notification|notice|detailed|no)\b\.?/g, "").replace(/[^a-z0-9]/g, "");
  return k.length >= 3 && /\d/.test(k) ? k : "";
}

/** "Jammu and Kashmir Services Selection Board" → "jkssb" (initials, skipping and/of/the/for). */
const initials = (s: string) =>
  normalizeSpace(s.replace(/[^A-Za-z ]/g, " "))
    .split(" ")
    .filter((w) => w && !/^(and|of|the|for|in)$/i.test(w))
    .map((w) => w[0])
    .join("")
    .toLowerCase();

/**
 * Same organisation, allowing an abbreviation on one side ("JKSSB" vs the
 * full name, "CSIR IIIM" vs "CSIR-Indian Institute of Integrative
 * Medicine"). Pure.
 */
export function sameOrganization(a: string, b: string): boolean {
  const [x, y] = [normalizeCompany(a), normalizeCompany(b)];
  if (!x || !y) return false;
  if (x === y || x.includes(y) || y.includes(x)) return true;
  const [ca, cb] = [a.replace(/[^A-Za-z]/g, "").toLowerCase(), b.replace(/[^A-Za-z]/g, "").toLowerCase()];
  return (ca.length >= 3 && ca === initials(b)) || (cb.length >= 3 && cb === initials(a));
}

/**
 * Whether a FreeJobAlert row is a notice already in govt_jobs (found by the
 * official pages, Gemini or an earlier run): same FreeJobAlert URL, or the
 * same advertisement number from the same organisation. Pure.
 */
export function knownNotice(row: Pick<FjaRow, "url" | "advt_no" | "board">, known: Record<string, string>[]): boolean {
  const key = advtKey(row.advt_no);
  return known.some((r) => r.listing_url === row.url || r.notification_url === row.url || (!!key && advtKey(r.advt_no ?? "") === key && sameOrganization(row.board, r.organization ?? "")));
}

// ---------------------------------------------------------------- detail page
// FreeJobAlert itself and generic file hosts. Not "wp-content": many official sites run WordPress
// (BEL's own advertisement is under bel-india.in/wp-content/uploads).
const MIRROR_HOST = /(^|\.)freejobalert\.com$|\.cloudfront\.net$|\.amazonaws\.com$|\.googleusercontent\.com$|^cdn\d*\./i;

/**
 * A notification PDF that FreeJobAlert hosts itself (or on a file CDN),
 * linked from the detail page's "Important Links": used only as a fallback
 * when the official site won't connect, and labelled "verify on <official
 * domain>". Pure.
 */
export function mirrorPdf(html: string): string {
  const start = html.search(/>[^<]*Important Links\s*<\/h[2-4]>/i);
  const scope = start >= 0 ? html.slice(start, start + 8000) : html;
  for (const m of scope.matchAll(/<a\b[^>]*href="([^"]+\.pdf(?:\?[^"]*)?)"/gi)) {
    const href = decodeEntities(m[1]);
    try {
      const u = new URL(href);
      if (MIRROR_HOST.test(u.hostname)) return href;
    } catch {
      // relative or broken: not a usable mirror
    }
  }
  return "";
}

/** Host of a URL, for "verify on <domain>". */
export const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};
