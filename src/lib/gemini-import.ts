/**
 * Gemini's daily table → verified job postings (pure part; the network part is
 * gemini-fetch.ts, the Sheet part is src/scripts/import-gemini.ts).
 *
 * Gemini Task can't write to the Sheet (no POST requests), so it returns one
 * markdown table: Source | Role | Company | Location | Exp Level | CTC | Link.
 * Its links are unreliable: some are search pages, some belong to another job,
 * some are reposts on aggregators. So nothing from the table is trusted as a
 * job: a row is imported only when its link is a specific posting on an ATS
 * the pipeline can read, the real posting was fetched, and its company and
 * title roughly match the row. Everything else is reported with a
 * reason, and the companies behind it become leads.
 */
import { normalizeCompany } from "./dedupe";
import type { JobPosting } from "./sources/types";

// ---------------------------------------------------------------- table

export interface GeminiRow {
  /** 1-based position in the table, for the report. */
  index: number;
  source: string;
  role: string;
  company: string;
  location: string;
  experience: string;
  /** Gemini's own figure. Never goes into a ctc_* column: only into notes, labelled unverified. */
  ctc: string;
  /** First URL in the Link cell (or, failing that, anywhere in the row); "" if none. */
  link: string;
}

const SEPARATOR = /^:?-+:?$/;

/** Plain text of a cell: markdown emphasis, code ticks, <br> and escaped pipes removed. */
function plain(cell: string): string {
  return cell
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/\\\|/g, "|")
    .replace(/[*`]+/g, "")
    .replace(/(^|\s)_+|_+(?=\s|$)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

/** The first URL in a cell: `[text](url)`, `<url>` or a bare URL. */
export function firstUrl(cell: string): string {
  const md = cell.match(/\]\(\s*<?(https?:\/\/[^\s)>]+)/i);
  if (md) return md[1];
  const bare = cell.match(/https?:\/\/[^\s|<>)\]"']+/i);
  return bare ? bare[0].replace(/[.,;:!?]+$/, "") : "";
}

type ColumnKey = "source" | "role" | "company" | "location" | "experience" | "ctc" | "link";
const COLUMN_PATTERNS: [ColumnKey, RegExp][] = [
  ["link", /link|url|apply/],
  ["company", /company|employer|organi[sz]ation/],
  ["role", /role|title|position|designation|job/],
  ["location", /location|city|place/],
  ["experience", /exp|level|seniority/],
  ["ctc", /ctc|salary|pay|compensation|estimate/],
  ["source", /source|portal|platform|board/],
];

/** Which column is which, from the header cells; null if this isn't a header (needs role and company). */
export function mapHeader(cells: string[]): Partial<Record<ColumnKey, number>> | null {
  const names = cells.map((c) => plain(c).toLowerCase());
  const map: Partial<Record<ColumnKey, number>> = {};
  for (const [key, re] of COLUMN_PATTERNS) {
    const i = names.findIndex((n, idx) => re.test(n) && !Object.values(map).includes(idx));
    if (i >= 0) map[key] = i;
  }
  return map.role !== undefined && map.company !== undefined ? map : null;
}

function splitPipes(line: string): string[] {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split(/(?<!\\)\|/);
}

/** RFC-4180-ish CSV/TSV with quoted fields (and newlines inside them). */
export function parseDelimited(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"' && field === "") quoted = true;
    else if (ch === delimiter) {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  row.push(field);
  if (row.some((f) => f.trim())) rows.push(row);
  return rows.filter((r) => r.some((f) => f.trim()));
}

function toRow(cells: string[], map: Partial<Record<ColumnKey, number>>, index: number): GeminiRow | null {
  const at = (k: ColumnKey) => (map[k] === undefined ? "" : cells[map[k]!] ?? "");
  const row: GeminiRow = {
    index,
    source: plain(at("source")),
    role: plain(at("role")),
    company: plain(at("company")),
    location: plain(at("location")),
    experience: plain(at("experience")),
    ctc: plain(at("ctc")),
    link: firstUrl(at("link")) || firstUrl(cells.join(" | ")),
  };
  return row.role || row.company ? row : null;
}

/**
 * Rows of every table in `text`: markdown pipe tables (bold/italics, text
 * before and after, several tables), else CSV or tab-separated. Rows without a
 * role and a company are skipped.
 */
export function parseGeminiTable(text: string): GeminiRow[] {
  const rows: GeminiRow[] = [];
  let map: Partial<Record<ColumnKey, number>> | null = null;
  for (const line of text.split(/\r?\n/)) {
    if (!line.includes("|")) {
      map = null; // a table ends at the first line without pipes
      continue;
    }
    const cells = splitPipes(line);
    if (cells.every((c) => SEPARATOR.test(c.trim()) || !c.trim())) continue;
    const header = mapHeader(cells);
    if (header) {
      map = header;
      continue;
    }
    if (!map) continue;
    const row = toRow(cells, map, rows.length + 1);
    if (row) rows.push(row);
  }
  if (rows.length) return rows;

  // No pipe table: CSV or TSV (a spreadsheet paste).
  const firstLine = text.split(/\r?\n/).find((l) => mapHeader(l.split(l.includes("\t") ? "\t" : ",")));
  if (!firstLine) return [];
  const delimiter = firstLine.includes("\t") ? "\t" : ",";
  const records = parseDelimited(text, delimiter);
  const headerAt = records.findIndex((r) => mapHeader(r));
  if (headerAt < 0) return [];
  const csvMap = mapHeader(records[headerAt])!;
  for (const r of records.slice(headerAt + 1)) {
    const row = toRow(r, csvMap, rows.length + 1);
    if (row) rows.push(row);
  }
  return rows;
}

// ---------------------------------------------------------------- links

export type PostingSite =
  | "greenhouse" | "lever" | "ashby" | "workable" | "smartrecruiters" | "recruitee" | "breezy"
  | "yc" | "instahyre" | "cutshort" | "wellfound" | "naukri" | "linkedin" | "indeed" | "foundit" | "internshala" | "glassdoor"
  | "remote_board" | "careers";

export type LinkKind = "posting" | "listing" | "aggregator" | "none";

export interface LinkInfo {
  kind: LinkKind;
  /** Why, in words, for the report. */
  reason: string;
  site?: PostingSite;
  /** Board id for an ATS (the `token` in companies.yaml), the host for a careers page. */
  org?: string;
  /** The posting's id on that site. */
  id?: string;
  /** The URL without query/fragment noise; what two rows are compared by. */
  canonical?: string;
}

/** Sites whose posting the importer can fetch and read (ATS APIs, or schema.org JSON-LD on a careers page). */
export const FETCHABLE_SITES = new Set<PostingSite>(["greenhouse", "lever", "ashby", "workable", "smartrecruiters", "recruitee", "breezy", "careers"]);
/** ATS boards that can become a companies.yaml line. */
export const BOARD_SITES = new Set<PostingSite>(["greenhouse", "lever", "ashby", "workable", "smartrecruiters", "recruitee", "breezy"]);

/** Third-party sites that repost jobs. Their pages are not the posting, and often not the job named. */
const AGGREGATORS = /(^|\.)(nexisgrow|jobfound|hiredoor|ansly|jobrapido|ziprecruiter|simplyhired|talent|careerjet|learn4good|jobsora|whatjobs|jobleads|trovit|neuvoo|jobisjob|bebee|jobtensor|jobsoid|freshersworld|shine|timesjobs|monsterindia|apna|ambitionbox|6figr|levels|jobbank|jobsite|jobera|adzuna|jooble|jobspresso|jobhunt|joblist|workindia|jobcase)\.(com|co|in|org|io|co\.in|net|app|works|ai)$/i;

const JOB_WORD = /job|career|position|opening|vacanc|requisition|opportunit|apply|posting/i;
const ID_LIKE = /\d{5,}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}|\b(?:jr|r|req|reqid)[-_]?\d{4,}/i;
const SEARCHY = /[?&](q|query|keywords?|search|text|what|k)=|\/(search|results?)(\/|$)|[-/]jobs?(-in-[a-z-]+)?(\.html)?\/?$/i;

function parse(raw: string): URL | null {
  let s = raw.trim();
  if (/^www\./i.test(s)) s = "https://" + s;
  try {
    const u = new URL(s);
    return /^https?:$/.test(u.protocol) ? u : null;
  } catch {
    return null;
  }
}

const seg = (u: URL) => u.pathname.split("/").filter(Boolean);

/** Reads a link: what kind of page it is, and for a posting which site/board/id. */
export function classifyLink(raw: string): LinkInfo {
  const u = raw ? parse(raw) : null;
  if (!u) return { kind: "none", reason: raw ? "not a web link" : "no link" };
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  const p = seg(u);
  const posting = (site: PostingSite, org: string | undefined, id: string, canonical: string): LinkInfo => ({ kind: "posting", reason: `${site} posting`, site, org, id, canonical });
  const listing = (why: string): LinkInfo => ({ kind: "listing", reason: why });

  if (AGGREGATORS.test(host)) return { kind: "aggregator", reason: `${host} reposts jobs; not the posting itself` };

  // ---- ATS boards
  if (/^(job-)?boards(\.eu)?\.greenhouse\.io$/.test(host)) {
    if (p[0] === "embed" && p[1] === "job_app") {
      const org = u.searchParams.get("for");
      const id = u.searchParams.get("token");
      if (org && id && /^\d+$/.test(id)) return posting("greenhouse", org, id, `https://boards.greenhouse.io/${org}/jobs/${id}`);
    }
    if (p.length >= 3 && p[1] === "jobs" && /^\d+$/.test(p[2])) return posting("greenhouse", p[0], p[2], `https://boards.greenhouse.io/${p[0]}/jobs/${p[2]}`);
    return listing("a Greenhouse board page, not one posting");
  }
  if (/^jobs(\.eu)?\.lever\.co$/.test(host)) {
    if (p.length >= 2 && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(p[1])) return posting("lever", p[0], p[1].toLowerCase(), `https://jobs.lever.co/${p[0]}/${p[1].toLowerCase()}`);
    return listing("a Lever board page, not one posting");
  }
  if (host === "jobs.ashbyhq.com") {
    if (p.length >= 2 && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(p[1])) return posting("ashby", p[0], p[1].toLowerCase(), `https://jobs.ashbyhq.com/${p[0]}/${p[1].toLowerCase()}`);
    return listing("an Ashby board page, not one posting");
  }
  if (host === "apply.workable.com") {
    if (p.length >= 3 && p[1] === "j") return posting("workable", p[0], p[2].toUpperCase(), `https://apply.workable.com/${p[0]}/j/${p[2].toUpperCase()}`);
    if (p[0] === "j" && p[1]) return { ...posting("workable", undefined, p[1].toUpperCase(), `https://apply.workable.com/j/${p[1].toUpperCase()}`), reason: "workable posting without its board name" };
    return listing("a Workable board page, not one posting");
  }
  if (host === "jobs.smartrecruiters.com" || host === "careers.smartrecruiters.com") {
    const id = p[1]?.match(/^(\d{6,})/)?.[1];
    if (host === "jobs.smartrecruiters.com" && id) return posting("smartrecruiters", p[0], id, `https://jobs.smartrecruiters.com/${p[0]}/${id}`);
    return listing("a SmartRecruiters board page, not one posting");
  }
  const sub = host.match(/^([a-z0-9-]+)\.(recruitee\.com|breezy\.hr)$/);
  if (sub) {
    const site: PostingSite = sub[2] === "breezy.hr" ? "breezy" : "recruitee";
    if ((site === "recruitee" && p[0] === "o" && p[1]) || (site === "breezy" && p[0] === "p" && p[1])) return posting(site, sub[1], p[1], `https://${host}/${p[0]}/${p[1]}`);
    return listing(`a ${site} board page, not one posting`);
  }

  // ---- job sites
  if (host === "workatastartup.com") {
    const id = p[0] === "jobs" ? p[1]?.match(/^(\d+)/)?.[1] : undefined;
    return id ? posting("yc", undefined, id, `https://www.workatastartup.com/jobs/${id}`) : listing("a Work at a Startup list page");
  }
  if (host === "ycombinator.com") {
    const at = p.indexOf("jobs");
    const id = p[0] === "companies" && at > 1 ? p[at + 1]?.match(/^(\d+)/)?.[1] : undefined;
    return id ? posting("yc", p[1], id, `https://www.ycombinator.com/companies/${p[1]}/jobs/${p[at + 1]}`) : listing("a YC page, not one job");
  }
  if (host === "instahyre.com") {
    const id = p[0]?.match(/^job-(\d+)/)?.[1];
    return id ? posting("instahyre", undefined, id, `https://www.instahyre.com/${p[0]}/`) : listing("an Instahyre search/listing page");
  }
  if (host === "cutshort.io") return p[0] === "job" && p[1] ? posting("cutshort", undefined, p[1], `https://cutshort.io/job/${p[1]}`) : listing("a Cutshort listing page");
  if (host === "wellfound.com" || host === "angel.co") {
    const at = p.indexOf("jobs");
    const id = at >= 0 && (at === 0 || p[0] === "company") ? p[at + 1]?.match(/^(\d+)/)?.[1] : undefined;
    return id ? posting("wellfound", undefined, id, `https://wellfound.com/jobs/${p[at + 1]}`) : listing("a Wellfound listing page");
  }
  if (host === "naukri.com") {
    const id = p[0]?.match(/^job-listings-.*?-(\d{6,})$/)?.[1];
    return id ? posting("naukri", undefined, id, `https://www.naukri.com/${p[0]}`) : listing("a Naukri search/listing page");
  }
  if (host === "linkedin.com" || host.endsWith(".linkedin.com")) {
    const id = p[0] === "jobs" && p[1] === "view" ? p[2]?.match(/(\d{6,})\/?$/)?.[1] : undefined;
    if (id) return posting("linkedin", undefined, id, `https://www.linkedin.com/jobs/view/${id}`);
    if (p[0] === "posts" || p[0] === "feed") return posting("linkedin", undefined, p.slice(1).join("/"), `https://www.linkedin.com/${p.join("/")}`);
    return listing("a LinkedIn search page");
  }
  if (/(^|\.)indeed\.com$/.test(host)) {
    const jk = u.searchParams.get("jk") ?? u.searchParams.get("vjk");
    if (jk && /viewjob|rc\/clk|\/$/.test(u.pathname)) return posting("indeed", undefined, jk, `https://${host}/viewjob?jk=${jk}`);
    if (p[0] === "job" && p[1]) return posting("indeed", undefined, p[1], `https://${host}/job/${p[1]}`);
    return listing("an Indeed search page");
  }
  if (host === "foundit.in") {
    const id = p[0] === "job" ? p[1]?.match(/-(\d{6,})$/)?.[1] : undefined;
    return id ? posting("foundit", undefined, id, `https://www.foundit.in/job/${p[1]}`) : listing("a Foundit search page");
  }
  if (host === "internshala.com") return p[0] === "job" && p[1] === "detail" && p[2] ? posting("internshala", undefined, p[2], `https://internshala.com/job/detail/${p[2]}`) : listing("an Internshala listing page");
  if (host === "glassdoor.com" || host === "glassdoor.co.in") return p[0]?.startsWith("job-listing") ? posting("glassdoor", undefined, p.slice(1).join("/") + u.search, `https://${host}/${p.join("/")}${u.search}`) : listing("a Glassdoor search page");
  if (host === "weekday.works") return listing("a Weekday page; its links point at lists");
  if (/(^|\.)(himalayas\.app|remotive\.com|weworkremotely\.com|remoteok\.com|jobicy\.com|nodesk\.co|workingnomads\.com|arc\.dev|builtin\.com)$/.test(host)) {
    const last = p[p.length - 1] ?? "";
    // Himalayas /jobs/software-engineer is a category; /companies/x/jobs/y is a posting. Elsewhere a posting slug has several words.
    const specific =
      host === "himalayas.app" ? p[0] === "companies" && p.includes("jobs") && p.length >= 4 : p.length >= 2 && ["remote-jobs", "jobs", "job"].includes(p[0]) && last.split("-").length >= 3 && !/-jobs$/.test(last);
    return specific ? posting("remote_board", host, last, `https://${host}/${p.join("/")}`) : listing("a remote-board category or list page");
  }

  // ---- anything else: a company's own careers page
  const idLike = ID_LIKE.test(u.pathname + u.search) || /[?&](gh_jid|job_?id|jid|req_?id|requisition_?id|jobid)=/i.test(u.search);
  if (u.pathname.length > 1 && (JOB_WORD.test(host + u.pathname) || /[?&](gh_jid|job_?id|jid)=/i.test(u.search)) && idLike && !SEARCHY.test(u.pathname + u.search)) {
    const id = u.pathname.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|(?:jr|r|req)?[-_]?\d{5,}/i)?.[0] ?? u.search.match(/=(\d+)/)?.[1] ?? p[p.length - 1];
    return posting("careers", host, id, `https://${host}${u.pathname.replace(/\/+$/, "")}${/gh_jid|job_?id|jid|req/i.test(u.search) ? u.search : ""}`);
  }
  return listing("a search, list or home page, not one posting");
}

// ---------------------------------------------------------------- rows

export type RejectReason = "none" | "listing" | "shared" | "aggregator" | "unsupported" | "mismatch" | "fetch_failed";

export interface ClassifiedRow {
  row: GeminiRow;
  link: LinkInfo;
  /** Set when the row can't be imported; absent when it should be fetched. */
  reject?: { reason: RejectReason; detail: string };
}

/** A key that is the same for two spellings of one link. */
export function linkKey(raw: string, info: LinkInfo): string {
  if (info.canonical) return info.canonical.toLowerCase();
  const u = parse(raw);
  return u ? `${u.hostname.toLowerCase().replace(/^www\./, "")}${u.pathname.replace(/\/+$/, "").toLowerCase()}${[...u.searchParams].sort().map(([k, v]) => `${k}=${v}`).join("&")}` : raw.toLowerCase();
}

/**
 * Classifies each row's link, then rejects every row whose link another row
 * with a different company or role uses too: such a link can only be right for
 * one of them, and nobody can tell which.
 */
export function classifyRows(rows: GeminiRow[]): ClassifiedRow[] {
  const out: ClassifiedRow[] = rows.map((row) => ({ row, link: classifyLink(row.link) }));
  const groups = new Map<string, ClassifiedRow[]>();
  for (const c of out) {
    if (c.link.kind === "none") continue;
    const k = linkKey(c.row.link, c.link);
    groups.set(k, [...(groups.get(k) ?? []), c]);
  }
  for (const group of groups.values()) {
    const distinct = new Set(group.map((c) => `${normalizeCompany(c.row.company)}|${c.row.role.toLowerCase()}`));
    if (group.length < 2 || distinct.size < 2) continue;
    for (const c of group) c.reject = { reason: "shared", detail: `the same link is used by ${group.length} rows (${[...new Set(group.map((g) => g.row.company))].join(", ")}): ${c.link.reason}` };
  }
  for (const c of out) {
    if (c.reject) continue;
    if (c.link.kind === "none") c.reject = { reason: "none", detail: c.link.reason };
    else if (c.link.kind === "listing") c.reject = { reason: "listing", detail: c.link.reason };
    else if (c.link.kind === "aggregator") c.reject = { reason: "aggregator", detail: c.link.reason };
    else if (!FETCHABLE_SITES.has(c.link.site!) || (BOARD_SITES.has(c.link.site!) && !c.link.org)) {
      const covered = ["yc", "instahyre", "cutshort", "wellfound", "naukri", "linkedin", "indeed", "foundit", "internshala", "glassdoor", "remote_board"].includes(c.link.site!);
      c.reject = { reason: "unsupported", detail: `${c.link.reason}, on a site the importer can't read${covered ? " (the daily run already searches it)" : ""}` };
    }
  }
  return out;
}

// ---------------------------------------------------------------- matching

const squash = (s: string) => normalizeCompany(s.replace(/\(.*?\)/g, " ")).replace(/[^a-z0-9]/g, "");

/** A company name without its "(YC S20)"-style tail. */
export function cleanCompany(name: string): string {
  return name.replace(/\s*\(.*?\)\s*/g, " ").replace(/\s+/g, " ").trim() || name.trim();
}

/** Does the row's company plausibly own this posting? `fetched` is the company the API names, `org` the board id or host. */
export function companyMatches(rowCompany: string, fetched: string | undefined, org: string | undefined): boolean {
  const a = squash(rowCompany);
  if (a.length < 2) return false;
  const first = normalizeCompany(rowCompany.replace(/\(.*?\)/g, " ")).split(" ")[0].replace(/[^a-z0-9]/g, "");
  return [fetched, org].some((x) => {
    const b = x ? squash(x) : "";
    return b.length >= 3 && (a === b || a.includes(b) || b.includes(a) || (first.length >= 4 && b.startsWith(first)));
  });
}

const TITLE_STOP = new Set(["a", "an", "the", "and", "of", "for", "in", "at", "to", "with", "or", "new", "m", "f", "d"]);
const titleWords = (t: string) => new Set(t.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9+#]+/g, " ").split(" ").filter((w) => w && !TITLE_STOP.has(w)));

/** Rough title agreement: at least 60% of the shorter title's words are in the other. */
export function titleMatches(rowTitle: string, fetchedTitle: string): boolean {
  const a = titleWords(rowTitle);
  const b = titleWords(fetchedTitle);
  if (!a.size || !b.size) return false;
  const shared = [...a].filter((w) => b.has(w)).length;
  return shared / Math.min(a.size, b.size) >= 0.6;
}

export type Verified = { ok: true; posting: JobPosting } | { ok: false; detail: string };

/**
 * Checks a fetched posting against the row that pointed at it, and shapes it
 * as a `gemini` job: the real title, place and JD, the row's company (or the
 * name companies.yaml already uses), Gemini's CTC only in notes.
 */
export function verifyFetched(row: GeminiRow, link: LinkInfo, fetched: { posting: JobPosting; company?: string }, configName?: string): Verified {
  const p = fetched.posting;
  if (!companyMatches(row.company, fetched.company, link.org)) {
    return { ok: false, detail: `the link is for ${fetched.company ?? link.org} (${p.title}), not ${row.company}` };
  }
  if (!titleMatches(row.role, p.title)) {
    return { ok: false, detail: `the link is "${p.title}" at ${p.location || "?"}; Gemini said "${row.role}"` };
  }
  return { ok: true, posting: { ...p, source: "gemini", company: configName ?? cleanCompany(row.company) } };
}

/** Gemini's CTC, kept only as an unverified remark in notes (never in ctc_* columns). */
export function geminiNote(row: GeminiRow): string {
  const parts = ["Added from Gemini's daily table."];
  if (row.ctc) parts.push(`Gemini's CTC estimate, unverified: ${row.ctc}.`);
  return parts.join(" ");
}

// ---------------------------------------------------------------- leads

export interface Lead {
  name: string;
  ats: PostingSite;
  token: string;
}

/**
 * Companies whose link is on an ATS board that config/companies.yaml doesn't
 * scan yet. Rows with a shared link are skipped (the link isn't theirs), and
 * so are boards whose name doesn't fit the company.
 */
export function findLeads(rows: ClassifiedRow[], known: { name: string; ats: string; token?: string }[]): Lead[] {
  const have = new Set(known.filter((k) => k.token).map((k) => `${k.ats}:${k.token!.toLowerCase()}`));
  const names = new Set(known.map((k) => normalizeCompany(k.name)));
  const leads = new Map<string, Lead>();
  for (const { row, link, reject } of rows) {
    if (link.kind !== "posting" || !link.site || !BOARD_SITES.has(link.site) || !link.org) continue;
    if (reject?.reason === "shared") continue;
    if (!companyMatches(row.company, undefined, link.org)) continue;
    const key = `${link.site}:${link.org.toLowerCase()}`;
    if (have.has(key) || names.has(normalizeCompany(row.company)) || leads.has(key)) continue;
    leads.set(key, { name: cleanCompany(row.company), ats: link.site, token: link.org });
  }
  return [...leads.values()];
}

/** A line to paste into config/companies.yaml. */
export function leadLine(l: Lead): string {
  const name = /[:,{}[\]#&*!|>'"%@`]/.test(l.name) ? JSON.stringify(l.name) : l.name;
  return `  - { name: ${name}, ats: ${l.ats}, token: ${l.token} }`;
}

/** Placeholders Gemini puts in the Company cell (a job site, a drive, "Confidential"); not worth looking up. */
const NOT_A_COMPANY = /^(instahyre|naukri|indeed|linkedin|foundit|cutshort|wellfound|weekday|confidential|stealth|various|multiple|n\/a)\b|verified drive|partner startup|\bhiring\b/i;

/** Companies with no usable board link (rejected rows), minus those already scanned or already leads. */
export function unlinkedCompanies(rows: ClassifiedRow[], known: { name: string }[], leads: Lead[]): string[] {
  const skip = new Set([...known.map((k) => normalizeCompany(k.name)), ...leads.map((l) => normalizeCompany(l.name))]);
  const out = new Map<string, string>();
  for (const { row, reject } of rows) {
    if (!reject) continue;
    const n = normalizeCompany(row.company);
    if (!n || skip.has(n) || out.has(n) || NOT_A_COMPANY.test(row.company)) continue;
    out.set(n, cleanCompany(row.company));
  }
  return [...out.values()];
}

// ---------------------------------------------------------------- report

export interface RowResult {
  row: GeminiRow;
  link: LinkInfo;
  outcome: "imported" | "rejected" | "duplicate" | "filtered";
  reason?: RejectReason;
  detail: string;
}

/** Counts per rejection reason (duplicates and filtered rows count under their outcome). */
export function reasonCounts(results: RowResult[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of results) {
    const k = r.outcome === "rejected" ? r.reason! : r.outcome;
    out[k] = (out[k] ?? 0) + 1;
  }
  return out;
}

export function formatReport(results: RowResult[], leads: Lead[], unlinked: string[]): string {
  const lines: string[] = [];
  const counts = reasonCounts(results);
  lines.push(`${results.length} row(s): ${Object.entries(counts).map(([k, v]) => `${k}=${v}`).join(" ") || "none"}`);
  for (const r of results) {
    const tag = r.outcome === "rejected" ? `rejected:${r.reason}` : r.outcome;
    lines.push(`  #${String(r.row.index).padStart(2)} ${tag.padEnd(20)} ${r.row.company} — ${r.row.role}: ${r.detail}`);
  }
  if (leads.length) lines.push("", "Companies on job boards the daily run doesn't scan yet (paste into config/companies.yaml):", ...leads.map(leadLine));
  if (unlinked.length) lines.push("", `Companies with no usable link (find their board with: npm run companies:resolve -- "<name>"): ${unlinked.join(", ")}`);
  return lines.join("\n");
}

/** The note for runs.errors: "gemini leads: ...". Empty when there is nothing to say. */
export function leadsNote(leads: Lead[], unlinked: string[]): string {
  const parts = [...leads.map((l) => `${l.name} (${l.ats}:${l.token})`)];
  if (unlinked.length) parts.push(`no board link: ${unlinked.join(", ")}`);
  return parts.length ? `gemini leads: ${parts.join("; ")}` : "";
}
