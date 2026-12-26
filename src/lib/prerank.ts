/**
 * Cheap lexical relevance score (0..1) used to decide which jobs are worth an
 * LLM call. Idea from jobsync: count title-keyword and skill
 * hits, weighting each term by its rarity in this run's corpus (IDF), so
 * generic words like "engineer" count for ~nothing and "kafka" counts a lot.
 * It is a sorting key, never shown as a fit percentage.
 */
import type { JobPosting } from "./sources/types";
import { containsTerm } from "./text";

/** Skills listed in experience-bank `- skills:` lines and the resume's Skills section. */
export function profileSkills(resume: string, experienceBank: string): string[] {
  const out = new Set<string>();
  for (const m of experienceBank.matchAll(/^\s*-\s*skills\s*:\s*(.+)$/gim)) {
    m[1].split(/[,;]/).forEach((s) => out.add(s.trim().toLowerCase()));
  }
  const skillsSection = resume.match(/^##\s*(technical )?skills\b[^\n]*\n([\s\S]*?)(?=^##\s|(?![\s\S]))/im)?.[2] ?? "";
  skillsSection
    .replace(/^[-*•]\s*/gm, "")
    .replace(/^[^:\n]{1,30}:/gm, "") // "Languages: Python, Go" -> "Python, Go"
    .split(/[,;\n|]/)
    .forEach((s) => out.add(s.trim().toLowerCase()));
  return [...out].filter((s) => s.length > 1 && s.length < 40 && !/^todo\b/i.test(s));
}

export function buildIdf(corpus: JobPosting[]): (term: string) => number {
  const docs = corpus.map((j) => `${j.title}\n${j.jd_text}`);
  const n = docs.length;
  const cache = new Map<string, number>();
  return (term) => {
    if (n === 0) return 1;
    const key = term.toLowerCase();
    let v = cache.get(key);
    if (v === undefined) {
      const df = docs.filter((d) => containsTerm(d, key)).length;
      v = Math.log((n + 1) / (df + 1)) / Math.log(n + 1); // 0 (everywhere) .. 1 (nowhere)
      cache.set(key, v);
    }
    return v;
  };
}

export function prerank(job: JobPosting, titleKeywords: string[], skills: string[], idf: (t: string) => number): number {
  // Title: best-matching target keyword phrase, plus small credit for rare title words.
  const titleHits = titleKeywords.filter((k) => containsTerm(job.title, k));
  const titleScore = titleHits.length ? Math.min(1, 0.6 + titleHits.reduce((s, k) => s + idf(k), 0) * 0.4) : 0;
  // Skills: rarity-weighted share of your skills the JD mentions, saturating at ~4 strong hits.
  const text = `${job.title}\n${job.jd_text}`;
  const skillWeight = skills.filter((s) => containsTerm(text, s)).reduce((sum, s) => sum + Math.max(idf(s), 0.15), 0);
  const skillScore = Math.min(1, skillWeight / 4);
  // Snippets carry less evidence; nudge them down so full JDs are scored first.
  const quality = job.jd_quality === "snippet" ? 0.85 : 1;
  return Math.round((0.45 * titleScore + 0.55 * skillScore) * quality * 1000) / 1000;
}
