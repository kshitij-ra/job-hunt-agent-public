/**
 * Government-job eligibility, decided in code from the extracted notice.
 *
 * Each criterion gets yes / maybe / no with a reason. A post is:
 *   no    if any criterion is a clear no,
 *   maybe if anything is unknown or unverified,
 *   yes   only if every stated criterion is met.
 * "Unverified" means the LLM's quote for that criterion isn't in the notice
 * text (or there is no text: a scan, or only the aggregator's summary). A
 * clear yes/no without verified evidence is downgraded to maybe.
 */
import type { Profile } from "../profile";
import { containsTerm } from "../text";
import type { Notice, NoticePost } from "./extract";
import type { GovtProfile } from "./profile";

export type Verdict = "yes" | "maybe" | "no";
export interface Check {
  criterion: string;
  verdict: Verdict;
  detail: string;
}
export interface PostResult {
  post: string;
  verdict: Verdict;
  checks: Check[];
  ageOnCutoff: string;
}
export interface NoticeResult {
  verdict: Verdict;
  best: PostResult | null;
  posts: PostResult[];
  closed: boolean;
  /** "INR 500" for the candidate's category, or "" */
  feeForMe: string;
}

// ---------------------------------------------------------------- quotes
const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** True if the quote (whitespace/punctuation-insensitive) occurs in the notice text. */
export function quoteFound(quote: string, docText: string): boolean {
  const q = norm(quote);
  if (q.length < 4) return false;
  const doc = norm(docText);
  if (doc.includes(q)) return true;
  // Long quotes: accept if a solid 8-word run of it appears (PDF line breaks split phrases).
  const words = q.split(" ");
  if (words.length < 10) return false;
  for (let i = 0; i + 8 <= words.length; i += 4) if (doc.includes(words.slice(i, i + 8).join(" "))) return true;
  return false;
}

// ---------------------------------------------------------------- age
const parseDay = (s: string) => (/^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T00:00:00Z`) : null);
const addYears = (d: Date, y: number) => new Date(Date.UTC(d.getUTCFullYear() + y, d.getUTCMonth(), d.getUTCDate()));

/** Completed years and months between dob and date. */
export function ageOn(dob: string, on: string): { years: number; months: number } {
  const b = parseDay(dob)!;
  const d = parseDay(on)!;
  let months = (d.getUTCFullYear() - b.getUTCFullYear()) * 12 + (d.getUTCMonth() - b.getUTCMonth());
  if (d.getUTCDate() < b.getUTCDate()) months--;
  return { years: Math.floor(months / 12), months: months % 12 };
}

/**
 * Relaxation years that apply to the candidate. Uses the notice's stated
 * relaxations; if the candidate's category has none stated, falls back to the
 * usual Government of India rule and says so (the result is then "maybe").
 */
export function relaxationFor(post: NoticePost, g: GovtProfile): { years: number; assumed: string } {
  const stated = (c: string) => post.relaxations.find((r) => r.category === c)?.years;
  let years = 0;
  const assumed: string[] = [];
  const DEFAULTS: Record<string, number> = { "OBC-NCL": 3, SC: 5, ST: 5, EWS: 0 };
  if (g.category !== "GEN") {
    const s = stated(g.category);
    if (s !== undefined) years += s;
    else if (DEFAULTS[g.category]) {
      years += DEFAULTS[g.category];
      assumed.push(`${g.category} +${DEFAULTS[g.category]} (usual central rule; not stated in notice)`);
    }
  }
  if (g.pwbd) {
    const s = stated("PwBD");
    if (s !== undefined) years += s;
    else assumed.push("PwBD relaxation not stated");
  }
  if (g.ex_serviceman) {
    const s = stated("ExSM");
    if (s !== undefined) years += s;
    else assumed.push("ex-serviceman relaxation not stated");
  }
  return { years, assumed: assumed.join("; ") };
}

export function checkAge(post: NoticePost, g: GovtProfile, fallbackDate: string, today: string): { check: Check; ageOnCutoff: string } {
  const { min, max } = post.age;
  const cutoff = post.age.cutoff_date && parseDay(post.age.cutoff_date) ? post.age.cutoff_date : fallbackDate || today;
  const a = ageOn(g.date_of_birth, cutoff);
  const ageOnCutoff = `${a.years}y ${a.months}m (as on ${cutoff})`;
  if (min === null && max === null) return { check: { criterion: "age", verdict: "maybe", detail: "no age limit found in the notice" }, ageOnCutoff };
  const notes: string[] = [];
  if (!post.age.cutoff_date) notes.push(`cut-off date not stated; used ${cutoff}`);
  const dob = parseDay(g.date_of_birth)!;
  const on = parseDay(cutoff)!;
  if (min !== null && addYears(dob, min) > on) return { check: { criterion: "age", verdict: "no", detail: `below the minimum age ${min} on ${cutoff} (you are ${a.years}y ${a.months}m)` }, ageOnCutoff };
  if (max !== null) {
    const r = relaxationFor(post, g);
    const limit = max + r.years;
    // "Not more than N years" = must not have reached N+1 on the cut-off date.
    if (addYears(dob, limit + 1) <= on) return { check: { criterion: "age", verdict: r.assumed ? "maybe" : "no", detail: `over the age limit ${limit}${r.years ? ` (incl. +${r.years} relaxation)` : ""} on ${cutoff}${r.assumed ? `; ${r.assumed}` : ""}` }, ageOnCutoff };
    if (r.assumed) notes.push(r.assumed);
    const detail = `${a.years}y ${a.months}m on ${cutoff}; limit ${min ?? 0}-${limit}${r.years ? ` (incl. +${r.years})` : ""}`;
    return { check: { criterion: "age", verdict: notes.length ? "maybe" : "yes", detail: [detail, ...notes].join("; ") }, ageOnCutoff };
  }
  return { check: { criterion: "age", verdict: notes.length ? "maybe" : "yes", detail: [`at least ${min} on ${cutoff}`, ...notes].join("; ") }, ageOnCutoff };
}

// ---------------------------------------------------------------- education
const BACHELOR_ENGG = /\b(b\.?\s?e|b\.?\s?tech|bachelor of (engineering|technology)|engineering degree|degree in engineering|b\.?\s?sc\.? \(?engg)/i;
const GENERIC_GRAD = /\b(any (graduate|degree|discipline)|graduat(e|ion)|bachelor'?s? degree|degree from a recogni[sz]ed)\b/i;
const POSTGRAD_ONLY = /\b(m\.?\s?tech|m\.?\s?e\b|mca|m\.?\s?sc|msc|ph\.?\s?d|post ?graduate|master'?s?|mba|m\.?\s?com)\b/i;
const OTHER_BACHELOR = /\b(b\.?\s?sc|bca|b\.?\s?com|b\.?\s?a\b|bba|diploma|10th|12th|matric|iti)\b/i;

/** Discipline names that count as the candidate's discipline (computer science family). */
export function disciplineAliases(discipline: string): string[] {
  const d = discipline.toLowerCase();
  const out = new Set([d]);
  if (/computer/.test(d)) ["computer science", "computer science and engineering", "computer science & engineering", "computer engineering", "cse", "computer science engineering", "computer"].forEach((x) => out.add(x));
  if (/information technology|\bit\b/.test(d)) ["information technology", "it"].forEach((x) => out.add(x));
  if (/electronics/.test(d)) ["electronics", "electronics and communication", "ece"].forEach((x) => out.add(x));
  return [...out];
}

export function checkEducation(post: NoticePost, g: GovtProfile): Check {
  const degrees = post.education.degrees.join(" | ") || post.education.text;
  const disciplines = post.education.disciplines.map((d) => d.toLowerCase());
  const myDegreeIsEngg = BACHELOR_ENGG.test(g.graduation.degree);
  let degreeOk: Verdict;
  if (!degrees.trim()) degreeOk = "maybe";
  else if ((myDegreeIsEngg && BACHELOR_ENGG.test(degrees)) || GENERIC_GRAD.test(degrees)) degreeOk = "yes";
  else if (POSTGRAD_ONLY.test(degrees) && !BACHELOR_ENGG.test(degrees) && !GENERIC_GRAD.test(degrees) && !OTHER_BACHELOR.test(degrees)) degreeOk = "no";
  else if (OTHER_BACHELOR.test(degrees) && !BACHELOR_ENGG.test(degrees)) degreeOk = "maybe";
  else degreeOk = "maybe";

  let discOk: Verdict;
  const aliases = disciplineAliases(g.graduation.discipline);
  if (!disciplines.length || disciplines.some((d) => /^any\b|all (disciplines|branches)/.test(d))) discOk = "yes";
  else if (disciplines.some((d) => aliases.some((a) => containsTerm(d, a) || containsTerm(a, d)))) discOk = "yes";
  else discOk = "no";

  let pctOk: Verdict = "yes";
  let pctNote = "";
  const minPct = post.education.min_percentage;
  if (minPct !== null) {
    if (g.graduation.percentage === null) {
      pctOk = "maybe";
      pctNote = `needs ${minPct}%; your percentage isn't in govt.yaml (CGPA ${g.graduation.cgpa ?? "?"})`;
    } else if (g.graduation.percentage < minPct) {
      pctOk = "no";
      pctNote = `needs ${minPct}%, you have ${g.graduation.percentage}%`;
    } else pctNote = `${g.graduation.percentage}% ≥ ${minPct}%`;
  }
  const verdict: Verdict = [degreeOk, discOk, pctOk].includes("no") ? "no" : [degreeOk, discOk, pctOk].includes("maybe") ? "maybe" : "yes";
  const parts = [
    `degree: ${degreeOk === "yes" ? "accepted" : degreeOk === "no" ? "not accepted" : "unclear"} (${degrees.slice(0, 120) || "not stated"})`,
    `discipline: ${discOk === "yes" ? "matches" : "no match"}${disciplines.length ? ` (${disciplines.join(", ").slice(0, 120)})` : ""}`,
    pctNote,
  ].filter(Boolean);
  return { criterion: "education", verdict, detail: parts.join("; ") };
}

// ---------------------------------------------------------------- other criteria
export function checkExperience(post: NoticePost, profile: Profile): Check | null {
  const need = post.experience.months;
  if (!need) return null;
  const have = profile.totalMonths;
  return { criterion: "experience", verdict: have >= need ? "yes" : "no", detail: `needs ${need} months; you have ${have} months full-time (internships not counted)` };
}

export function checkExam(post: NoticePost, g: GovtProfile): Check | null {
  const name = post.exam.name.trim();
  if (!name) return null;
  const mine = g.exams.filter((e) => e.name.toLowerCase() === name.toLowerCase() || containsTerm(name, e.name));
  if (!mine.length) return { criterion: "exam", verdict: "no", detail: `needs a ${name} score; none in govt.yaml` };
  const paperOk = (p: string) => !post.exam.papers.length || post.exam.papers.some((x) => x.toLowerCase().replace(/[^a-z]/g, "") === p.toLowerCase().replace(/[^a-z]/g, ""));
  const yearOk = (y: number) => !post.exam.years.length || post.exam.years.includes(y);
  const ok = mine.find((e) => paperOk(e.paper) && yearOk(e.year));
  if (ok) return { criterion: "exam", verdict: "yes", detail: `${ok.name} ${ok.year} ${ok.paper}${ok.score !== null ? ` (score ${ok.score})` : ""}` };
  return { criterion: "exam", verdict: "no", detail: `needs ${name} ${post.exam.years.join("/") || ""} ${post.exam.papers.join("/") || ""}; you have ${mine.map((e) => `${e.year} ${e.paper}`).join(", ")}` };
}

export function checkDomicile(post: NoticePost, g: GovtProfile): Check | null {
  const st = post.domicile_state.trim();
  if (!st) return null;
  const ok = containsTerm(st, g.domicile_state) || containsTerm(g.domicile_state, st);
  return { criterion: "domicile", verdict: ok ? "yes" : "no", detail: `requires ${st} domicile; yours is ${g.domicile_state}` };
}

export function checkLanguage(post: NoticePost, g: GovtProfile): Check | null {
  const lang = post.language.trim();
  if (!lang) return null;
  const ok = g.languages.some((l) => containsTerm(lang, l));
  return { criterion: "language", verdict: ok ? "yes" : "no", detail: `requires ${lang}; you list ${g.languages.join(", ") || "none"}` };
}

// ---------------------------------------------------------------- combine
const worst = (vs: Verdict[]): Verdict => (vs.includes("no") ? "no" : vs.includes("maybe") ? "maybe" : "yes");

/** Downgrades yes/no to maybe when the criterion's quote isn't in the notice. */
function verified(check: Check, quote: string, docText: string, haveText: boolean): Check {
  if (check.verdict === "maybe") return check;
  if (!quote.trim()) return { ...check, verdict: "maybe", detail: `${check.detail}; no supporting quote from the notice` };
  if (!haveText) return { ...check, verdict: "maybe", detail: `${check.detail}; not verified against the official text` };
  if (quoteFound(quote, docText)) return check;
  return { ...check, verdict: "maybe", detail: `${check.detail}; the quoted requirement wasn't found in the notice text, so check it yourself` };
}

export function checkPost(post: NoticePost, notice: Notice, g: GovtProfile, profile: Profile, docText: string, opts: { haveOfficialText: boolean; today: string }): PostResult {
  const { check: age, ageOnCutoff } = checkAge(post, g, notice.dates.application_end, opts.today);
  const checks: Check[] = [
    verified(age, post.age.quote, docText, opts.haveOfficialText),
    verified(checkEducation(post, g), post.education.quote, docText, opts.haveOfficialText),
  ];
  const exp = checkExperience(post, profile);
  if (exp) checks.push(verified(exp, post.experience.quote, docText, opts.haveOfficialText));
  const exam = checkExam(post, g);
  if (exam) checks.push(verified(exam, post.exam.quote, docText, opts.haveOfficialText));
  for (const c of [checkDomicile(post, g), checkLanguage(post, g)]) if (c) checks.push(c);
  if (post.other_conditions.length) checks.push({ criterion: "other", verdict: "maybe", detail: `check: ${post.other_conditions.join("; ").slice(0, 300)}` });
  let verdict = worst(checks.map((c) => c.verdict));
  // Without the official notice, nothing is better than "maybe".
  if (!opts.haveOfficialText && verdict === "yes") verdict = "maybe";
  return { post: post.post_name, verdict, checks, ageOnCutoff };
}

/** "INR 500" for the candidate's category (or the general fee), from the notice's fee table. */
export function feeFor(notice: Notice, g: GovtProfile): string {
  if (!notice.fees.length) return "";
  const mine = [g.category, g.pwbd ? "PwBD" : "", g.gender === "female" ? "women" : "", g.ex_serviceman ? "ExSM" : ""].filter(Boolean);
  const exempt = notice.fees.filter((f) => mine.some((m) => containsTerm(f.category, m.replace("-NCL", "")) || (m === "GEN" && /general|unreserved|\bur\b/i.test(f.category))));
  const pick = exempt.sort((a, b) => a.amount_inr - b.amount_inr)[0] ?? notice.fees.find((f) => /general|unreserved|\bur\b/i.test(f.category)) ?? notice.fees[0];
  return pick.amount_inr === 0 ? "nil (exempt)" : `INR ${pick.amount_inr}`;
}

export function checkNotice(notice: Notice, g: GovtProfile, profile: Profile, docText: string, opts: { haveOfficialText: boolean; today: string }): NoticeResult {
  const posts = notice.posts.map((p) => checkPost(p, notice, g, profile, docText, opts));
  const rank: Record<Verdict, number> = { yes: 0, maybe: 1, no: 2 };
  const best = [...posts].sort((a, b) => rank[a.verdict] - rank[b.verdict])[0] ?? null;
  const end = notice.dates.application_end;
  const closed = /^\d{4}-\d{2}-\d{2}$/.test(end) && end < opts.today;
  return { verdict: best?.verdict ?? "maybe", best, posts, closed, feeForMe: feeFor(notice, g) };
}

/** One line per criterion for the sheet's eligibility_reasons column. */
export function reasonsText(r: NoticeResult): string {
  if (!r.best) return "no posts found in the notice";
  const icon: Record<Verdict, string> = { yes: "✓", maybe: "?", no: "✗" };
  return `${r.best.post}: ` + r.best.checks.map((c) => `${icon[c.verdict]} ${c.criterion}: ${c.detail}`).join(" | ");
}
