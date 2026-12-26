// Builds the fake Sheet and Drive from test/fixtures/ui-worst-case.ts,
// with no pipeline and no network. Run through `node test/e2e/run.mjs seed worst|scale`
// (which starts this with tsx so it can import the TypeScript fixture).
//
// It REPLACES .cache/e2e/state.json. Headers come from src/lib/schema.ts, in
// the same order `sheet:setup` writes them.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { TABS } from "../../src/lib/schema";
import { buildWorstCase } from "../fixtures/ui-worst-case";

const state = process.env.MOCK_STATE;
if (!state) throw new Error("seed-worst.mjs: MOCK_STATE is not set; run it through test/e2e/run.mjs");
const scale = process.argv[2] === "scale";
const data = buildWorstCase({ extraJobs: scale ? 1284 : 0 });

const sheets = {};
let nextId = 1;
for (const [tab, cols] of Object.entries(TABS)) {
  const headers = cols.map((c) => c.name);
  const rows = data[tab] ?? [];
  sheets[tab] = { sheetId: nextId++, values: [headers, ...rows.map((r) => headers.map((h) => r[h] ?? ""))] };
}

// Drive: Job Hunt / Jobs / "<company> – <title> (<id>)" / resume.json, the
// folder layout src/lib/drive.ts looks for. Keyed by id: that is how the fake Drive finds a file.
const FOLDER = "application/vnd.google-apps.folder";
const rec = data.resumeRecord;
const files = {
  root: { id: "root", name: "Job Hunt", mimeType: FOLDER },
  jobs: { id: "jobs", name: "Jobs", mimeType: FOLDER, parents: ["root"] },
  jobf: { id: "jobf", name: `${rec.company} – ${rec.title}`.slice(0, 90) + ` (${data.resumeJobId})`, mimeType: FOLDER, parents: ["jobs"] },
  rjson: { id: "rjson", name: "resume.json", mimeType: "application/json", parents: ["jobf"], content: JSON.stringify(rec, null, 2) },
};

mkdirSync(dirname(state), { recursive: true });
writeFileSync(state, JSON.stringify({ sheets, nextId, calls: {}, drive: { files, n: 10 } }));
console.log(`Seeded ${scale ? "worst + scale" : "worst"} data into ${state}`);
for (const [tab, s] of Object.entries(sheets)) console.log(`  ${tab}: ${s.values.length - 1} rows`);
console.log("1 resume record in fake Drive. Next: npm run e2e -- dashboard");
