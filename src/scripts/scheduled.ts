/**
 * npm run daily:scheduled
 *
 * What your PC's scheduler runs (set it up with `npm run schedule`). It runs
 * the daily pipeline at most once per calendar day, so a "daily at 07:40"
 * trigger and an "at log-on" catch-up trigger don't double up, and writes the
 * output to .cache/logs/daily-<date>.log (kept for 30 days).
 * Extra arguments go to `npm run daily`; --force runs even if today's is done.
 */
import { spawn } from "node:child_process";
import { createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CACHE_DIR, REPO_ROOT } from "../lib/paths";

const args = process.argv.slice(2);
const force = args.includes("--force");
const today = new Date().toLocaleDateString("en-CA"); // local YYYY-MM-DD
const marker = join(CACHE_DIR, "last-daily-run");
const logs = join(CACHE_DIR, "logs");
mkdirSync(logs, { recursive: true });

if (!force && existsSync(marker) && readFileSync(marker, "utf8").trim() === today) {
  console.log(`The daily run already finished today (${today}). Use --force to run it again.`);
  process.exit(0);
}
for (const f of readdirSync(logs)) {
  const p = join(logs, f);
  if (Date.now() - statSync(p).mtimeMs > 30 * 86_400_000) unlinkSync(p);
}

const logFile = join(logs, `daily-${today}.log`);
const log = createWriteStream(logFile, { flags: "a" });
log.write(`\n===== ${new Date().toISOString()} daily run =====\n`);
const child = spawn(process.execPath, [join(REPO_ROOT, "node_modules", "tsx", "dist", "cli.mjs"), join(REPO_ROOT, "src", "scripts", "daily.ts"), ...args.filter((a) => a !== "--force")], {
  cwd: REPO_ROOT,
  stdio: ["ignore", "pipe", "pipe"],
});
for (const s of [child.stdout, child.stderr]) {
  s.on("data", (d) => {
    process.stdout.write(d);
    log.write(d);
  });
}
child.on("close", (code) => {
  log.write(`===== exit ${code} =====\n`);
  log.end();
  if (code === 0) writeFileSync(marker, today);
  console.log(`Log: ${logFile}`);
  process.exit(code ?? 1);
});
