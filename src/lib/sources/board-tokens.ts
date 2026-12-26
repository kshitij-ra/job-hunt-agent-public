/** Guesses at a company's job-board token from its name (used by companies:resolve). Pure. */
export function tokenCandidates(name: string): string[] {
  const base = name.toLowerCase().replace(/&/g, "and");
  const words = base.replace(/\b(pvt|private|ltd|limited|inc|llc|technologies|technology|india)\b/g, "").replace(/[^a-z0-9 ]/g, " ").trim().split(/\s+/).filter(Boolean);
  return [...new Set([words.join(""), words.join("-"), words[0], base.replace(/[^a-z0-9]/g, ""), `${words.join("")}hq`, `${words.join("")}inc`])].filter(Boolean);
}

/**
 * SmartRecruiters company ids are case-sensitive ("Freshworks", "LinkedIn3"), so
 * lower-case guesses miss. Try the name as written, then each word capitalised.
 */
export function smartRecruitersCandidates(name: string): string[] {
  const words = name.replace(/&/g, " and ").replace(/[^A-Za-z0-9 ]/g, " ").trim().split(/\s+/).filter(Boolean);
  const cap = (w: string) => w[0].toUpperCase() + w.slice(1);
  return [...new Set([words.join(""), words.map(cap).join(""), words[0], ...tokenCandidates(name)])].filter(Boolean);
}
