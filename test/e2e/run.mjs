#!/usr/bin/env node
// End-to-end smoke test with no accounts: the real scripts and dashboard run
// against fake Google Sheets, Drive and Gemini (test/e2e/mock-google.mjs).
// Job boards are real, so this needs internet. See test/e2e/README.md.
//
//   node test/e2e/run.mjs demo        pipeline (if no data yet) + demo states + dashboard (npm run demo)
//   node test/e2e/run.mjs pipeline    sheet:setup + daily (discover, score, materials)
//   node test/e2e/run.mjs materials [id]  offline: worst-case data + materials for one job (template from config)
//   node test/e2e/run.mjs seed        add demo states (applied, interview, follow-up due, ...)
//   node test/e2e/run.mjs seed worst  replace the fake data with the worst-case set (no network, no pipeline)
//   node test/e2e/run.mjs seed scale  the worst-case set plus 1,284 synthetic jobs
//   node test/e2e/run.mjs screens [label]  screenshots of every page (needs a browser)
//   node test/e2e/run.mjs flows           click through the main flows on a fresh worst-case seed (needs a browser)
//   node test/e2e/run.mjs a11y [--strict|--update]  axe-core on every page, both themes
//   node test/e2e/run.mjs dashboard   next start on :3100 against the same fake data
//   node test/e2e/run.mjs report      summarise the fake Sheet and Drive
//   node test/e2e/run.mjs reset       delete the fake data
import { spawnSync } from "node:child_process";
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const dir = join(root, ".cache", "e2e");
const state = join(dir, "state.json");
mkdirSync(dir, { recursive: true });

// A throwaway key generated per run: the Sheets client signs a JWT with it,
// and the fake token endpoint accepts anything. Nothing secret is stored.
const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
const env = {
  ...process.env,
  MOCK_STATE: state,
  REPO_ROOT: root,
  // A file:// URL works on Windows too (a bare C:\\ path doesn't), and has no spaces.
  NODE_OPTIONS: `--import ${pathToFileURL(join(root, "test", "e2e", "mock-google.mjs")).href}`,
  GOOGLE_SHEET_ID: "fake-sheet",
  GOOGLE_SERVICE_ACCOUNT_JSON: JSON.stringify({ client_email: "bot@fake.iam.gserviceaccount.com", private_key: privateKey }),
  GOOGLE_OAUTH_CLIENT_ID: "fake",
  GOOGLE_OAUTH_CLIENT_SECRET: "fake",
  GOOGLE_OAUTH_REFRESH_TOKEN: "fake",
  GOOGLE_DRIVE_FOLDER_ID: "",
  // The default provider, with test/e2e/fake-claude.mjs as the CLI.
  // E2E_LLM=gemini runs the same flow through the fake Gemini API instead.
  LLM_PROVIDER: process.env.E2E_LLM ?? "claude-code",
  CLAUDE_BIN: join(root, "test", "e2e", "fake-claude.mjs"),
  GEMINI_API_KEY: "fake",
  GEMINI_MODELS: "fake-gemini",
  LLM_MIN_INTERVAL_MS: "0",
  ADZUNA_APP_ID: "",
  ADZUNA_APP_KEY: "",
  GITHUB_TOKEN: "",
  GITHUB_REPO: "",
};
// Empty strings would still count as "set" for some checks; drop them.
for (const k of Object.keys(env)) if (env[k] === "") delete env[k];

const run = (cmd, args, extra = {}) => {
  console.log(`\n$ ${cmd} ${args.join(" ")}`);
  // npx is npx.cmd on Windows, which needs a shell.
  const r = spawnSync(cmd, args, { cwd: root, stdio: "inherit", env: { ...env, ...extra }, shell: process.platform === "win32" });
  if (r.status !== 0) process.exit(r.status ?? 1);
};

function report() {
  if (!existsSync(state)) return console.log("No fake data yet. Run: node test/e2e/run.mjs pipeline");
  const st = JSON.parse(readFileSync(state, "utf8"));
  const rows = (tab) => {
    const [h, ...vals] = st.sheets[tab]?.values ?? [[]];
    return vals.map((v) => Object.fromEntries(h.map((k, i) => [k, v[i] ?? ""])));
  };
  const jobs = rows("jobs");
  const tally = (key) => Object.entries(jobs.reduce((m, r) => ((m[r[key] || "(empty)"] = (m[r[key] || "(empty)"] ?? 0) + 1), m), {})).map(([k, v]) => `${k}=${v}`).join(" ");
  console.log(`\nFake Sheet: ${Object.keys(st.sheets).join(", ")}`);
  console.log(`  jobs: ${jobs.length} rows | status: ${tally("status")}`);
  console.log(`  materials_status: ${tally("materials_status")} | truth_check: ${tally("truth_check")}`);
  console.log(`  skills: ${rows("skills").length} | history: ${rows("history").length} | runs: ${rows("runs").length}`);
  console.log(`  ctc_basis: ${tally("ctc_basis")} | ctc tab: ${st.sheets.ctc ? rows("ctc").length : 0} row(s)`);
  const govt = st.sheets.govt_jobs ? rows("govt_jobs") : [];
  const gt = (key) => Object.entries(govt.reduce((m, r) => ((m[r[key] || "(empty)"] = (m[r[key] || "(empty)"] ?? 0) + 1), m), {})).map(([k, v]) => `${k}=${v}`).join(" ");
  console.log(`  govt_jobs: ${govt.length} rows | status: ${gt("status")} | eligibility: ${gt("eligibility")} | doc_status: ${gt("doc_status")} | kits: ${govt.filter((r) => r.kit_link).length}`);
  const files = Object.values(st.drive?.files ?? {});
  console.log(`Fake Drive: ${files.length} files/folders, e.g. ${files.filter((f) => /\.pdf$/.test(f.name ?? "")).slice(0, 2).map((f) => f.name).join(", ") || "(no PDFs yet)"}`);
  console.log(`API calls: ${JSON.stringify(st.calls)}`);
}

// ---------------------------------------------------------------- demo states
/**
 * A pipeline run leaves most jobs "new". This moves a few through the rest of
 * the life cycle (queue, applied, follow-up due, interview, rejected, needs_me;
 * govt ready/applied) so every dashboard page has something to show.
 * Only the fake Sheet in .cache/e2e is touched.
 */
function seed() {
  if (!existsSync(state)) return console.log("No fake data yet. Run: npm run e2e -- pipeline");
  const st = JSON.parse(readFileSync(state, "utf8"));
  const day = (offset) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
  const tab = (name) => {
    const values = st.sheets[name]?.values ?? [[]];
    const h = values[0];
    const rows = values.slice(1);
    const set = (row, field, value) => {
      const i = h.indexOf(field);
      if (i >= 0) row[i] = value;
    };
    const get = (row, field) => row[h.indexOf(field)] ?? "";
    return { rows, set, get };
  };
  const jobs = tab("jobs");
  const scored = [...jobs.rows].filter((r) => jobs.get(r, "ai_score")).sort((a, b) => Number(jobs.get(b, "ai_score")) - Number(jobs.get(a, "ai_score")));
  const withMaterials = jobs.rows.find((r) => jobs.get(r, "materials_status") === "ready");
  const others = scored.filter((r) => r !== withMaterials && jobs.get(r, "status") !== "excluded");
  const apply = (row, values) => {
    if (!row) return false;
    for (const [k, v] of Object.entries(values)) jobs.set(row, k, v);
    jobs.set(row, "notes", "[demo data]");
    jobs.set(row, "last_updated", new Date().toISOString());
    return true;
  };
  const done = [
    apply(withMaterials, { status: "ready_to_apply", materials_status: "approved" }) && "ready_to_apply (approved materials)",
    apply(others[0], { status: "applied", applied_date: day(-10), follow_up_date: day(-3), follow_up_count: "0" }) && "applied, follow-up due",
    apply(others[1], { status: "interview", applied_date: day(-20), response_date: day(-12), follow_up_date: day(-13) }) && "interview",
    apply(others[2], { status: "rejected", applied_date: day(-25), response_date: day(-15), follow_up_date: day(-18) }) && "rejected",
    apply(others[3], { status: "needs_me", needs_me_reason: "Workday: create an account on the company portal" }) && "needs_me",
  ].filter(Boolean);

  const govt = tab("govt_jobs");
  const eligible = govt.rows.filter((r) => govt.get(r, "kit_link"));
  if (eligible[0]) govt.set(eligible[0], "status", "ready_to_apply");
  if (eligible[1]) {
    govt.set(eligible[1], "status", "applied");
    govt.set(eligible[1], "applied_date", day(-2));
    govt.set(eligible[1], "application_no", "DEMO-REG-2026-0042");
  }
  const skills = tab("skills");
  if (skills.rows[0]) skills.set(skills.rows[0], "status", "learning");
  writeFileSync(state, JSON.stringify(st));
  console.log(`Demo states added: ${[...done, eligible[0] && "govt ready_to_apply", eligible[1] && "govt applied", skills.rows[0] && "skill learning"].filter(Boolean).join("; ")}`);
}

/** True if any source file is newer than the last dashboard build. */
function buildIsStale() {
  const id = join(root, ".next", "BUILD_ID");
  if (!existsSync(id)) return true;
  const built = statSync(id).mtimeMs;
  const newer = (d) => readdirSync(d, { withFileTypes: true }).some((e) => (e.isDirectory() ? newer(join(d, e.name)) : statSync(join(d, e.name)).mtimeMs > built));
  return newer(join(root, "src")) || ["config", "profile", "templates"].some((d) => existsSync(join(root, d)) && newer(join(root, d)));
}

// A throwaway AUTH_SECRET keeps Auth.js quiet; sign-in itself is disabled.
// RUNNER=local: Generate / Regenerate / Re-score / Read again run here,
// through the fake Claude CLI, like `npm run app` on your PC.
const dashboardEnv = () => ({ MOCK_WINDOW: "0", AUTH_DISABLED: "true", AUTH_SECRET: randomBytes(32).toString("hex"), NEXT_TELEMETRY_DISABLED: "1", RUNNER: process.env.RUNNER ?? "local" });

function build() {
  // Build without the mock: it isn't needed at build time.
  if (buildIsStale()) run("npx", ["next", "build"], { NODE_OPTIONS: "" });
}

/** screens.mjs / a11y.mjs start (and stop) their own dashboard server on the same fake data. */
function browserScript(script, args) {
  if (!existsSync(state)) {
    console.log("No fake data yet. Run: npm run e2e -- seed worst   (offline)  or  npm run e2e -- pipeline");
    process.exit(1);
  }
  build();
  run("node", [join("test", "e2e", script), ...args], dashboardEnv());
}

function dashboard() {
  build();
  const port = process.env.PORT ?? "3100";
  console.log(`\nDashboard (sign-in disabled, FAKE data) at http://localhost:${port} — Ctrl+C to stop`);
  run("npx", ["next", "start", "-p", port], dashboardEnv());
}

const mode = process.argv[2] ?? "pipeline";
if (mode === "reset") {
  rmSync(dir, { recursive: true, force: true });
  console.log("Deleted .cache/e2e");
} else if (mode === "pipeline") {
  run("npx", ["tsx", "src/scripts/sheet-setup.ts"]);
  run("npx", ["tsx", "src/scripts/daily.ts", "--limit", process.argv[3] ?? "8", "--govt-listings", "6", "--govt-limit", "3"]);
  report();
  console.log("\nLocal copies of generated files are in out/<job id>/. Next: npm run e2e -- dashboard");
} else if (mode === "demo") {
  if (!existsSync(state)) {
    run("npx", ["tsx", "src/scripts/sheet-setup.ts"]);
    run("npx", ["tsx", "src/scripts/daily.ts", "--limit", "8", "--govt-listings", "6", "--govt-limit", "3"]);
    seed();
  }
  report();
  dashboard();
} else if (mode === "materials") {
  // Offline: the worst-case fake Sheet, then the real materials script for one
  // shortlisted job with the configured template (hybrid = a real browser
  // print), and a check that its PDF reached the fake Drive.
  run("npx", ["tsx", join("test", "e2e", "seed-worst.mjs"), "worst"]);
  const st = JSON.parse(readFileSync(state, "utf8"));
  const [h, ...rows] = st.sheets.jobs.values;
  const col = (r, k) => r[h.indexOf(k)] ?? "";
  const job = process.argv[3] ?? col(rows.find((r) => col(r, "status") === "shortlisted" && /^(none)?$/.test(col(r, "materials_status"))) ?? rows[0], "id");
  run("npx", ["tsx", "src/scripts/materials.ts", "--ids", job]);
  const after = JSON.parse(readFileSync(state, "utf8"));
  const pdfs = Object.values(after.drive?.files ?? {}).filter((f) => /\.pdf$/.test(f.name ?? ""));
  if (!pdfs.length) {
    console.error(`FAIL: no resume PDF uploaded to the fake Drive for ${job}`);
    process.exit(1);
  }
  console.log(`\nOK: ${pdfs.length} PDF(s) in the fake Drive for ${job}: ${pdfs.map((f) => f.name).join(", ")}`);
} else if (mode === "seed" && (process.argv[3] === "worst" || process.argv[3] === "scale")) {
  // tsx so the seed can import the TypeScript fixture and schema.
  run("npx", ["tsx", join("test", "e2e", "seed-worst.mjs"), process.argv[3]]);
} else if (mode === "seed") {
  seed();
} else if (mode === "screens") {
  browserScript("screens.mjs", process.argv.slice(3));
} else if (mode === "flows") {
  // The flows change data, so each run starts from the same worst-case seed.
  run("npx", ["tsx", join("test", "e2e", "seed-worst.mjs"), "worst"]);
  browserScript("flows.mjs", process.argv.slice(3));
} else if (mode === "a11y") {
  browserScript("a11y.mjs", process.argv.slice(3));
} else if (mode === "dashboard") {
  dashboard();
} else if (mode === "report") {
  report();
} else {
  console.error("usage: node test/e2e/run.mjs demo | pipeline [limit] | materials [id] | seed [worst|scale] | screens [label] | a11y [--strict|--update] | flows | dashboard | report | reset");
  process.exit(2);
}
