import { describe, expect, it } from "vitest";
import { canonicalSkill, cleanGaps, formatGaps, isGenericSkill, MAX_GAPS, splitSkill, type Gap } from "../src/lib/skill-gaps";
import { aggregateSkills } from "../src/lib/gaps";

const g = (skill: string, gap_type: Gap["gap_type"] = "quick_learn", more: Partial<Gap> = {}): Gap => ({ skill, gap_type, ...more });

describe("skill gaps cleaner", () => {
  it("drops generic practices and role restatements", () => {
    for (const s of ["agile", "agile teams", "code review","technical assessment", "backend engineering", "scalable backend services", "sdlc methodologies", "debugging production issues", "documentation", "communication skills"])
      expect(isGenericSkill(canonicalSkill(s)), s).toBe(true);
    for (const s of ["kafka", "rag", "docker", "3+ years backend", "master's degree", "react native"]) expect(isGenericSkill(canonicalSkill(s)), s).toBe(false);
  });
  it("splits combined names but keeps real compound skills and years whole", () => {
    expect(splitSkill("langchain/langgraph")).toEqual(["langchain", "langgraph"]);
    expect(splitSkill("rag and vector databases")).toEqual(["rag", "vector databases"]);
    expect(splitSkill("ci/cd")).toEqual(["ci/cd"]);
    expect(splitSkill("data structures and algorithms")).toEqual(["data structures and algorithms"]);
    expect(splitSkill("2+ years ai and ml engineering")).toEqual(["2+ years ai and ml engineering"]);
    expect(splitSkill("static analysis security testing (sast)")).toEqual(["sast"]);
    expect(splitSkill("sensitive data detection (pii, phi)")).toEqual(["sensitive data detection"]);
  });
  it("drops descriptive phrases but keeps years and degrees", () => {
    const out = cleanGaps(["production service ownership under load", "security mindset", "engineering standards", "mentoring junior engineers", "4+ years python", "master's degree", "terraform", "model context protocol"].map((s) => g(s, "hard")));
    expect(out.map((x) => x.skill)).toEqual(["4+ years python", "master's degree", "terraform", "mcp"]);
  });
  it("merges aliases, keeps the harder gap type, and drops nice-to-haves", () => {
    const out = cleanGaps([
      g("golang", "medium"), g("go", "quick_learn"), g("rag pipelines"), g("retrieval (rag)", "medium"),
      g("angular", "quick_learn", { importance: "preferred" }), g("aws", "quick_learn", { evidence_tier: "inferred", importance: "meaningful" }),
      g("agile teams"),
    ]);
    expect(formatGaps(out)).toBe("go (medium); rag (medium)");
  });
  it("keeps critical gaps first and caps the list", () => {
    const many = Array.from({ length: 12 }, (_, i) => g(`tool${i}`, "quick_learn", { importance: "meaningful" }));
    const out = cleanGaps([...many, g("master's degree", "hard", { importance: "critical" })]);
    expect(out).toHaveLength(MAX_GAPS);
    expect(out[0].skill).toBe("master's degree");
  });
  it("cleans rows already in the Sheet when the skills tab is rebuilt", () => {
    const jobs = [
      { id: "a", status: "shortlisted", final_score: "70", missing_skills: "golang (medium); agile teams (quick_learn); langchain/langgraph (quick_learn)" },
      { id: "b", status: "shortlisted", final_score: "65", missing_skills: "go (medium); code review (quick_learn)" },
    ];
    const skills = aggregateSkills(jobs as any, [], 50).map((r) => `${r.skill}:${r.jobs_unlocked}`);
    // golang + go merge into one skill; langchain/langgraph are one-offs, so not in the tab.
    expect(skills).toEqual(["go:2"]);
  });
});
