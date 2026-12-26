/** npm run docs:schema — regenerates docs/sheet-schema.md from src/lib/schema.ts. */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { REPO_ROOT } from "../lib/paths";
import { schemaMarkdown } from "../lib/schema-doc";

const file = join(REPO_ROOT, "docs", "sheet-schema.md");
writeFileSync(file, schemaMarkdown());
console.log(`Wrote ${file}`);
