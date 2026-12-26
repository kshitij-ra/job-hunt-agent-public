/**
 * npm run companies:resolve -- "Company Name" ["Another Co" ...]
 *
 * Tries likely board tokens for a company on Greenhouse, Lever, Ashby,
 * Workable, SmartRecruiters, Recruitee and Breezy and prints a ready-to-paste
 * companies.yaml line for each board found, with how many open jobs are in
 * India or remote. Each check is one polite GET (Workable: one POST).
 */
import { fetchJson } from "../lib/http";
import { smartRecruitersCandidates, tokenCandidates } from "../lib/sources/board-tokens";

const INDIA = /india|bengaluru|bangalore|pune|mumbai|hyderabad|gurugram|gurgaon|noida|delhi|chennai|remote/i;

type Found = { ats: string; total: number; india: number };
const tryGet = async <T>(url: string, body?: unknown) => fetchJson<T>(url, { retries: 0, timeoutMs: 15_000, ...(body ? { body } : {}) }).catch(() => null);

async function probe(token: string): Promise<Found[]> {
  const out: Found[] = [];
  const gh = await tryGet<{ jobs: { location?: { name?: string } }[] }>(`https://boards-api.greenhouse.io/v1/boards/${token}/jobs`);
  if (gh?.jobs) out.push({ ats: "greenhouse", total: gh.jobs.length, india: gh.jobs.filter((j) => INDIA.test(j.location?.name ?? "")).length });
  const lv = await tryGet<{ categories?: { location?: string } }[]>(`https://api.lever.co/v0/postings/${token}?mode=json`);
  if (Array.isArray(lv) && lv.length) out.push({ ats: "lever", total: lv.length, india: lv.filter((j) => INDIA.test(j.categories?.location ?? "")).length });
  const ab = await tryGet<{ jobs: { location?: string }[] }>(`https://api.ashbyhq.com/posting-api/job-board/${token}`);
  if (ab?.jobs?.length) out.push({ ats: "ashby", total: ab.jobs.length, india: ab.jobs.filter((j) => INDIA.test(j.location ?? "")).length });
  const wk = await tryGet<{ total?: number; results?: { remote?: boolean; location?: { country?: string; city?: string } }[] }>(
    `https://apply.workable.com/api/v3/accounts/${token}/jobs`,
    { query: "", location: [], department: [], worktype: [], remote: [] },
  );
  if (wk?.results?.length) out.push({ ats: "workable", total: wk.total ?? wk.results.length, india: wk.results.filter((j) => j.remote || INDIA.test(`${j.location?.city ?? ""} ${j.location?.country ?? ""}`)).length });
  const rc = await tryGet<{ offers?: { location?: string; remote?: boolean }[] }>(`https://${token}.recruitee.com/api/offers/`);
  if (rc?.offers?.length) out.push({ ats: "recruitee", total: rc.offers.length, india: rc.offers.filter((j) => j.remote || INDIA.test(j.location ?? "")).length });
  const bz = await tryGet<{ location?: { name?: string; is_remote?: boolean } }[]>(`https://${token}.breezy.hr/json`);
  if (Array.isArray(bz) && bz.length) out.push({ ats: "breezy", total: bz.length, india: bz.filter((j) => j.location?.is_remote || INDIA.test(j.location?.name ?? "")).length });
  return out;
}

/** SmartRecruiters answers 200 with zero postings for an unknown id, so only a non-empty list counts. */
async function probeSmartRecruiters(id: string): Promise<Found | null> {
  const sr = await tryGet<{ totalFound?: number; content?: { location?: { country?: string; remote?: boolean } }[] }>(`https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(id)}/postings?limit=100`);
  if (!sr?.totalFound || !sr.content?.length) return null;
  return { ats: "smartrecruiters", total: sr.totalFound, india: sr.content.filter((j) => j.location?.country?.toLowerCase() === "in" || j.location?.remote).length };
}

async function main() {
  const names = process.argv.slice(2);
  if (!names.length) throw new Error('Usage: npm run companies:resolve -- "Company Name"');
  for (const name of names) {
    let found = false;
    const print = (b: Found, token: string) => {
      found = true;
      console.log(`  - { name: ${JSON.stringify(name)}, ats: ${b.ats}, token: ${token} }   # ${b.total} open, ${b.india} India/remote${b.ats === "smartrecruiters" ? " (first 100)" : ""}`);
    };
    for (const token of tokenCandidates(name)) {
      for (const b of await probe(token)) print(b, token);
      if (found) break;
    }
    for (const id of smartRecruitersCandidates(name)) {
      const b = await probeSmartRecruiters(id);
      if (b) {
        print(b, id);
        break;
      }
    }
    if (!found) {
      console.log(`# ${name}: no Greenhouse/Lever/Ashby/Workable/SmartRecruiters/Recruitee/Breezy board found. If its careers page has schema.org JobPosting data, add:\n  - { name: ${JSON.stringify(name)}, ats: careers_page, careers_url: https://… }`);
    }
  }
}

main().catch((e) => {
  console.error(e.message ?? e);
  process.exit(1);
});
