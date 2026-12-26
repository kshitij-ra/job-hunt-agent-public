/**
 * Learning plan for one missing skill: free resources,
 * a small hands-on mini-project that proves the skill, and likely interview
 * questions. Every resource URL is checked live before it's kept; dead
 * or invented links are dropped and replaced by plain search links.
 */
import { z } from "zod";
import { fetchText } from "../http";
import type { LLM } from "../llm";
import { profileForPrompt, type Profile } from "../profile";

const PlanSchema = z.object({
  skill: z.string(),
  why_it_matters: z.string(),
  builds_on: z.string().describe("what the candidate already knows that makes this faster"),
  estimated_time: z.string().describe('e.g. "6-8 hours", "2 days"'),
  steps: z.array(z.object({ step: z.string(), detail: z.string() })),
  resources: z.array(
    z.object({
      title: z.string(),
      url: z.string().describe("official docs or a well-known free resource; only URLs you are confident exist"),
      kind: z.enum(["docs", "tutorial", "course", "video", "book", "repo"]),
      free: z.boolean(),
    }),
  ),
  mini_project: z.object({
    title: z.string(),
    description: z.string(),
    acceptance_criteria: z.array(z.string()),
    how_to_show_it: z.string().describe("README/demo/blog post that makes it credible to a recruiter"),
  }),
  interview_questions: z.array(z.object({ question: z.string(), hint: z.string() })),
});
export type LearningPlan = z.infer<typeof PlanSchema>;

export async function urlIsLive(url: string): Promise<boolean> {
  try {
    if (!/^https:\/\//.test(url)) return false;
    const body = await fetchText(url, { timeoutMs: 12_000, retries: 0, headers: { accept: "text/html,*/*" } });
    return body.length > 500 && !/page not found|404 not found/i.test(body.slice(0, 3000));
  } catch {
    return false;
  }
}

export async function writeLearningPlan(llm: LLM, skill: string, profile: Profile, context: { jobs: string[] }): Promise<LearningPlan> {
  const system = `You create short, practical learning plans that get a software engineer interview-ready on one skill fast.
- Anchor the plan to what the candidate already knows (start from their adjacent strengths, skip basics they have).
- 3-6 concrete steps. Prefer official documentation and well-known free resources. Only include URLs you are confident are real and stable (official docs home pages are safest). Mark paid resources free=false.
- The mini-project must be small (finishable in the estimated time), relevant to the target jobs, and produce something showable on GitHub.
- 5-8 interview questions an interviewer would ask about this skill at the candidate's level, with a one-line hint each.`;
  const prompt = `Skill to learn: ${skill}\nTarget jobs that ask for it: ${context.jobs.join("; ") || "n/a"}\n\n# Candidate\n${profileForPrompt(profile)}`;
  const { data } = await llm.generateJSON({ system, prompt, schema: PlanSchema, label: `learning plan ${skill}` });
  // Keep only links that actually load; always offer search links as a fallback.
  const checked = await Promise.all(data.resources.map(async (r) => ((await urlIsLive(r.url)) ? r : null)));
  const live = checked.filter((r): r is LearningPlan["resources"][number] => !!r);
  const q = encodeURIComponent(`${skill} tutorial ${new Date().getFullYear()}`);
  live.push(
    { title: `Search: ${skill} tutorials`, url: `https://www.google.com/search?q=${q}`, kind: "tutorial", free: true },
    { title: `Search: ${skill} on YouTube`, url: `https://www.youtube.com/results?search_query=${q}`, kind: "video", free: true },
  );
  return { ...data, resources: live };
}

export function learningPlanMarkdown(p: LearningPlan): string {
  return [
    `# Learning plan: ${p.skill}`,
    `**Why:** ${p.why_it_matters}\n\n**Builds on what you know:** ${p.builds_on}\n\n**Estimated time:** ${p.estimated_time}`,
    `## Steps\n${p.steps.map((s, i) => `${i + 1}. **${s.step}** — ${s.detail}`).join("\n")}`,
    `## Free resources\n${p.resources.map((r) => `- [${r.title}](${r.url}) (${r.kind}${r.free ? "" : ", paid"})`).join("\n")}`,
    `## Mini-project: ${p.mini_project.title}\n${p.mini_project.description}\n\n**Done when:**\n${p.mini_project.acceptance_criteria.map((c) => `- ${c}`).join("\n")}\n\n**Show it:** ${p.mini_project.how_to_show_it}`,
    `## Interview questions to prepare\n${p.interview_questions.map((q) => `- **${q.question}** — _${q.hint}_`).join("\n")}`,
    `---\n_When done, mark the skill learned in the dashboard and describe what you built; it's added to your experience bank and the affected jobs are re-scored._`,
  ].join("\n\n");
}
