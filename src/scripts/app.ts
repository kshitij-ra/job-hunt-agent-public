/**
 * npm run app
 *
 * The dashboard on this computer, with your real Sheet, at
 * http://localhost:3000 (PORT to change it). For running everything on your
 * PC with your Claude subscription (docs/run-on-your-pc.md):
 *  - it listens on 127.0.0.1 only, so only this computer can open it, and
 *    sign-in is therefore off;
 *  - buttons like Regenerate run the scripts here (RUNNER=local), using your
 *    Claude Code login; their logs are in .cache/logs/.
 * Rebuilds first when the code, config or profile changed since the last build.
 */
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { env, loadEnv } from "../lib/env";
import { REPO_ROOT } from "../lib/paths";

function buildIsStale(): boolean {
  const id = join(REPO_ROOT, ".next", "BUILD_ID");
  if (!existsSync(id)) return true;
  const built = statSync(id).mtimeMs;
  const newer = (d: string): boolean =>
    readdirSync(d, { withFileTypes: true }).some((e) => (e.isDirectory() ? newer(join(d, e.name)) : statSync(join(d, e.name)).mtimeMs > built));
  return ["src", "config", "profile", "templates"].some((d) => existsSync(join(REPO_ROOT, d)) && newer(join(REPO_ROOT, d)));
}

loadEnv();
const next = join(REPO_ROOT, "node_modules", "next", "dist", "bin", "next");
const childEnv = {
  ...process.env,
  RUNNER: env("RUNNER") ?? "local",
  AUTH_DISABLED: "true",
  // Auth.js wants a secret even with sign-in off; a throwaway one is fine.
  AUTH_SECRET: env("AUTH_SECRET") ?? randomBytes(32).toString("hex"),
  NEXT_TELEMETRY_DISABLED: "1",
};
const run = (args: string[]) => {
  const r = spawnSync(process.execPath, [next, ...args], { cwd: REPO_ROOT, stdio: "inherit", env: childEnv });
  if (r.status !== 0) process.exit(r.status ?? 1);
};

if (buildIsStale()) run(["build"]);
const port = env("PORT") ?? "3000";
console.log(`\nDashboard at http://localhost:${port} (this computer only). Ctrl+C to stop.`);
run(["start", "-H", "127.0.0.1", "-p", port]);
