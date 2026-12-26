/**
 * The government-jobs step of a pipeline run (npm run govt, and part of
 * npm run daily):
 *   1. discover  listings (titles + links) → headline filter → new rows
 *   2. check     official notice → LLM extraction → eligibility in code
 *   3. sweep     deadlines passed → missed
 *   4. kits      application kits for shortlisted notices
 */
import { createHash } from "node:crypto";
import { loadGovtSources, type Config } from "../config";
import { normalizeCompany } from "../dedupe";
import type { Exclusion } from "../filters";
import { BlockedError, fetchText, sleep } from "../http";
import { isLlmUnavailable, type LLM } from "../llm";
import type { Profile } from "../profile";
import { GOVT_STATUSES, JD_MAX_CHARS, type Row } from "../schema";
import type { Sheet } from "../sheets";
import { robotsAllows } from "../sources/careers-page";
import { containsTerm } from "../text";
import { checkNotice, reasonsText, type NoticeResult } from "./eligibility";
import { extractNotice, NoticeSchema, type Notice } from "./extract";
import { writeKit } from "./kit";
import type { GovtProfile } from "./profile";
import { describeFetchError, fetchFreeJobAlert, fetchOfficialDoc, fetchOfficialPages, isFreeJobAlert, isKnownListing, parseListingPage, rankListing, type Listing } from "./sources";
import { hostOf, knownNotice, mirrorPdf, prefilter, prefilterSummary } from "./freejobalert";

/** Statuses the pipeline may change; everything else is yours or the apply agent's. */
export const GOVT_PIPELINE_STATUSES: readonly string[] = ["new", "shortlisted", ""];
const AGGREGATOR_MARK = "[AGGREGATOR SUMMARY — NOT THE OFFICIAL NOTICE]";
/** The pipeline writes `notes` only while it is empty or holds one of its own notes (never yours). */
const ownNote = (row: Row) => !row.notes || /^(official notice not found|notice read from a copy)/.test(row.notes);

export const govtId = (key: string) => "g_" + createHash("sha1").update(key.trim().toLowerCase()).digest("hex").slice(0, 10);
const today = () => new Date().toISOString().slice(0, 10);

export interface GovtPassOptions {
  /** Pause between FreeJobAlert pages (tests pass a no-op). Default: sleep(ms). */
  pause?: (ms: number) => Promise<void>;
  discover?: boolean;
  check?: boolean;
  kits?: boolean;
  ids?: string[];
  /** Re-compute eligibility from stored extractions (after profile edits); no fetches, no LLM. */
  recheckOnly?: boolean;
  maxChecks?: number;
  maxListings?: number;
  actor: string;
  log?: (m: string) => void;
}

export interface GovtPassResult {
  added: number;
  checked: number;
  kits: number;
  errors: string[];
}

/** The govt_jobs values derived from an extraction + eligibility result. Shared with the dashboard's re-check. */
export function noticeValues(row: Row, notice: Notice, r: NoticeResult, cfg: Config["govt"], exclusions: Exclusion[]): Row {
  const best = notice.posts.find((p) => p.post_name === r.best?.post) ?? notice.posts[0];
  const v: Row = {
    organization: notice.organization,
    advt_no: notice.advt_no,
    post_names: notice.posts.map((p) => p.post_name).join("; ").slice(0, 1000),
    level: notice.level,
    state: notice.state,
    role_category: notice.role_category,
    vacancies: String(notice.posts.reduce((s, p) => s + (p.vacancies ?? 0), 0) || ""),
    relevance: String(Math.max(0, Math.min(100, Math.round(notice.relevance)))),
    eligibility: r.verdict,
    eligibility_reasons: reasonsText(r).slice(0, 5000),
    eligible_posts: r.posts.filter((p) => p.verdict !== "no").map((p) => `${p.post} (${p.verdict})`).join("; ").slice(0, 1000),
    age_on_cutoff: r.best?.ageOnCutoff ?? "",
    qualification_summary: best?.education.text.slice(0, 500) ?? "",
    exam_required: best?.exam.name ? `${best.exam.name} ${best.exam.years.join("/")} ${best.exam.papers.join("/")}`.trim() : "",
    application_start: notice.dates.application_start,
    application_end: notice.dates.application_end,
    fee_last_date: notice.dates.fee_last_date,
    exam_date: notice.dates.exam_date,
    fee_for_me: r.feeForMe,
    pay: best?.pay ?? "",
    application_mode: notice.application_mode,
    apply_url: row.apply_url || notice.apply_url,
  };
  if (GOVT_PIPELINE_STATUSES.includes(row.status)) {
    const excludedOrg = exclusions.find((e) => e.type === "company" && normalizeCompany(e.value) === normalizeCompany(notice.organization));
    const firstNo = r.best?.checks.find((c) => c.verdict === "no");
    if (excludedOrg) Object.assign(v, { status: "excluded", excluded_reason: `excluded organization: ${excludedOrg.value}` });
    else if (r.closed) Object.assign(v, { status: "missed", excluded_reason: `application closed on ${notice.dates.application_end}` });
    else if (r.verdict === "no") Object.assign(v, { status: "excluded", excluded_reason: `not eligible: ${firstNo ? `${firstNo.criterion} — ${firstNo.detail}` : "see reasons"}`.slice(0, 500) });
    else if (r.verdict === "yes" && Number(v.relevance) >= cfg.shortlist_min_relevance) Object.assign(v, { status: "shortlisted", excluded_reason: "" });
    else Object.assign(v, { status: "new", excluded_reason: "" });
  }
  return v;
}

export function parseExtraction(json: string): Notice | null {
  if (!json) return null;
  try {
    return NoticeSchema.parse(JSON.parse(json));
  } catch {
    return null;
  }
}

export async function govtPass(o: { sheet: Sheet; cfg: Config; profile: Profile; govt: GovtProfile; llm: LLM | null; exclusions: Exclusion[]; opts: GovtPassOptions }): Promise<GovtPassResult> {
  const { sheet, cfg, profile, govt, opts } = o;
  const g = cfg.govt;
  const log = opts.log ?? ((m: string) => console.log(`  ${m}`));
  const pause = opts.pause ?? (async (ms: number) => {
    await sleep(ms);
  });
  const errors: string[] = [];
  const res: GovtPassResult = { added: 0, checked: 0, kits: 0, errors };
  const rows: Row[] = (await sheet.read("govt_jobs")).rows;
  const docs = new Map<string, Row>((await sheet.read("govt_docs")).rows.map((d) => [d.id, d]));
  const history: Row[] = [];
  const now = () => new Date().toISOString();
  const keywordEx = o.exclusions.filter((e) => e.type === "keyword" || e.type === "title").map((e) => e.value);

  const update = async (row: Row, values: Row) => {
    if (values.status && values.status !== row.status) history.push({ ts: now(), job_id: row.id, actor: opts.actor, field: "status", old: row.status, new: values.status });
    await sheet.updateByKey("govt_jobs", [{ key: row.id, values: { ...values, last_updated: now() } }]);
    Object.assign(row, values);
  };
  const saveDoc = async (id: string, values: Row) => {
    if (docs.has(id)) await sheet.updateByKey("govt_docs", [{ key: id, values }]);
    else await sheet.append("govt_docs", [{ id, ...values }]);
    docs.set(id, { id, ...(docs.get(id) ?? {}), ...values });
  };

  // ---------------------------------------------------------------- 1. discover
  if (opts.discover !== false && !opts.recheckOnly && (g.sources.official || g.sources.freejobalert)) {
    const listings: Listing[] = [];
    const official = g.sources.official ? loadGovtSources() : [];
    if (official.length) {
      const r = await fetchOfficialPages(official);
      listings.push(...r.listings);
      errors.push(...r.errors);
    }
    // FreeJobAlert as an index: its list pages, pre-filtered (conservatively) before any
    // detail page is opened; dropped rows are logged so you can audit them.
    let fjaBlocked = "";
    if (g.sources.freejobalert && g.freejobalert_pages.length) {
      const r = await fetchFreeJobAlert(g.freejobalert_pages, undefined, () => pause(2000 + Math.random() * 2000));
      errors.push(...r.errors);
      if (r.blocked) fjaBlocked = "blocked";
      const pre = prefilter(r.rows, today());
      const note = prefilterSummary(pre.dropped);
      if (note) {
        errors.push(note);
        log(note);
      }
      for (const row of pre.keep) {
        listings.push({ title: `${row.board} – ${row.post}`, url: row.url, published: row.posted, source: "freejobalert", organization: row.board, advt_no: row.advt_no });
      }
    }
    const knownNotices = new Set(rows.flatMap((r) => [r.notification_url, r.listing_url]).filter(Boolean));
    const candidates = listings
      .map((l) => ({ ...l, ...rankListing(l.title, g, l.source) }))
      .filter(
        (l) =>
          l.rank > 0 &&
          !knownNotices.has(l.url) &&
          !keywordEx.some((k) => containsTerm(l.title, k)) &&
          !isKnownListing(l, rows) &&
          // Same advertisement number from the same organisation, found by another source.
          !(l.source === "freejobalert" && knownNotice({ url: l.url, advt_no: l.advt_no ?? "", board: l.organization ?? "" }, rows)),
      )
      .sort((a, b) => b.rank - a.rank || b.published.localeCompare(a.published))
      .slice(0, opts.maxListings ?? g.max_listings_per_run);
    log(`Govt: ${listings.length} listings from ${official.length} official page(s)${g.sources.freejobalert ? " + FreeJobAlert" : ""}; ${candidates.length} new to add.`);
    const fresh: Row[] = [];
    const base = (l: Listing): Row => ({
      title: l.title, source: l.source, listing_url: l.url, doc_status: "pending", doc_attempts: "0", status: "new",
      found_by: opts.actor === "pipeline" ? "pipeline" : "manual", date_found: today(), last_updated: now(),
    });
    // FreeJobAlert detail pages: browser User-Agent, block detection (a block ends them for this
    // run, CONTRIBUTING.md rule 5), robots.txt read once per site, and 2-4 s between pages.
    const robots = new Map<string, Promise<boolean>>();
    const allowed = (url: string, browserUA: boolean) => {
      const origin = new URL(url).origin;
      if (!robots.has(origin)) robots.set(origin, robotsAllows(url, { browserUA }));
      return robots.get(origin)!;
    };
    for (const l of candidates) {
      try {
        if (l.source !== "official" && fjaBlocked) continue;
        if (l.source === "official") {
          // The link on the organization's page IS the notice (a PDF or a notice page).
          const id = govtId(l.url);
          if (rows.some((r) => r.id === id) || fresh.some((r) => r.id === id)) continue;
          const src = official.find((s) => s.name === l.organization);
          fresh.push({ ...base(l), id, organization: l.organization ?? "", level: src?.level ?? "", notification_url: l.url, apply_url: l.apply_url ?? "", official_url: src?.url ?? "" });
          knownNotices.add(l.url);
          continue;
        }
        // The detail page is read ONLY for the official links; its own text is never stored or read as the notice.
        const browserUA = isFreeJobAlert(l.url);
        if (!(await allowed(l.url, browserUA))) continue;
        const html = await fetchText(l.url, { timeoutMs: 20_000, browserUA, detectBlocks: browserUA, retries: browserUA ? 0 : undefined });
        const links = parseListingPage(html);
        const mirror = mirrorPdf(html);
        await pause(browserUA ? 2000 + Math.random() * 2000 : 1000); // polite: paced detail pages
        if (links.notification_url && knownNotices.has(links.notification_url)) continue;
        const id = govtId(links.notification_url || l.url);
        if (rows.some((r) => r.id === id) || fresh.some((r) => r.id === id)) continue;
        const found = !!links.notification_url || !!mirror;
        fresh.push({
          ...base(l), id, organization: l.organization ?? "", advt_no: l.advt_no ?? "", level: "",
          notification_url: links.notification_url, apply_url: links.apply_url, official_url: links.official_url,
          ...(found ? {} : { doc_status: "no_link", notes: "official notice not found (no official notification link on the FreeJobAlert page)" }),
        });
        if (mirror) await saveDoc(id, { doc_text: "", extraction_json: "", mirror_url: mirror });
        if (links.notification_url) knownNotices.add(links.notification_url);
      } catch (e: any) {
        if (e instanceof BlockedError) {
          fjaBlocked = e.reason;
          errors.push(`govt listing ${new URL(l.url).hostname}: blocked today (${e.reason}); skipped its other listings`);
          continue;
        }
        errors.push(`govt listing ${l.url}: ${describeFetchError(e)}`);
      }
    }
    if (fresh.length) {
      await sheet.append("govt_jobs", fresh);
      rows.push(...fresh);
      res.added = fresh.length;
    }
    log(`Govt: ${fresh.length} new notice(s) added.`);
  }

  // ---------------------------------------------------------------- 2. check
  if (opts.check !== false && (o.llm || opts.recheckOnly)) {
    const retryable = (r: Row) => r.doc_status === "pending" || ((r.doc_status === "unreachable" || r.doc_status === "no_link") && Number(r.doc_attempts || 0) < g.max_doc_attempts && !!r.notification_url);
    const targets = opts.ids?.length
      ? rows.filter((r) => opts.ids!.includes(r.id))
      : opts.recheckOnly
        ? rows.filter((r) => docs.get(r.id)?.extraction_json)
        : rows
            .filter((r) => GOVT_PIPELINE_STATUSES.includes(r.status) && retryable(r))
            .map((r) => ({ r, rank: rankListing(r.title, g, r.source).rank }))
            .sort((a, b) => b.rank - a.rank || b.r.date_found.localeCompare(a.r.date_found))
            .slice(0, opts.maxChecks ?? g.max_checks_per_run)
            .map((x) => x.r);
    for (const row of targets) {
      try {
        const stored = docs.get(row.id);
        let notice = parseExtraction(stored?.extraction_json ?? "");
        let docText = stored?.doc_text ?? "";
        const values: Row = {};
        if (!opts.recheckOnly || !notice) {
          if (!o.llm) throw new Error("no LLM configured");
          let source: "official" | "aggregator" = "aggregator";
          let pdf: Buffer | undefined;
          values.doc_attempts = String(Number(row.doc_attempts || 0) + 1);
          // FreeJobAlert rows: the official PDF as mirrored on FreeJobAlert/a CDN, read only when the
          // official site won't connect (or no official link was given), and labelled "verify on <domain>".
          const mirror = row.source === "freejobalert" ? (stored?.mirror_url ?? "") : "";
          const readMirror = async () => {
            const doc = await fetchOfficialDoc(mirror, 0, { browserUA: isFreeJobAlert(mirror) });
            source = "official";
            docText = doc.text;
            if (doc.scanned) pdf = doc.pdf;
            values.doc_status = "mirror";
            const domain = hostOf(row.notification_url || row.official_url || row.apply_url) || "the official website";
            if (ownNote(row)) values.notes = `notice read from a copy (${hostOf(mirror)}) because the official site didn't connect or wasn't linked; verify on ${domain}`;
          };
          if (row.notification_url) {
            try {
              const doc = await fetchOfficialDoc(row.notification_url);
              source = "official";
              docText = doc.text;
              if (doc.scanned) pdf = doc.pdf;
              values.doc_status = doc.scanned ? "scanned" : "fetched";
            } catch (e) {
              log(`  official notice unreachable (${describeFetchError(e)}): ${row.notification_url}`);
              if (mirror) {
                try {
                  await readMirror();
                } catch (e2) {
                  log(`  mirrored notice unreachable too (${describeFetchError(e2)}): ${mirror}`);
                }
              }
              if (source === "official") {
                // read from the mirror above
              } else if (stored?.doc_text && !stored.doc_text.startsWith(AGGREGATOR_MARK)) {
                // Official text from an earlier run: re-read that instead.
                source = "official";
                values.doc_status = row.doc_status;
              } else {
                values.doc_status = "unreachable";
                // Already extracted from the summary on an earlier run: wait for the official notice.
                if (notice && row.doc_status === "unreachable") {
                  await update(row, values);
                  continue;
                }
              }
            }
          } else if (mirror) {
            try {
              await readMirror();
            } catch (e) {
              log(`  mirrored notice unreachable (${describeFetchError(e)}): ${mirror}`);
              values.doc_status = "no_link";
            }
          } else values.doc_status = "no_link";
          // FreeJobAlert's own text is never the notice: without an official document, wait.
          if (row.source === "freejobalert" && source !== "official") {
            if (values.doc_status === "no_link" && ownNote(row)) values.notes = "official notice not found";
            await update(row, values);
            continue;
          }
          if (!docText.replace(AGGREGATOR_MARK, "").trim() && !pdf) {
            // Nothing to read yet (no summary to fall back on): try again next run.
            await update(row, values);
            continue;
          }
          const ex = await extractNotice(o.llm, { text: docText.replace(AGGREGATOR_MARK, ""), title: row.title, officialUrl: row.notification_url, profile, cfg, source, pdf });
          notice = ex.notice;
          values.checked_by = ex.model;
          const json = JSON.stringify(notice);
          await saveDoc(row.id, { doc_text: docText.slice(0, JD_MAX_CHARS), extraction_json: json.length < 49_000 ? json : "" });
        }
        // A mirrored copy is the official document too: its quotes are checked against it.
        const officialText = ["fetched", "mirror"].includes(values.doc_status ?? row.doc_status);
        const result = checkNotice(notice, govt, profile, officialText ? docText : "", { haveOfficialText: officialText, today: today() });
        // Same notice found under another listing (same organization + advertisement number)?
        const dup = notice.advt_no && rows.find((r) => r.id !== row.id && r.advt_no && r.advt_no === notice!.advt_no && normalizeCompany(r.organization) === normalizeCompany(notice!.organization));
        Object.assign(values, noticeValues(row, notice, result, g, o.exclusions));
        if (dup && GOVT_PIPELINE_STATUSES.includes(row.status)) Object.assign(values, { status: "excluded", excluded_reason: `duplicate of ${dup.id}` });
        await update(row, values);
        res.checked++;
        log(`  ${result.verdict.padEnd(5)} rel ${values.relevance.padStart(3)}  ${values.status ?? row.status}  ${notice.organization} — ${(values.post_names || "").slice(0, 60)}`);
      } catch (e: any) {
        errors.push(`govt check ${row.id} (${row.title.slice(0, 60)}): ${String(e.message).split("\n")[0]}`);
        if (isLlmUnavailable(e)) break; // usage limit or login: the rest wait for the next run
      }
    }
  }

  // ---------------------------------------------------------------- 3. deadlines
  for (const row of rows) {
    if (["new", "shortlisted"].includes(row.status) && /^\d{4}-\d{2}-\d{2}$/.test(row.application_end) && row.application_end < today()) {
      await update(row, { status: "missed", excluded_reason: `application closed on ${row.application_end}` });
    }
  }

  // ---------------------------------------------------------------- 4. kits
  if (opts.kits !== false && !opts.recheckOnly) {
    const want = rows.filter((r) => ["shortlisted", "ready_to_apply"].includes(r.status) && !r.kit_link && r.eligibility !== "no" && docs.get(r.id)?.extraction_json).slice(0, g.kits_per_run);
    for (const row of want) {
      try {
        const d = docs.get(row.id)!;
        const link = await writeKit(row, parseExtraction(d.extraction_json)!, govt, profile, d.doc_text, today());
        await update(row, { kit_link: link });
        res.kits++;
      } catch (e: any) {
        errors.push(`govt kit ${row.id}: ${e.message}`);
      }
    }
  }
  if (history.length) await sheet.append("history", history);
  return res;
}

export const isGovtStatus = (s: string) => (GOVT_STATUSES as readonly string[]).includes(s);
