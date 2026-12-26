/**
 * Fetches the one real posting behind a Gemini row's link (the network part of
 * the Gemini import; the rules are in gemini-import.ts). Uses the same parsers
 * as the daily run's board fetchers, so an imported job looks like a fetched one.
 *
 * Greenhouse and Lever have a single-posting endpoint. Ashby and Workable
 * only list a whole board (with descriptions, in one request), so the board is
 * fetched once and cached for the run. SmartRecruiters has a detail endpoint.
 * Recruitee lists a board with descriptions; Breezy lists one without, so the
 * posting's own page is read for its JSON-LD description.
 * Any other link that looks like a job page on a company's own site is read
 * for schema.org JobPosting JSON-LD (robots.txt respected), like careers_page.
 */
import type { Company } from "./config";
import { fetchJson, fetchText, HttpError } from "./http";
import type { LinkInfo } from "./gemini-import";
import { breezyDescription, parseAshby, parseBreezy, parseGreenhouse, parseLever, parseRecruitee, parseSmartRecruiters, parseWorkable } from "./sources/ats";
import { extractJobPostings, parseJobPosting, robotsAllows } from "./sources/careers-page";
import type { JobPosting } from "./sources/types";

export interface FetchDeps {
  json: <T>(url: string) => Promise<T>;
  text: (url: string) => Promise<string>;
  robots: (url: string) => Promise<boolean>;
}

export const realDeps: FetchDeps = {
  json: (url) => fetchJson(url, { timeoutMs: 60_000 }),
  text: (url) => fetchText(url, { headers: { accept: "text/html" } }),
  robots: (url) => robotsAllows(url),
};

export interface FetchedPosting {
  posting: JobPosting;
  /** The company name the API itself gives, when it gives one. */
  company?: string;
}

/** A whole-board response, fetched once per board per run. */
export type BoardCache = Map<string, Promise<JobPosting[]>>;

const company = (name: string, ats: string, token: string): Company => ({ name, ats, token }) as Company;

/** Throws a readable error when the posting can't be fetched or has no description. */
export async function fetchLinkedPosting(info: LinkInfo, url: string, deps: FetchDeps = realDeps, cache: BoardCache = new Map()): Promise<FetchedPosting> {
  const org = info.org!;
  const id = info.id!;
  const t = encodeURIComponent(org);
  const named = company(org, info.site!, org);
  let out: FetchedPosting;
  try {
    switch (info.site) {
      case "greenhouse": {
        const j = await deps.json<any>(`https://boards-api.greenhouse.io/v1/boards/${t}/jobs/${encodeURIComponent(id)}`);
        out = { posting: parseGreenhouse({ jobs: [j] }, named)[0], company: j.company_name };
        break;
      }
      case "lever": {
        let j: any;
        try {
          j = await deps.json<any>(`https://api.lever.co/v0/postings/${t}/${encodeURIComponent(id)}`);
        } catch (e: any) {
          if (e?.status !== 404) throw e;
          j = await deps.json<any>(`https://api.eu.lever.co/v0/postings/${t}/${encodeURIComponent(id)}`); // EU-hosted boards
        }
        out = { posting: parseLever([j], named)[0] };
        break;
      }
      case "ashby": {
        const board = await once(cache, `ashby:${org.toLowerCase()}`, async () => {
          const url = (slug: string) => `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}?includeCompensation=true`;
          try {
            return parseAshby(await deps.json<{ jobs: any[] }>(url(org)), named);
          } catch (e: any) {
            // Board names in links are mixed-case ("Acme"); the API may want the lowercase form.
            if (e?.status !== 404 || org === org.toLowerCase()) throw e;
            return parseAshby(await deps.json<{ jobs: any[] }>(url(org.toLowerCase())), named);
          }
        });
        const found = board.find((j) => j.source_job_id.toLowerCase() === id.toLowerCase());
        if (!found) throw new Error(`not on the ${org} Ashby board (closed, or the link is wrong)`);
        out = { posting: found };
        break;
      }
      case "workable": {
        const board = await once(cache, `workable:${org.toLowerCase()}`, async () => parseWorkable(await deps.json<{ jobs?: any[] }>(`https://www.workable.com/api/accounts/${t}?details=true`), named));
        const found = board.find((j) => j.source_job_id.toLowerCase() === id.toLowerCase());
        if (!found) throw new Error(`not on the ${org} Workable board (closed, or the link is wrong)`);
        out = { posting: found };
        break;
      }
      case "smartrecruiters": {
        const j = await deps.json<any>(`https://api.smartrecruiters.com/v1/companies/${t}/postings/${encodeURIComponent(id)}`);
        out = { posting: parseSmartRecruiters([j], named)[0], company: j.company?.name };
        break;
      }
      case "recruitee": {
        // The link carries the offer's slug (/o/<slug>); the board list has every offer with its description.
        const board = await once(cache, `recruitee:${org.toLowerCase()}`, async () => parseRecruitee(await deps.json<{ offers?: any[] }>(`https://${t}.recruitee.com/api/offers/`), named));
        const found = board.find((j) => j.url.toLowerCase().replace(/\/$/, "").endsWith(`/o/${id.toLowerCase()}`));
        if (!found) throw new Error(`not on the ${org} Recruitee board (closed, or the link is wrong)`);
        out = { posting: found };
        break;
      }
      case "breezy": {
        // The link is /p/<id>-<slug>; the board list has no description, so the posting's page is read for its JSON-LD.
        const list = await once(cache, `breezy:${org.toLowerCase()}`, async () => deps.json<any[]>(`https://${t}.breezy.hr/json`));
        const j = (Array.isArray(list) ? list : []).find((x) => x?.id && (id === x.id || id.startsWith(`${x.id}-`)));
        if (!j) throw new Error(`not on the ${org} Breezy board (closed, or the link is wrong)`);
        const description = breezyDescription(await deps.text(j.url));
        out = { posting: parseBreezy([j], named, new Map([[j.id, description]]))[0] };
        break;
      }
      case "careers": {
        if (!(await deps.robots(url))) throw new Error("robots.txt disallows the page");
        const found = extractJobPostings(await deps.text(url));
        if (!found.length) throw new Error("the page has no schema.org JobPosting data (it is probably rendered by script)");
        out = { posting: parseJobPosting(found[0], company(org, "careers_page", org), url), company: found[0]?.hiringOrganization?.name };
        break;
      }
      default:
        throw new Error(`no fetcher for ${info.site}`);
    }
  } catch (e: any) {
    if (e instanceof HttpError) throw new Error(e.status === 404 || e.status === 410 ? `posting not found (HTTP ${e.status}): closed, or the link is wrong` : `HTTP ${e.status}`);
    throw e;
  }
  if (!out.posting?.title) throw new Error("the response has no title");
  if (out.posting.jd_text.trim().length < 80) throw new Error("the posting has no readable description");
  return out;
}

function once<T>(cache: Map<string, Promise<T>>, key: string, make: () => Promise<T>): Promise<T> {
  let p = cache.get(key);
  if (!p) {
    p = make();
    cache.set(key, p);
  }
  return p;
}
