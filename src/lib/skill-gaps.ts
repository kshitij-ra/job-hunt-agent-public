/**
 * Cleans the missing-skill list the scoring LLM returns. Smaller
 * models in particular list every phrase in a JD as a gap: generic practices ("agile",
 * "code review"), combined names ("langchain/langgraph") and the same skill
 * under several names ("go" / "golang"). That made the skills tab a long tail
 * of one-off entries. Pure; used when scoring and when the skills tab is
 * rebuilt, so rows scored before this existed are cleaned too.
 */

export type GapType = "quick_learn" | "medium" | "hard";
export interface Gap {
  skill: string;
  gap_type: GapType;
  /** From the scoring result; absent when parsed back from the Sheet text. */
  importance?: "critical" | "high" | "meaningful" | "preferred";
  evidence_tier?: "stated" | "structural" | "inferred";
}

/** At most this many gaps per job, most important first. */
export const MAX_GAPS = 8;

/** One canonical name per skill, so the skills tab counts them together. */
const ALIASES: Record<string, string> = {
  golang: "go",
  "go lang": "go",
  k8s: "kubernetes",
  "kubernetes / eks": "kubernetes",
  eks: "kubernetes",
  postgres: "postgresql",
  "postgre sql": "postgresql",
  "sql databases": "sql",
  "relational databases": "sql",
  "nosql databases": "nosql",
  "rag pipelines": "rag",
  "retrieval (rag)": "rag",
  "retrieval augmented generation": "rag",
  "retrieval-augmented generation": "rag",
  "vector database": "vector databases",
  "vector db": "vector databases",
  "vector dbs": "vector databases",
  "llm evals": "llm evaluation",
  evals: "llm evaluation",
  "llm evaluation and guardrails": "llm evaluation",
  "fine-tuning": "llm fine-tuning",
  "fine tuning": "llm fine-tuning",
  "llm finetuning": "llm fine-tuning",
  "microservices architecture": "microservices",
  "microservices / distributed systems": "microservices",
  "observability tooling": "observability",
  "dsa": "data structures and algorithms",
  "data structures & algorithms": "data structures and algorithms",
  "express.js": "express",
  expressjs: "express",
  "node.js": "node",
  nodejs: "node",
  "react.js": "react",
  reactjs: "react",
  "next.js": "nextjs",
  "aws cloud": "aws",
  "amazon web services": "aws",
  "microsoft azure": "azure",
  "google cloud": "gcp",
  "google cloud platform": "gcp",
  "openai apis": "openai api",
  "model context protocol": "mcp",
  "model context protocol (mcp)": "mcp",
  "multi-agent frameworks": "ai agents",
  "llm tool calling": "tool calling",
  "function calling": "tool calling",
  "observability stack": "observability",
  "azure services": "azure",
  "large-scale distributed systems": "distributed systems",
  "agentic ai": "ai agents",
  "agent frameworks": "ai agents",
  "agent architectures": "ai agents",
  "multi-agent systems": "ai agents",
  "transformer models": "transformers",
  "large language models": "llms",
  llm: "llms",
};

/** Names that contain a separator but are one skill. */
const KEEP_WHOLE = new Set(["ci/cd", "a/b testing", "tcp/ip", "ui/ux", "pl/sql", "data structures and algorithms", "c/c++", "llm evaluation and guardrails", "retrieval (rag)", "kubernetes / eks", "microservices / distributed systems"]);

/**
 * Not learnable skills: practices every engineer is assumed to have, interview
 * steps, soft skills and restatements of the role itself. Whole-name matches.
 */
const GENERIC = [
  /^agile( (teams|methodolog(y|ies)|development|practices))?$/,
  /^scrum$/,
  /^sdlc( methodolog(y|ies))?$/,
  /^software development (life ?cycle|lifecycle)$/,
  /^code reviews?( practices?)?$/,
  /^(technical )?(documentation|technical documentation)$/,
  /^technical (assessment|interview|test)s?$/,
  /^(coding|online) (assessment|test)s?$/,
  /^(written |verbal )?communication( skills)?$/,
  /^(team ?work|collaboration|stakeholder management|ownership|problem[- ]solving|analytical skills|attention to detail|self[- ]starter)$/,
  /^debugging( production issues)?$/,
  /^(production (support|triage|issues))$/,
  /^(unit )?testing( best practices)?$/,
  /^best practices$/,
  /^clean code$/,
  /^(software|backend|frontend|full[- ]?stack) (engineering|development)$/,
  /^(scalable|production[- ]grade|robust) (backend )?(services|systems|apis?|applications)$/,
  /^enterprise system integration$/,
  /^(english|hindi)( fluency| proficiency)?$/,
  /^client region eligibility$/,
  /^ad-?hoc .*/,
  // Leftover fragments of a split phrase ("speech, image and video" -> "image").
  /^(image|video|content|assets?|state|memory|sub|database|speech|replay|consistency|exploratory|pipelines?|us|uk|india|apis?|backend|frontend|cloud|data|ai|ml|tools?|systems?|platforms?|services?|cloud platforms|functional testing|incident management|issue tracking tools|database integration|database layer)$/,
  /^agile sdlc$/,
];

const RANK: Record<string, number> = { critical: 0, high: 1, meaningful: 2, preferred: 3 };

export function canonicalSkill(raw: string): string {
  const s = raw.trim().toLowerCase().replace(/\s+/g, " ").replace(/[.;,]+$/, "");
  return ALIASES[s] ?? s;
}

export function isGenericSkill(skill: string): boolean {
  return GENERIC.some((re) => re.test(skill));
}

/** "langchain/langgraph" or "rag and vector databases" -> separate skills. */
export function splitSkill(raw: string): string[] {
  let s = raw.trim().toLowerCase();
  if (KEEP_WHOLE.has(s) || ALIASES[s]) return [s];
  // Years requirements ("3+ years backend") stay whole.
  if (YEARS.test(s)) return [s];
  // "static analysis security testing (sast)" -> "sast"; other brackets are dropped,
  // so a list inside them ("(pii, phi)") is never split into fragments.
  const paren = s.match(/^(.*?)\s*\(([^)]*)\)?\s*$/);
  if (paren) s = /^[a-z0-9.+#-]{2,8}$/.test(paren[2].trim()) ? paren[2].trim() : paren[1];
  s = s.replace(/[()]/g, "").trim();
  if (KEEP_WHOLE.has(s) || ALIASES[s]) return [s];
  return s.split(/\s*(?:\/|,|&|\band\b|\bor\b)\s*/).map((x) => x.trim()).filter(Boolean);
}

const YEARS = /\d\+?\s*(-\s*\d+\s*)?(years?|yrs?)/;

/**
 * A descriptive phrase rather than a skill: "production service ownership under
 * load", "security mindset". Real skills are short names; years and degrees are
 * kept because they are genuine hard gaps.
 */
export function isPhrase(skill: string): boolean {
  if (YEARS.test(skill) || /degree|certif|master|bachelor|b\.?tech|ph\.?d/.test(skill)) return false;
  if (skill.split(" ").length > 4) return true;
  return /^(production|scalable|large-scale|low-latency|enterprise|mid-level|senior|strong|solid|deep|hands-on)\b|\b(experience|ownership|mindset|standards|fundamentals|best practices|delivery|exposure|knowledge|understanding|familiarity|eligibility)$|^mentoring\b|^(customer|client)-facing\b/.test(skill);
}

/**
 * The useful gaps: generic ones dropped, names split and made canonical,
 * duplicates merged (keeping the harder gap type), "preferred" and inferred
 * nice-to-haves dropped when the result says so, capped at MAX_GAPS.
 */
export function cleanGaps(gaps: Gap[]): Gap[] {
  const out = new Map<string, Gap>();
  const hardness: Record<GapType, number> = { quick_learn: 0, medium: 1, hard: 2 };
  const sorted = [...gaps].sort((a, b) => (RANK[a.importance ?? "meaningful"] ?? 2) - (RANK[b.importance ?? "meaningful"] ?? 2));
  for (const g of sorted) {
    // A nice-to-have is not a gap worth learning for (it still lowers the score).
    if (g.importance === "preferred" || (g.evidence_tier === "inferred" && g.gap_type !== "hard")) continue;
    for (const part of splitSkill(g.skill)) {
      const skill = canonicalSkill(part);
      if (!skill || skill.length < 2 || isGenericSkill(skill) || isPhrase(skill)) continue;
      const prev = out.get(skill);
      if (!prev) out.set(skill, { ...g, skill });
      else if (hardness[g.gap_type] > hardness[prev.gap_type]) out.set(skill, { ...prev, gap_type: g.gap_type });
    }
  }
  return [...out.values()].slice(0, MAX_GAPS);
}

export function formatGaps(gaps: Gap[]): string {
  return gaps.map((g) => `${g.skill} (${g.gap_type})`).join("; ");
}
