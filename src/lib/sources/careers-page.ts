/**
 * Company careers pages that publish schema.org JobPosting JSON-LD (the
 * structured data Google for Jobs reads). This is structured, published data,
 * not HTML scraping, and robots.txt is respected: if it disallows the page
 * for all user agents, the page is skipped.
 *
 * Limitation: only postings present as JSON-LD on `careers_url` itself are
 * read. If a site only has JSON-LD on individual job pages, add those pages
 * or prefer the company's ATS API.
 */
import type { Company } from "../config";
import { fetchText } from "../http";
import { htmlToText, isoDate, normalizeSpace } from "../text";
import { inferRemote } from "./ats";
import type { JobPosting } from "./types";

/** True if robots.txt (User-agent: *) allows fetching `url`. Fails open if robots.txt is missing. */
export async function robotsAllows(url: string, opts: { browserUA?: boolean } = {}): Promise<boolean> {
  const u = new URL(url);
  let txt = "";
  try {
    // browserUA: for sites whose pages we fetch with it, so we read the robots.txt they serve, not a challenge page.
    txt = await fetchText(`${u.origin}/robots.txt`, { timeoutMs: 10_000, retries: 0, browserUA: opts.browserUA });
  } catch {
    return true;
  }
  return robotsTxtAllows(txt, u.pathname + u.search);
}

export function robotsTxtAllows(robots: string, path: string): boolean {
  let applies = false;
  const rules: { allow: boolean; prefix: string }[] = [];
  for (const raw of robots.split("\n")) {
    const line = raw.replace(/#.*/, "").trim();
    const m = line.match(/^([a-z-]+)\s*:\s*(.*)$/i);
    if (!m) continue;
    const [, key, value] = m;
    if (key.toLowerCase() === "user-agent") applies = value.trim() === "*";
    else if (applies && /^(dis)?allow$/i.test(key) && value) rules.push({ allow: key.toLowerCase() === "allow", prefix: value.trim() });
  }
  // Longest matching rule wins (Google's interpretation).
  const match = rules.filter((r) => path.startsWith(r.prefix.replace(/\*.*$/, ""))).sort((a, b) => b.prefix.length - a.prefix.length)[0];
  return match ? match.allow : true;
}

function asArray<T>(v: T | T[] | undefined): T[] {
  return v === undefined ? [] : Array.isArray(v) ? v : [v];
}

/** Pulls every JobPosting object out of the page's JSON-LD blocks (handles arrays and @graph). */
export function extractJobPostings(html: string): any[] {
  const out: any[] = [];
  const re = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  for (const m of html.matchAll(re)) {
    let data: any;
    try {
      data = JSON.parse(m[1].trim());
    } catch {
      continue;
    }
    const stack = asArray(data);
    while (stack.length) {
      const node = stack.pop();
      if (!node || typeof node !== "object") continue;
      if (asArray(node["@type"]).includes("JobPosting")) out.push(node);
      stack.push(...asArray(node["@graph"]), ...asArray(node.itemListElement).map((e: any) => e?.item ?? e));
    }
  }
  return out;
}

export function parseJobPosting(p: any, company: Company, pageUrl: string): JobPosting {
  const places = asArray(p.jobLocation).map((l: any) => {
    const a = l?.address ?? {};
    return [a.addressLocality, a.addressRegion, a.addressCountry?.name ?? a.addressCountry].filter(Boolean).join(", ");
  });
  const location = normalizeSpace(places.filter(Boolean).join("; "));
  const remote = p.jobLocationType === "TELECOMMUTE" ? "remote" : inferRemote(null, location, p.title ?? "");
  const bs = p.baseSalary?.value;
  const salary = bs
    ? `${p.baseSalary?.currency ?? ""} ${bs.minValue ?? bs.value ?? "?"}-${bs.maxValue ?? bs.value ?? "?"} ${bs.unitText ?? ""}`.trim()
    : "";
  const url = p.url ?? pageUrl;
  const id = typeof p.identifier === "object" ? p.identifier?.value : p.identifier;
  return {
    source: "careers_page",
    source_job_id: String(id ?? url),
    company: p.hiringOrganization?.name ?? company.name,
    title: normalizeSpace(p.title ?? ""),
    location,
    remote,
    url,
    apply_url: p.directApply === true || !p.applyUrl ? url : p.applyUrl,
    posted_date: isoDate(p.datePosted),
    deadline: isoDate(p.validThrough),
    salary,
    jd_text: htmlToText(String(p.description ?? "")),
    jd_quality: "full",
  };
}

export async function fetchCareersPage(company: Company): Promise<JobPosting[]> {
  const url = company.careers_url!;
  if (!(await robotsAllows(url))) throw new Error(`robots.txt disallows ${url}; skipped`);
  const html = await fetchText(url);
  return extractJobPostings(html).map((p) => parseJobPosting(p, company, url));
}
