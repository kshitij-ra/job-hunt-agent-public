/**
 * Adzuna search API (has an India endpoint: country "in").
 * Adzuna only returns a SHORT description, so these jobs are marked
 * jd_quality=snippet and their scores are lower-confidence.
 */
import { env } from "../env";
import { htmlToText, isoDate, normalizeSpace } from "../text";
import { inferRemote } from "./ats";
import { isStopError, type Source } from "./framework";
import type { JobPosting } from "./types";

interface AdzunaJob {
  id: string;
  title: string;
  description: string;
  redirect_url: string;
  created?: string;
  company?: { display_name?: string };
  location?: { display_name?: string };
  salary_min?: number;
  salary_max?: number;
  salary_is_predicted?: string | number;
}

export function parseAdzuna(data: { results: AdzunaJob[] }): JobPosting[] {
  return (data.results ?? []).map((j) => {
    const location = normalizeSpace(j.location?.display_name ?? "");
    const predicted = String(j.salary_is_predicted) === "1";
    const salary =
      j.salary_min || j.salary_max
        ? `INR ${j.salary_min ?? "?"}-${j.salary_max ?? "?"} per year${predicted ? " (Adzuna estimate)" : ""}`
        : "";
    return {
      source: "adzuna",
      source_job_id: String(j.id),
      company: normalizeSpace(j.company?.display_name ?? "Unknown"),
      title: normalizeSpace(htmlToText(j.title)),
      location,
      remote: inferRemote(null, location, j.title),
      url: j.redirect_url,
      apply_url: j.redirect_url,
      posted_date: isoDate(j.created),
      deadline: "",
      salary,
      jd_text: htmlToText(j.description ?? ""),
      jd_quality: "snippet",
    };
  });
}

/** Uses Adzuna's own queries (config `adzuna:`), not search.terms, so its results stay as before. */
export const adzunaSource: Source = {
  name: "adzuna",
  async run(ctx) {
    const cfg = ctx.config.adzuna;
    const appId = env("ADZUNA_APP_ID");
    const appKey = env("ADZUNA_APP_KEY");
    if (!appId || !appKey) return { jobs: [], errors: ["adzuna: skipped (ADZUNA_APP_ID/ADZUNA_APP_KEY not set)"], calls: 0 };
    const errors: string[] = [];
    let first = true;
    for (const what of cfg.queries) {
      for (let page = 1; page <= ctx.cfg.max_pages; page++) {
        if (ctx.expired()) return { jobs: [], errors, calls: 0 };
        if (!first) await ctx.pause(); // Adzuna's free tier is rate-limited
        first = false;
        const params = new URLSearchParams({
          app_id: appId,
          app_key: appKey,
          what,
          results_per_page: String(cfg.results_per_query),
          max_days_old: String(cfg.max_days_old),
          "content-type": "application/json",
        });
        if (cfg.where) params.set("where", cfg.where);
        try {
          const data = await ctx.http.json<{ results: AdzunaJob[] }>(`https://api.adzuna.com/v1/api/jobs/${cfg.country}/search/${page}?${params}`);
          const jobs = parseAdzuna(data);
          ctx.keep(jobs);
          if (jobs.length < cfg.results_per_query) break; // last page
        } catch (e: any) {
          if (isStopError(e, ctx)) throw e;
          errors.push(`adzuna "${what}": ${e.message}`);
          break;
        }
      }
    }
    // Jobs went to ctx.keep page by page; calls are counted by ctx.http.
    return { jobs: [], errors, calls: 0 };
  },
};
