/**
 * npm run import:gemini -- --file <table.md> [--dry-run] [--classify-only]
 *
 * Gemini Task can't write to the Sheet, so it returns a markdown table of jobs.
 * This reads the table, rejects links that aren't one specific posting (search
 * pages, aggregator reposts, one link shared by several jobs), fetches the real
 * posting behind the rest from the company's own ATS, checks that company and
 * title match the row, and runs the survivors through the same filters, dedupe
 * and prerank as the daily run (source = gemini). Companies on ATS boards that
 * config/companies.yaml doesn't scan yet are printed as ready-to-paste lines.
 * Scoring happens in the next daily run.
 *
 * It fetches ATS postings, so run it on GitHub Actions (the dashboard's "Add
 * from Gemini" page does), not on your own PC. --classify-only touches
 * nothing (no network, no Sheet) and shows what the link check alone decides.
 * --dry-run fetches and reads the Sheet but writes nothing.
 */
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { loadCompanies, loadConfig } from "../lib/config";
import { appendFresh, countBySource, filterDedupeRank, groupDropReasons } from "../lib/discovery";
import { env, loadEnv } from "../lib/env";
import type { Exclusion } from "../lib/filters";
import { fetchLinkedPosting } from "../lib/gemini-fetch";
import type { BoardCache } from "../lib/gemini-fetch";
import {
  classifyRows, findLeads, formatReport, geminiNote, leadsNote, parseGeminiTable, reasonCounts, unlinkedCompanies, verifyFetched,
  type ClassifiedRow, type RowResult,
} from "../lib/gemini-import";
import { mapLimit, sleep } from "../lib/http";
import { importRunRow } from "../lib/import-run";
import { withPipelineLock } from "../lib/lock";
import { normalizeCompany } from "../lib/dedupe";
import { loadProfile } from "../lib/profile";
import { Sheet } from "../lib/sheets";
import type { Row } from "../lib/schema";
import type { JobPosting } from "../lib/sources/types";

const args = process.argv.slice(2);
const flag = (f: string) => args.includes(f);
const opt = (f: string) => {
  const i = args.indexOf(f);
  return i >= 0 ? args[i + 1] : undefined;
};

async function main() {
  loadEnv();
  const file = opt("--file");
  if (!file) throw new Error("usage: npm run import:gemini -- --file <table.md> [--dry-run] [--classify-only]");
  const dryRun = flag("--dry-run");
  const rows = parseGeminiTable(readFileSync(file, "utf8"));
  if (!rows.length) throw new Error("no table found: expected a markdown table with Role, Company and Link columns (or the same as CSV)");
  console.log(`${basename(file)}: ${rows.length} row(s) in the table.`);

  const companies = loadCompanies();
  const classified = classifyRows(rows);

  if (flag("--classify-only")) {
    const results: RowResult[] = classified.map((c) => ({
      row: c.row, link: c.link, outcome: c.reject ? "rejected" : "imported", reason: c.reject?.reason, detail: c.reject?.detail ?? `${c.link.reason}: the posting would be fetched`,
    }));
    const leads = findLeads(classified, companies);
    console.log(formatReport(results, leads, unlinkedCompanies(classified, companies, leads)));
    return;
  }

  const cfg = loadConfig();
  const profile = loadProfile();
  const sheetReady = Boolean(env("GOOGLE_SHEET_ID"));
  if (!sheetReady && !dryRun) throw new Error("GOOGLE_SHEET_ID is not set; a real import needs the Sheet (use --dry-run to preview without it)");
  const sheet = sheetReady ? new Sheet() : null;
  const [known, exclusions, runsTab] = sheet
    ? await Promise.all([
        sheet.read("jobs").then((t) => t.rows),
        sheet.read("exclusions").then((t) => t.rows.filter((r) => r.type && r.value) as unknown as Exclusion[]),
        sheet.read("runs"),
      ])
    : ([[], [], null] as [Row[], Exclusion[], null]);
  if (!sheet) console.log("No Sheet configured: dedupe against the Sheet and exclusions are skipped (dry run).");

  const started = new Date().toISOString();
  const results = new Map<number, RowResult>();
  const settle = (c: ClassifiedRow, r: Omit<RowResult, "row" | "link">) => results.set(c.row.index, { row: c.row, link: c.link, ...r });
  const reject = (c: ClassifiedRow, reason: NonNullable<ClassifiedRow["reject"]>["reason"], detail: string) => {
    c.reject = { reason, detail };
    settle(c, { outcome: "rejected", reason, detail });
  };
  for (const c of classified) if (c.reject) settle(c, { outcome: "rejected", reason: c.reject.reason, detail: c.reject.detail });

  // Fetch the real posting for every row that points at one.
  const candidates: ClassifiedRow[] = [];
  for (const c of classified) {
    if (c.reject) continue;
    const l = c.link;
    if (known.some((k) => k.source === l.site && k.source_job_id === l.id)) settle(c, { outcome: "duplicate", detail: `already in the Sheet from ${l.site}` });
    else candidates.push(c);
  }
  const cache: BoardCache = new Map();
  const postings: { c: ClassifiedRow; posting: JobPosting; note: string }[] = [];
  await mapLimit(candidates, 2, async (c) => {
    try {
      const fetched = await fetchLinkedPosting(c.link, c.row.link, undefined, cache);
      const configName = companies.find((k) => k.ats === c.link.site && k.token?.toLowerCase() === c.link.org?.toLowerCase())?.name;
      const v = verifyFetched(c.row, c.link, fetched, configName);
      if (v.ok) postings.push({ c, posting: v.posting, note: geminiNote(c.row) });
      else reject(c, "mismatch", v.detail);
    } catch (e: any) {
      reject(c, "fetch_failed", String(e?.message ?? e));
    }
    await sleep(300);
  });

  // The daily run's own filters, dedupe and prerank.
  const tail = filterDedupeRank(postings.map((p) => p.posting), { cfg, exclusions, known, profile });
  const freshIds = new Set(tail.fresh.map((f) => f.source_job_id));
  const droppedBy = new Map((tail.dropped as unknown as { job: JobPosting; reason: string }[]).map((d) => [d.job.source_job_id, d.reason]));
  const noteBy = new Map(postings.map((p) => [p.posting.source_job_id, p.note]));
  const taken = new Set<string>();
  for (const { c, posting } of [...postings].sort((a, b) => a.c.row.index - b.c.row.index)) {
    const key = posting.source_job_id;
    const title = `${posting.title} (${posting.location || "no location"})`;
    if (droppedBy.has(key)) settle(c, { outcome: "filtered", detail: `${title}: ${droppedBy.get(key)}` });
    else if (freshIds.has(key) && !taken.has(key)) {
      taken.add(key);
      settle(c, { outcome: "imported", detail: title });
    } else settle(c, { outcome: "duplicate", detail: `${title}: already in the Sheet or earlier in this table` });
  }
  const fresh = tail.fresh.map((f) => ({ ...f, notes: noteBy.get(f.source_job_id) }));

  const ordered = [...results.values()].sort((a, b) => a.row.index - b.row.index);
  const imported = new Set(ordered.filter((r) => r.outcome === "imported").map((r) => normalizeCompany(r.row.company)));
  const leads = findLeads(classified, companies);
  const unlinked = unlinkedCompanies(classified, [...companies, ...[...imported].map((name) => ({ name }))], leads);
  console.log(formatReport(ordered, leads, unlinked));
  console.log("Dropped by filters:", groupDropReasons(tail.dropped));
  for (const j of fresh) console.log(`  ${String(j.prerank).padStart(4)}  ${j.company} — ${j.title} (${j.location})`);

  if (dryRun) {
    console.log("Dry run: the Sheet was not changed.");
    return;
  }
  await appendFresh(sheet!, fresh, "gemini");
  if (runsTab && runsTab.headers.includes("source_calls")) {
    const runId = `import_gemini_${started.replace(/[-:T]/g, "").slice(0, 14)}`;
    const counts = reasonCounts(ordered);
    const stats = {
      fetched: rows.length, by_source: countBySource(fresh).text, passed_filters: tail.kept.length, new_jobs: fresh.length,
      duplicates: counts.duplicate ?? 0, scored: 0, closed: 0, govt_new: 0, govt_checked: 0,
    };
    const rejected = Object.entries(counts).filter(([k]) => !["imported", "duplicate", "filtered"].includes(k)).map(([k, v]) => `${k}=${v}`).join(" ");
    await sheet!.append("runs", [
      importRunRow({
        runId, started, finished: new Date().toISOString(), foundBy: env("FOUND_BY") ?? "pipeline", source: "gemini", calls: 0, stats,
        label: `import:gemini ${basename(file)}`, errors: [`rejected: ${rejected || "none"}${counts.filtered ? ` filtered=${counts.filtered}` : ""}`, leadsNote(leads, unlinked)].filter(Boolean),
      }),
    ]);
  }
  console.log(`Added ${fresh.length} job(s) from Gemini's table. The next daily run scores them.`);
}

withPipelineLock("import-gemini", main).catch((e) => {
  console.error(e.message ?? e);
  process.exit(1);
});
