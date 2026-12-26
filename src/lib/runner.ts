/**
 * Where the dashboard's on-demand work runs (regenerate materials, re-score,
 * re-read a government notice, mark a skill learned):
 *  - RUNNER=local: on this computer. The dashboard (`npm run app`) starts the
 *    script itself, which then uses your Claude Code login. Logs go to
 *    .cache/logs/. Only works when the dashboard runs on the same machine.
 *  - otherwise: GitHub Actions (on-demand.yml) via GITHUB_TOKEN/GITHUB_REPO.
 */
import { spawn } from "node:child_process";
import { appendFileSync, mkdirSync, openSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { env } from "./env";
import { appendToRepoFile, dispatchOnDemand, githubConfigured, type OnDemandAction, type OnDemandExtra } from "./github";
import { CACHE_DIR, PROFILE_DIR, REPO_ROOT } from "./paths";

export const runsLocally = (): boolean => env("RUNNER") === "local";
export const onDemandConfigured = (): boolean => runsLocally() || githubConfigured();
export const NOT_CONFIGURED = "On-demand runs aren't set up (set RUNNER=local for the dashboard on your PC, or GITHUB_TOKEN and GITHUB_REPO for GitHub Actions)";

/** The script and arguments for one action; the same as on-demand.yml. */
export function onDemandCommand(action: OnDemandAction, ids: string[], instructions = "", extra: OnDemandExtra = {}): { script: string; args: string[] } {
  const list = ids.join(",");
  switch (action) {
    case "materials":
      return { script: "materials", args: ["--ids", list, ...(instructions ? ["--instructions", instructions.slice(0, 2000)] : [])] };
    case "render":
      return { script: "materials", args: ["--ids", list, "--render-only"] };
    case "rescore":
      return { script: "daily", args: ["--no-discover", "--ids", list] };
    case "govt":
      return { script: "govt", args: ["--ids", list] };
    case "gemini":
      // Locally the pasted table is a file (ids[0]); on Actions the workflow writes it to a file itself.
      return { script: "import-gemini", args: ["--file", ids[0], ...(extra.dryRun ? ["--dry-run"] : [])] };
  }
}

/** Starts an action locally (in the background) or on GitHub Actions. */
export async function runOnDemand(action: OnDemandAction, ids: string[], instructions = "", extra: OnDemandExtra = {}): Promise<void> {
  if (!runsLocally()) return dispatchOnDemand(action, ids, instructions, extra);
  if (action === "gemini") {
    const dir = join(CACHE_DIR, "gemini");
    mkdirSync(dir, { recursive: true });
    const file = join(dir, `paste-${new Date().toISOString().replace(/[:.]/g, "-")}.md`);
    writeFileSync(file, extra.text ?? "");
    ids = [file];
  }
  const { script, args } = onDemandCommand(action, ids, instructions, extra);
  const logs = join(CACHE_DIR, "logs");
  mkdirSync(logs, { recursive: true });
  const log = openSync(join(logs, `on-demand-${new Date().toISOString().replace(/[:.]/g, "-")}-${action}.log`), "a");
  // Node + tsx directly (no shell), so instructions text is never parsed by a shell.
  const child = spawn(process.execPath, [join(REPO_ROOT, "node_modules", "tsx", "dist", "cli.mjs"), join(REPO_ROOT, "src", "scripts", `${script}.ts`), ...args], {
    cwd: REPO_ROOT,
    detached: true,
    stdio: ["ignore", log, log],
    windowsHide: true,
    env: { ...process.env, ACTOR: "dashboard" },
  });
  child.unref();
}

/** Adds a "learned" entry to the experience bank: the local file, or a commit on GitHub. */
export async function appendToExperienceBank(text: string, message: string): Promise<"local" | "github"> {
  if (runsLocally()) {
    const file = join(PROFILE_DIR, "experience-bank.md");
    writeFileSync(file, readFileSync(file, "utf8").replace(/\s*$/, "\n"));
    appendFileSync(file, text);
    return "local";
  }
  await appendToRepoFile("profile/experience-bank.md", text, message);
  return "github";
}
