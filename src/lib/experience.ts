/**
 * Parses profile/experience-bank.md into entries with stable ids.
 *
 *   ## <section-id> | <Employer or section name>
 *   ### <entry-id> | <title>
 *   - ownership: ...
 *   - skills: a, b, c
 *   - metrics: ...
 *   - bullets:
 *     - raw bullet
 *
 * Every tailored bullet must cite entry ids from here; the truth-check
 * verifies numbers and technologies against the cited entries.
 */
export interface ExperienceEntry {
  id: string;
  title: string;
  /** Employer id from facts.yaml, or "projects" / "learned". */
  section: string;
  ownership: string;
  period: string;
  link: string;
  skills: string[];
  metrics: string;
  bullets: string[];
  /** Everything in the entry as one string (for claim checks). */
  text: string;
}

export function parseExperienceBank(md: string): ExperienceEntry[] {
  const lines = md.replace(/<!--[\s\S]*?-->/g, "").split("\n");
  const entries: ExperienceEntry[] = [];
  let section = "";
  let cur: ExperienceEntry | null = null;
  let inBullets = false;
  const push = () => {
    if (cur) {
      cur.text = [cur.title, cur.ownership, cur.metrics, cur.skills.join(", "), ...cur.bullets].join("\n");
      entries.push(cur);
    }
  };
  for (const raw of lines) {
    const line = raw.replace(/\s+$/, "");
    const h2 = line.match(/^##\s+([a-z0-9-]+)\s*\|\s*(.+)$/i);
    const h3 = line.match(/^###\s+([a-z0-9.-]+)\s*\|\s*(.+)$/i);
    if (h2 && !line.startsWith("###")) {
      push();
      cur = null;
      section = h2[1].toLowerCase();
      continue;
    }
    if (h3) {
      push();
      cur = { id: h3[1].toLowerCase(), title: h3[2].trim(), section, ownership: "", period: "", link: "", skills: [], metrics: "", bullets: [], text: "" };
      inBullets = false;
      continue;
    }
    if (!cur) continue;
    const field = line.match(/^-\s*([a-z_]+)\s*:\s*(.*)$/i);
    if (field && !/^\s{2,}/.test(raw)) {
      const [, key, value] = field;
      const v = value.trim().replace(/^"(.*)"$/, "$1");
      inBullets = key.toLowerCase() === "bullets";
      switch (key.toLowerCase()) {
        case "ownership": cur.ownership = v; break;
        case "period": cur.period = v; break;
        case "link": cur.link = v; break;
        case "metrics": cur.metrics = v; break;
        case "skills": cur.skills = v.split(/[,;]/).map((s) => s.trim()).filter(Boolean); break;
        case "evidence": cur.metrics = [cur.metrics, v].filter(Boolean).join("; "); break;
      }
      continue;
    }
    const bullet = line.match(/^\s+-\s+(.+)$/);
    if (bullet && inBullets) cur.bullets.push(bullet[1].trim());
  }
  push();
  return entries;
}
