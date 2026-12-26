/**
 * Builds the `skills` tab: every missing skill across jobs worth applying to,
 * ranked by how many of those jobs it would unlock.
 * Your own columns (status, evidence, date_learned, learning_plan_link) are
 * preserved across rebuilds.
 */
import type { Row } from "./schema";
import { parseMissingSkills } from "./scoring";
import { cleanGaps } from "./skill-gaps";

const INACTIVE = new Set(["excluded", "rejected", "offer"]);

export function aggregateSkills(jobs: Row[], existingSkills: Row[], minScore: number): Row[] {
  const agg = new Map<string, { jobIds: string[]; scores: number[]; gapVotes: Record<string, number> }>();
  for (const j of jobs) {
    const score = Number(j.final_score || j.ai_score);
    if (!Number.isFinite(score) || score < minScore || INACTIVE.has(j.status)) continue;
    // cleanGaps also tidies rows scored before it existed.
    for (const g of cleanGaps(parseMissingSkills(j.missing_skills))) {
      const a = agg.get(g.skill) ?? { jobIds: [], scores: [], gapVotes: {} };
      a.jobIds.push(j.id);
      a.scores.push(score);
      a.gapVotes[g.gap_type] = (a.gapVotes[g.gap_type] ?? 0) + 1;
      agg.set(g.skill, a);
    }
  }
  const prev = new Map(existingSkills.map((s) => [s.skill, s]));
  const rows: Row[] = [...agg.entries()].map(([skill, a]) => {
    const old = prev.get(skill);
    prev.delete(skill);
    const gap_type = Object.entries(a.gapVotes).sort((x, y) => y[1] - x[1])[0][0];
    return {
      skill,
      gap_type,
      jobs_unlocked: String(a.jobIds.length),
      avg_score_of_those_jobs: String(Math.round(a.scores.reduce((s, x) => s + x, 0) / a.scores.length)),
      status: old?.status || "to_learn",
      evidence: old?.evidence ?? "",
      date_learned: old?.date_learned ?? "",
      learning_plan_link: old?.learning_plan_link ?? "",
      job_ids: a.jobIds.join(","),
    };
  });
  // A skill only one job asks for isn't worth learning for; it stays in that
  // job's missing_skills. Kept when you track it or it already has a learning plan.
  const kept = rows.filter((r) => Number(r.jobs_unlocked) >= 2 || r.status !== "to_learn" || r.learning_plan_link);
  rows.length = 0;
  rows.push(...kept);
  // Keep skills you've marked learning/learned even if no current job lists them.
  for (const old of prev.values()) {
    if (old.status === "learned" || old.status === "learning") rows.push({ ...old, jobs_unlocked: "0", avg_score_of_those_jobs: "", job_ids: "" });
  }
  // Most jobs unlocked first; ties broken by quicker-to-learn, then higher average score.
  const speed: Record<string, number> = { quick_learn: 0, medium: 1, hard: 2 };
  return rows.sort(
    (a, b) =>
      Number(b.jobs_unlocked) - Number(a.jobs_unlocked) ||
      (speed[a.gap_type] ?? 3) - (speed[b.gap_type] ?? 3) ||
      Number(b.avg_score_of_those_jobs) - Number(a.avg_score_of_those_jobs),
  );
}
