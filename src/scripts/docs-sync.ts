/**
 * npm run docs:sync
 *
 * Copies the instructions and inputs other agents need into Google Drive as
 * Google Docs, under "Job Hunt/Instructions". Gemini Task reads them from
 * there. Re-run after editing any of these files; the Docs (and their links)
 * are updated in place.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ensureFolder, folderLink, rootFolder, upsertMarkdownDoc } from "../lib/drive";
import { loadEnv } from "../lib/env";
import { REPO_ROOT } from "../lib/paths";

const read = (f: string) => readFileSync(join(REPO_ROOT, f), "utf8").replace(/<!--[\s\S]*?-->/g, "").trim();
const yamlDoc = (title: string, f: string) => `# ${title}\n\nSource: \`${f}\` in the job-hunt-agent repository.\n\n\`\`\`yaml\n${read(f)}\n\`\`\`\n`;

async function main() {
  loadEnv();
  const root = await rootFolder();
  const folder = await ensureFolder("Instructions", root);
  const docs: [string, string][] = [
    ["Rubric", read("rubric.md")],
    ["Search instructions", read("search-instructions.md")],
    ["Search config", yamlDoc("Search config", "config/config.yaml")],
    ["Companies", yamlDoc("Companies", "config/companies.yaml")],
    [
      "Candidate profile",
      [
        "# Candidate profile",
        "Use only this document to judge the candidate. Everything in it is true; nothing outside it may be assumed.",
        yamlDoc("Verified facts (facts.yaml)", "profile/facts.yaml").replace(/^# /, "## "),
        "## Master resume\n\n" + read("profile/resume.md").replace(/^#/gm, "###"),
        "## Experience bank\n\n" + read("profile/experience-bank.md").replace(/^#/gm, "###"),
        "## Answers bank\n\n" + read("profile/answers-bank.md").replace(/^#/gm, "###"),
      ].join("\n\n"),
    ],
  ];
  for (const [name, md] of docs) {
    const link = await upsertMarkdownDoc(folder, name, md);
    console.log(`${name.padEnd(20)} ${link}`);
  }
  console.log(`\nFolder: ${await folderLink(folder)}`);
}

main().catch((e) => {
  console.error(e.message ?? e);
  process.exit(1);
});
