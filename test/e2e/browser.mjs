// Shared helpers for the browser-driven e2e scripts (screens.mjs, a11y.mjs):
// start the dashboard, find a browser, discover ids to visit. Run through
// `node test/e2e/run.mjs screens|a11y`, which sets the fake-Google env.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

/** Splits argv into positionals and --flags (`--strict`, `--only=jobs`). */
export function parseArgs(argv) {
  const flags = {};
  const positional = [];
  for (const a of argv) {
    if (a.startsWith("--")) {
      const [k, v] = a.slice(2).split("=");
      flags[k] = v ?? true;
    } else positional.push(a);
  }
  return { flags, positional };
}

/**
 * Starts `next start` unless something already answers on the port (so you
 * can point these scripts at `npm run e2e -- dashboard` in another terminal).
 * Returns { base, stop }.
 */
export async function startDashboard(port = process.env.PORT ?? "3100") {
  const base = `http://localhost:${port}`;
  const up = async () => {
    try {
      return (await fetch(base + "/signin", { redirect: "manual" })).status < 500;
    } catch {
      return false;
    }
  };
  if (await up()) {
    // A server started before the last build serves pages whose files are gone: no CSS, and flows fail for no real reason.
    const html = await (await fetch(base + "/signin")).text();
    const missing = [...html.matchAll(/\/_next\/(static\/[^"?\\]+\.css)/g)].map((m) => m[1]).find((f) => !existsSync(join(root, ".next", f)));
    if (missing) throw new Error(`${base} is running an older build (${missing} is gone). Stop it and try again.`);
    return { base, stop: () => {} };
  }
  const nextBin = join(root, "node_modules", "next", "dist", "bin", "next");
  const child = spawn(process.execPath, [nextBin, "start", "-p", port], { cwd: root, env: process.env, stdio: ["ignore", "pipe", "pipe"] });
  let log = "";
  child.stdout.on("data", (d) => (log += d));
  child.stderr.on("data", (d) => (log += d));
  let exited = false;
  child.on("exit", () => (exited = true));
  for (let i = 0; i < 120; i++) {
    if (await up()) {
      return {
        base,
        stop: () => {
          // On Windows kill() leaves grandchildren; taskkill /T takes the tree.
          if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
          else child.kill();
        },
      };
    }
    if (exited) break;
    await new Promise((r) => setTimeout(r, 500));
  }
  child.kill();
  throw new Error(`The dashboard did not start on ${base}.\n${log.slice(-1500)}`);
}

/** Launches Chromium: Playwright's own download if present, else an installed Chrome or Edge. */
export async function launchBrowser() {
  const { chromium } = await import("playwright-core");
  const tries = [
    () => chromium.launch(),
    () => chromium.launch({ channel: "chrome" }),
    () => chromium.launch({ channel: "msedge" }),
  ];
  // Playwright's browsers cache may hold a build from another Playwright version.
  const cache = process.env.PLAYWRIGHT_BROWSERS_PATH ?? (process.platform === "win32" ? join(homedir(), "AppData", "Local", "ms-playwright") : join(homedir(), ".cache", "ms-playwright"));
  if (existsSync(cache)) {
    for (const d of readdirSync(cache).filter((n) => /^chromium_headless_shell-|^chromium-/.test(n)).sort().reverse()) {
      const exe = [
        join(cache, d, "chrome-headless-shell-win64", "chrome-headless-shell.exe"),
        join(cache, d, "chrome-win64", "chrome.exe"),
        join(cache, d, "chrome-win", "chrome.exe"),
        join(cache, d, "chrome-headless-shell-linux64", "chrome-headless-shell"),
        join(cache, d, "chrome-linux", "chrome"),
        join(cache, d, "chrome-linux64", "chrome"),
        join(cache, d, "chrome-mac", "Chromium.app", "Contents", "MacOS", "Chromium"),
      ].find(existsSync);
      if (exe) tries.push(() => chromium.launch({ executablePath: exe }));
    }
  }
  let last;
  for (const t of tries) {
    try {
      return await t();
    } catch (e) {
      last = e;
    }
  }
  throw new Error(`No browser found. Run: npx playwright-core install chromium\n${last?.message ?? ""}`);
}

/** First link matching a prefix on a page, e.g. the first /jobs/<id>. */
async function firstId(page, base, listPath, prefix) {
  await page.goto(base + listPath, { waitUntil: "domcontentloaded" });
  return page.evaluate((p) => {
    // List links carry `?back=`, so the id is what's left before the query.
    const ids = [...document.querySelectorAll(`a[href^="${p}"]`)].map((a) => a.getAttribute("href").slice(p.length).split(/[/?#]/)[0]);
    return ids.find(Boolean) ?? null;
  }, prefix);
}

/** The routes to visit. Routes needing an id are skipped (with a note) when the data has none. */
export async function discoverRoutes(page, base) {
  const jobId = await firstId(page, base, "/jobs", "/jobs/");
  const queueId = await firstId(page, base, "/queue", "/jobs/");
  const govtId = await firstId(page, base, "/govt", "/govt/");
  // The worst-case seed has one job with a full resume record; its Materials tab is the busiest screen.
  const resumeId = (await page.request.get(`${base}/jobs/j_w_resume`)).status() === 200 ? "j_w_resume" : jobId;
  const routes = [
    { name: "overview", path: "/" },
    { name: "jobs", path: "/jobs" },
    jobId && { name: "job-detail", path: `/jobs/${jobId}` },
    queueId && queueId !== jobId && { name: "job-detail-queue", path: `/jobs/${queueId}` },
    resumeId && { name: "job-materials", path: `/jobs/${resumeId}?tab=materials` },
    resumeId && { name: "job-description", path: `/jobs/${resumeId}?tab=description` },
    resumeId && { name: "job-activity", path: `/jobs/${resumeId}?tab=activity` },
    { name: "queue", path: "/queue" },
    { name: "followups", path: "/followups" },
    { name: "skills", path: "/skills" },
    { name: "govt", path: "/govt" },
    govtId && { name: "govt-detail", path: `/govt/${govtId}` },
    { name: "gemini", path: "/gemini" },
    { name: "settings", path: "/settings" },
    { name: "signin", path: "/signin" },
    // The component catalogue: worst-case data, open because the harness runs with sign-in off.
    { name: "dev-ui", path: "/dev/ui?dev=1&data=worst" },
  ].filter(Boolean);
  if (!jobId) console.warn("No job links on /jobs; skipping job detail.");
  if (!govtId) console.warn("No notice links on /govt; skipping notice detail.");
  return routes;
}

export async function settle(page) {
  await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
}
