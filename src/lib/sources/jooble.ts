/**
 * Jooble REST API (https://jooble.org/api/about): POST https://jooble.org/api/<key>
 * with { keywords, location, page }. Free key on request.
 *
 * The response shape (a real one is in
 * test/fixtures/jooble.json): { totalCount, jobs: [{ title, location, snippet,
 * salary, source, type, link, company, updated, id }] }. `link` is a jooble.org
 * redirect with tracking parameters; `id` is a number too big for a double, but
 * stable. Jooble returns a short snippet (with <b> and &nbsp;) only, so jobs are
 * jd_quality "snippet". Without JOOBLE_API_KEY the source is skipped, no requests.
 */
import { env } from "../env";
import { htmlToText, isoDate, normalizeSpace } from "../text";
import { inferRemote } from "./ats";
import { isStopError, type Source } from "./framework";
import type { JobPosting } from "./types";

interface JoobleJob {
  id?: number | string;
  title?: string;
  location?: string;
  snippet?: string;
  salary?: string;
  source?: string;
  type?: string;
  link?: string;
  company?: string;
  updated?: string;
}

export function parseJooble(data: { jobs?: JoobleJob[] }): JobPosting[] {
  const out: JobPosting[] = [];
  for (const j of data.jobs ?? []) {
    const title = normalizeSpace(htmlToText(j.title ?? ""));
    if (!title || !j.link) continue;
    const location = normalizeSpace(j.location ?? "");
    out.push({
      source: "jooble",
      source_job_id: String(j.id ?? j.link),
      company: normalizeSpace(j.company ?? "") || "Unknown",
      title,
      location,
      remote: inferRemote(null, location, title),
      url: j.link,
      apply_url: j.link,
      // "2026-11-03T00:00:00.0000000": no zone, so take the day as written.
      posted_date: /^\d{4}-\d\d-\d\d/.test(j.updated ?? "") ? j.updated!.slice(0, 10) : isoDate(j.updated),
      deadline: "",
      salary: normalizeSpace(j.salary ?? ""),
      jd_text: htmlToText(j.snippet ?? ""),
      jd_quality: "snippet",
    });
  }
  return out;
}

export const joobleSource: Source = {
  name: "jooble",
  async run(ctx) {
    const key = env("JOOBLE_API_KEY");
    if (!key) return { jobs: [], errors: ["jooble: skipped (JOOBLE_API_KEY not set)"], calls: 0 };
    const errors: string[] = [];
    let first = true;
    // Jooble's "Remote" means remote in the US: 47 of its first 58 rows were
    // US-only jobs that then passed as region-less remote ones.
    const locations = ctx.locations.filter((l) => !/^\s*remote\s*$/i.test(l));
    for (const keywords of ctx.terms) {
      for (const location of locations) {
        for (let page = 1; page <= ctx.cfg.max_pages; page++) {
          if (ctx.expired()) return { jobs: [], errors, calls: 0 };
          if (!first) await ctx.pause();
          first = false;
          try {
            const text = await ctx.http.text(`https://jooble.org/api/${encodeURIComponent(key)}`, { method: "POST", body: { keywords, location, page: String(page) } });
            const jobs = parseJooble(JSON.parse(text));
            ctx.keep(jobs);
            if (!jobs.length) break;
          } catch (e: any) {
            if (isStopError(e, ctx)) throw e;
            // The key is in the URL: keep it out of the logs and the runs tab.
            errors.push(`jooble "${keywords}" in ${location}: ${String(e.message).replaceAll(key, "<key>")}`);
            break;
          }
        }
      }
    }
    return { jobs: [], errors, calls: 0 };
  },
};
