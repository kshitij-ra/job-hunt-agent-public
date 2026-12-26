/**
 * Government job discovery. Two kinds of listing source, robots.txt
 * respected for both:
 *
 * 1. Official recruitment pages (config/govt-sources.yaml): an organization's
 *    own "careers"/"recruitment" page, fetched with this project's own
 *    User-Agent. Links that look like recruitment notices become listings;
 *    the linked notice is the source of truth.
 * 2. FreeJobAlert, as an index only: the list pages in
 *    `govt.freejobalert_pages` (central government jobs, and optionally the
 *    state page limited to its `states`). For each new row its detail page is opened
 *    only to find the official links; FreeJobAlert's own text is never the
 *    notice. Its Cloudflare front challenges the project's User-Agent, so
 *    FreeJobAlert pages use the browser one.
 *    A block stops FreeJobAlert for the run. Parsing lives in freejobalert.ts.
 *
 * Gemini Task (prompts/gemini-task-govt.md) can also add listings it finds
 * while browsing for you. Every `parse*` function is pure and tested.
 */
import type { Config } from "../config";
import { titlesMatch } from "../dedupe";
import { BlockedError, fetchBuffer, fetchText, HttpError, sleep } from "../http";
import { pdfText } from "../pdf";
import { robotsAllows } from "../sources/careers-page";
import { containsTerm, decodeEntities, htmlToText, normalizeSpace } from "../text";
import { parseFjaList, stateRowKept, type FjaRow, type FjaState } from "./freejobalert";

export interface Listing {
  title: string;
  url: string;
  /** YYYY-MM-DD */
  published: string;
  source: "freejobalert" | "official";
  /** Official sources: the organization the page belongs to, and its apply link if separate. FreeJobAlert: the recruitment board. */
  organization?: string;
  apply_url?: string;
  /** FreeJobAlert rows: the advertisement number, for cross-source dedupe. */
  advt_no?: string;
}

export interface OfficialSource {
  name: string;
  url: string;
  level?: string;
}

/** FreeJobAlert pages need the browser User-Agent (see the top of this file). */
export const isFreeJobAlert = (url: string): boolean => {
  try {
    return /(^|\.)freejobalert\.com$/i.test(new URL(url).hostname);
  } catch {
    return false;
  }
};

/**
 * Reads the configured FreeJobAlert list pages (2-4 s apart) and returns
 * their rows: every row of a page without `states`, only those states' rows
 * otherwise. A block on one page stops the rest and adds nothing today.
 */
export async function fetchFreeJobAlert(
  pages: { url: string; states?: readonly FjaState[] }[],
  fetch: typeof fetchText = fetchText,
  pause: () => Promise<void> = async () => {
    await sleep(2000 + Math.random() * 2000);
  },
): Promise<{ rows: FjaRow[]; errors: string[]; blocked?: boolean }> {
  const errors: string[] = [];
  const rows: FjaRow[] = [];
  for (const [i, p] of pages.entries()) {
    if (i) await pause();
    try {
      const all = parseFjaList(await fetch(p.url, { browserUA: true, detectBlocks: true, retries: 0 }));
      rows.push(...(p.states?.length ? all.filter((r) => stateRowKept(r, p.states!)) : all));
    } catch (e: any) {
      if (e instanceof BlockedError) {
        errors.push(`freejobalert ${p.url}: blocked today (${e.reason})`);
        return { rows: [], errors, blocked: true };
      }
      errors.push(`freejobalert ${p.url}: ${e.message}`);
    }
  }
  const byUrl = new Map(rows.map((r) => [r.url, r]));
  return { rows: [...byUrl.values()], errors };
}

// ---------------------------------------------------------------- official pages
const NOTICE_TERMS = /recruit|advertis|advt|notification|vacanc|engagement|walk.?in|apply|inviting|applications? (are )?invited|posts? of/i;
const NOT_A_NOTICE = /result|select(ed|ion)?\b|wait.?list|shortlist|screened|list of candidates|schedule|document verification|conduct of|computer based test|\bcbt\b|interview (date|schedule)|answer key|admit card|call letter|archive|syllabus|exam date|marks|merit|cancel|corrigendum|addendum|training material|letter to|rti\b|tender|presentation format|how to apply|allotment|no candidate|withdrawn|psychometric|header$/i;
const GENERIC_LINK = /^(apply( online)?|english|hindi|download|click here|view|details?|pdf|here|link|more|read more)\b|^\(?\d+\s*kb\)?$/i;

/** Text of the table row or list item around position `at` (for links whose own text is just "Apply online"). */
function enclosingText(html: string, at: number): string {
  const before = html.slice(Math.max(0, at - 4000), at);
  const open = Math.max(before.lastIndexOf("<tr"), before.lastIndexOf("<li"), before.lastIndexOf("<p"));
  if (open < 0) return "";
  const tag = before.slice(open + 1, open + 3).startsWith("tr") ? "tr" : before[open + 2] === "i" ? "li" : "p";
  const close = html.indexOf(`</${tag}>`, at);
  if (close < 0 || close - at > 4000) return "";
  const block = before.slice(open) + html.slice(at, close);
  // The row's own text, minus the generic link labels.
  return normalizeSpace(htmlToText(block.replace(/<a\b[^>]*>[\s\S]*?<\/a>/gi, (a) => (GENERIC_LINK.test(htmlToText(a).trim()) ? " " : a)))).slice(0, 300);
}

/**
 * The nearest heading-like text before position `at`: a heading, bold text, or
 * an accordion/card header (pages that list each notice as a collapsible card).
 */
function precedingHeading(html: string, at: number): string {
  const before = html.slice(Math.max(0, at - 8000), at);
  // Whole class tokens only: "accordion" yes, "accordion-content" (the card's body) no.
  const marks = [...before.matchAll(/<(h[2-5]|strong|b)\b[^>]*>|<[a-z]+\b[^>]*class="(?:[^"]*\s)?(accordion|card-header|panel-heading|title)(?:\s[^"]*)?"[^>]*>/gi)];
  const last = marks.at(-1);
  if (!last) return "";
  // From after the header's own tag up to where the card's body (the link list) starts.
  const from = last.index! + last[0].length;
  return normalizeSpace(htmlToText(before.slice(from, from + 1500).split(/<(ul|table|div class="[^"]*(content|collapse|body))/i)[0])).slice(0, 300);
}

const LABEL_ONLY = /^(•\s*)?(download|apply|english|hindi|click|view)\b/i;

/** True if every date mentioned in the text is more than `days` old (a stale notice still listed). */
export function looksOld(text: string, today: string, days = 45): boolean {
  const dates = [
    ...[...text.matchAll(/\b(\d{1,2})[./-](\d{1,2})[./-](20\d{2})\b/g)].map(([, d, m, y]) => `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`),
    // Dates baked into file names: ".../03012025_ADV_..." (ddmmyyyy).
    ...[...text.matchAll(/(?:^|[/_-])(\d{2})(\d{2})(20\d{2})(?=[_-])/g)].map(([, d, m, y]) => `${y}-${m}-${d}`),
  ].filter((d) => d.slice(5, 7) >= "01" && d.slice(5, 7) <= "12");
  if (!dates.length) return false;
  const cutoff = new Date(new Date(today).getTime() - days * 86_400_000).toISOString().slice(0, 10);
  return dates.every((d) => d < cutoff);
}

/**
 * Recruitment-notice links on an organization's careers page. Links of one
 * notice (its PDF and its "Apply online") are grouped by their row's text.
 */
export function parseOfficialPage(html: string, src: OfficialSource, today = new Date().toISOString().slice(0, 10)): Listing[] {
  const groups = new Map<string, { text: string; url: string }[]>();
  for (const m of html.matchAll(/<a\b[^>]*href="([^"#][^"]*)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    const href = decodeEntities(m[1]);
    if (/^(mailto|javascript|tel):/i.test(href)) continue;
    const text = normalizeSpace(htmlToText(m[2]));
    let context = GENERIC_LINK.test(text) || text.length < 12 ? enclosingText(html, m.index!) : text;
    if (context.length < 25 || LABEL_ONLY.test(context)) context = precedingHeading(html, m.index!) || context;
    if (context.length < 12 || !NOTICE_TERMS.test(`${context} ${text} ${href}`) || NOT_A_NOTICE.test(context) || looksOld(`${context} ${href}`, today)) continue;
    let url: string;
    try {
      url = new URL(href, src.url).toString();
    } catch {
      continue;
    }
    if (url === src.url) continue;
    groups.set(context, [...(groups.get(context) ?? []), { text, url }]);
  }
  const seen = new Set<string>();
  const out: Listing[] = [];
  for (const [context, links] of groups) {
    const apply = links.find((l) => /apply|registration|register/i.test(l.text))?.url ?? "";
    const isPdf = (l: { url: string }) => /\.pdf(\?|\/|$)/i.test(l.url);
    const notice =
      links.find((l) => isPdf(l) && /english/i.test(l.text))?.url ??
      links.find((l) => isPdf(l) && !/hindi/i.test(`${l.text} ${l.url}`))?.url ??
      links.find((l) => isPdf(l) || /advert|advt|notification|detailed/i.test(l.text))?.url ??
      links.find((l) => l.url !== apply)?.url ??
      apply;
    if (!notice || seen.has(notice)) continue;
    seen.add(notice);
    out.push({ title: `${src.name}: ${context}`.slice(0, 300), url: notice, apply_url: apply && apply !== notice ? apply : "", published: today, source: "official", organization: src.name });
  }
  return out;
}

export async function fetchOfficialPages(sources: OfficialSource[]): Promise<{ listings: Listing[]; errors: string[] }> {
  const listings: Listing[] = [];
  const errors: string[] = [];
  for (const src of sources) {
    try {
      if (!(await robotsAllows(src.url))) {
        errors.push(`govt source ${src.name}: robots.txt disallows ${src.url}`);
        continue;
      }
      listings.push(...parseOfficialPage(await fetchText(src.url, { timeoutMs: 25_000 }), src));
    } catch (e) {
      errors.push(`govt source ${src.name}: ${describeFetchError(e)}`);
    }
  }
  return { listings, errors };
}

// ---------------------------------------------------------------- headline filter
const RECRUITMENT = /\b(recruitment|notification|vacanc|apply|walk-?in|hiring|posts?)\b/i;

/**
 * Cheap headline filter + rank, so only promising notices cost a page fetch
 * and an LLM call: 1 = a strong keyword, 0.5 = an ordinary keyword, else dropped.
 */
export function rankListing(title: string, g: Config["govt"], source: Listing["source"] | string = "freejobalert"): { rank: number; reason: string } {
  const official = source === "official";
  if (!official && !RECRUITMENT.test(title)) return { rank: 0, reason: "not a recruitment notice (result/admit card/schedule)" };
  const bad = g.title_exclude.find((k) => containsTerm(title, k));
  if (bad) return { rank: 0, reason: `title contains "${bad}"` };
  if (g.strong_keywords.some((k) => containsTerm(title, k))) return { rank: 1, reason: "" };
  if (g.title_keywords.some((k) => containsTerm(title, k))) return { rank: 0.5, reason: "" };
  // A notice on an organization's own page you chose to watch is worth reading even
  // when its link text is just an advertisement number.
  if (official) return { rank: 0.4, reason: "" };
  return { rank: 0, reason: "no govt keyword in title" };
}

/** True if the same notice is already known: same listing URL, or a near-identical headline within 7 days. */
export function isKnownListing(l: Listing, known: Record<string, string>[]): boolean {
  return known.some((k) => {
    if (k.listing_url === l.url) return true;
    if (!k.title || !k.date_found || !l.published) return false;
    const days = Math.abs(new Date(k.date_found).getTime() - new Date(l.published).getTime()) / 86_400_000;
    return days <= 7 && titlesMatch(k.title, l.title);
  });
}

// ---------------------------------------------------------------- listing page
export interface OfficialLinks {
  notification_url: string;
  apply_url: string;
  official_url: string;
  /** The listing's own text: a fallback when the official notice is unreachable. */
  summary: string;
}

const NOT_OFFICIAL = /(freejobalert\.com|facebook\.com|twitter\.com|x\.com|whatsapp|t\.me|telegram|instagram\.com|youtube\.com|linkedin\.com|google\.|doubleclick|gmpg\.org|play\.google)/i;

/**
 * Reads the post's "Important Links" section (a table of label + link) and
 * classifies the outbound links. Falls back to the first outbound PDF.
 */
export function parseListingPage(html: string): OfficialLinks {
  // The section runs from the "Important Links" heading to the next <h2>.
  const start = html.search(/>[^<]*Important Links\s*<\/h[2-4]>/i);
  let section = "";
  if (start >= 0) {
    const rest = html.slice(start + 1, start + 8000);
    const next = rest.search(/<h2[\s>]/i);
    section = next >= 0 ? rest.slice(0, next) : rest;
  }
  const links: { label: string; href: string }[] = [];
  const pushLinks = (chunk: string, label: string) => {
    for (const m of chunk.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
      const href = decodeEntities(m[1]);
      if (!/^https?:\/\//i.test(href) || NOT_OFFICIAL.test(href)) continue;
      links.push({ label: normalizeSpace(`${label} ${htmlToText(m[2])}`), href });
    }
  };
  const rows = [...section.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
  if (rows.length) for (const [, row] of rows) pushLinks(row, htmlToText(row.split(/<\/t[dh]>/i)[0] ?? ""));
  else pushLinks(section, "");
  if (!links.length) pushLinks(html, ""); // no section found: consider every outbound link

  const find = (re: RegExp) => links.find((l) => re.test(l.label))?.href ?? "";
  const notification = find(/notification|advertisement|advt|notice|detailed|official pdf/i) || links.find((l) => /\.pdf(\?|$)/i.test(l.href))?.href || "";
  const apply = find(/apply|registration|application form|online form|register/i);
  const official = find(/official (web)?site|official page|home ?page/i);

  const body = html.match(/<div[^>]*class="[^"]*entry-content[^"]*"[^>]*>([\s\S]*?)<!--\s*\/\.entry-content\s*-->/i)?.[1] ?? html;
  const summary = htmlToText(body).slice(0, 12_000);
  return { notification_url: notification, apply_url: apply, official_url: official, summary };
}

// ---------------------------------------------------------------- official notice
export interface OfficialDoc {
  kind: "pdf" | "html";
  text: string;
  /** The PDF bytes, for LLMs that read scanned PDFs directly. */
  pdf?: Buffer;
  /** A PDF with (almost) no text layer: a scan. */
  scanned: boolean;
  url: string;
}

/**
 * Downloads and reads the official notification. Many government sites are
 * slow or drop foreign/cloud connections, so callers retry on later runs
 * (doc_attempts) instead of treating a failure as "no notice".
 */
/** browserUA: for a notice mirrored on FreeJobAlert, whose front challenges the project UA. */
export async function fetchOfficialDoc(url: string, depth = 0, opts: { browserUA?: boolean } = {}): Promise<OfficialDoc> {
  if (!(await robotsAllows(url, opts))) throw new Error(`robots.txt disallows ${url}`);
  const { data, contentType, url: finalUrl } = await fetchBuffer(url, { timeoutMs: 45_000, retries: 1, browserUA: opts.browserUA });
  const isPdf = /pdf/i.test(contentType) || data.subarray(0, 5).toString("latin1") === "%PDF-";
  if (isPdf) {
    const { text } = await pdfText(data);
    const clean = normalizeSpace(text).length;
    return { kind: "pdf", text, pdf: data, scanned: clean < 400, url: finalUrl };
  }
  const html = data.toString("utf8");
  // An HTML notice page that links the advertisement PDF: read the PDF instead.
  const pdfLink = [...html.matchAll(/<a\b[^>]*href="([^"]+\.pdf[^"]*)"[^>]*>([\s\S]*?)<\/a>/gi)].find((m) => /advertis|advt|notification|detailed|notice/i.test(`${htmlToText(m[2])} ${m[1]}`));
  if (pdfLink && depth < 1) {
    try {
      return await fetchOfficialDoc(new URL(decodeEntities(pdfLink[1]), finalUrl).toString(), depth + 1);
    } catch {
      // fall back to the page text
    }
  }
  return { kind: "html", text: htmlToText(html), scanned: false, url: finalUrl };
}

export function describeFetchError(e: unknown): string {
  if (e instanceof HttpError) return `HTTP ${e.status}`;
  const msg = String((e as Error)?.message ?? e);
  if (/abort|timeout/i.test(msg)) return "timed out";
  return msg.split("\n")[0].slice(0, 160);
}
