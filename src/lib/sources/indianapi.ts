/**
 * indianapi.in jobs API: GET https://jobs.indianapi.in/jobs?limit=N with the key in
 * `X-Api-Key` (docs: indianapi.in/documentation/jobs-api; a real
 * response is in test/fixtures/indianapi-jobs.json). The free plan allows
 * 10 requests a month, so the source sends ONE request per run, runs on the days set in
 * config.yaml and is capped by `monthly_cap` (counted from the runs tab; see
 * schedule.ts).
 *
 * What the real response showed:
 * - A JSON array, newest first, mostly fresher and entry-level postings from big
 *   employers' careers sites. The docs don't confirm `title`/`location` filters, and the
 *   one test call (title=AI engineer) returned unrelated jobs, so none are sent:
 *   `applyFilters` does the filtering.
 * - `id` is the position in the response (1..N), NOT a stable id. `apply_link` is the id.
 * - `title` is SEO text ("Hp 2026 hiring fresher for financial analyst | bengaluru");
 *   the real title is `job_title`. `company` carries the same junk ("Hp   2026").
 * - `experience` is "Fresher - 2 Years" or "2 - 5 Years" (the lower end goes to min_years).
 */
import { env } from "../env";
import { htmlToText, isoDate, normalizeSpace } from "../text";
import { inferRemote } from "./ats";
import type { Source } from "./framework";
import type { JobPosting } from "./types";

const ENDPOINT = "https://jobs.indianapi.in/jobs";
/** Listings per request. The docs say only "number of listings"; one request a run, so ask for a lot. */
export const LIMIT = 50;

type Item = Record<string, unknown>;
const field = (o: Item, ...names: string[]): string => {
  for (const n of names) {
    const v = o[n];
    if (typeof v === "string" && v.trim()) return v.trim();
    if (typeof v === "number") return String(v);
  }
  return "";
};

/** "Hp   2026" -> "Hp": the API appends the year to the company name. */
export function cleanCompany(raw: string): string {
  return normalizeSpace(htmlToText(raw)).replace(/\s+20\d\d$/, "");
}

/** "Fresher - 2 Years" -> 0, "2 - 5 Years" -> 2, "Fresher" -> 0, unreadable -> undefined. */
export function minYears(experience: string): number | undefined {
  const e = experience.toLowerCase();
  const m = e.match(/(\d+)\s*(?:-|to)\s*\d+/) ?? e.match(/(\d+)\s*\+?\s*(?:years?|yrs?)/);
  if (m && !/^\s*fresher/.test(e)) return Number(m[1]);
  return /fresher|entry/.test(e) ? 0 : undefined;
}

export function parseIndianApi(data: unknown): JobPosting[] {
  const d = data as Item | Item[] | null;
  const items: Item[] = Array.isArray(d) ? d : ((d?.jobs ?? d?.data ?? d?.results) as Item[] | undefined) ?? [];
  if (!Array.isArray(items)) throw new Error("unexpected response shape (no job list)");
  const out: JobPosting[] = [];
  for (const j of items) {
    const title = normalizeSpace(htmlToText(field(j, "job_title", "jobTitle", "title", "role", "name")));
    const url = field(j, "apply_link", "applyLink", "apply_url", "url", "job_url", "link");
    if (!title || !url) continue;
    const location = normalizeSpace(htmlToText(field(j, "location", "job_location", "city")));
    const experience = field(j, "experience");
    const parts = [
      field(j, "about_company") && `About the company: ${htmlToText(field(j, "about_company"))}`,
      htmlToText(field(j, "job_description", "description", "snippet", "summary")),
      field(j, "role_and_responsibility") && `Role and responsibilities: ${htmlToText(field(j, "role_and_responsibility"))}`,
      field(j, "education_and_skills") && `Education and skills: ${htmlToText(field(j, "education_and_skills"))}`,
      experience && `Experience: ${experience}`,
    ].filter(Boolean) as string[];
    const description = parts.join("\n\n");
    const posted = field(j, "posted_date", "posted_at", "date_posted", "created_at");
    const years = minYears(experience);
    const job: JobPosting = {
      source: "indianapi",
      source_job_id: url, // `id` is just the position in this response
      company: cleanCompany(field(j, "company", "company_name", "employer")) || "Unknown",
      title,
      location,
      remote: inferRemote(null, location, title),
      url,
      apply_url: url,
      // "2026-11-05T02:42:00" has no zone: take the day as written.
      posted_date: /^\d{4}-\d\d-\d\d/.test(posted) ? posted.slice(0, 10) : isoDate(posted),
      deadline: "",
      salary: normalizeSpace(field(j, "salary", "salary_range", "ctc")),
      jd_text: description,
      jd_quality: description.length > 800 ? "full" : "snippet",
    };
    if (years !== undefined) job.min_years = years;
    out.push(job);
  }
  if (items.length && !out.length) throw new Error(`${items.length} item(s) but none with a title and apply link: response format differs from the documented one`);
  return out;
}

export const indianApiSource: Source = {
  name: "indianapi",
  async run(ctx) {
    const key = env("INDIANAPI_KEY");
    if (!key) return { jobs: [], errors: ["indianapi: skipped (INDIANAPI_KEY not set)"], calls: 0 };
    // One request per run. Quota is the limit here, not time. ctx.http never retries a capped source.
    const text = await ctx.http.text(`${ENDPOINT}?limit=${LIMIT}`, { headers: { "X-Api-Key": key } });
    ctx.keep(parseIndianApi(JSON.parse(text)));
    return { jobs: [], errors: [], calls: 0 };
  },
};
