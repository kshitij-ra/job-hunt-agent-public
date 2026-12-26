/**
 * The browser that prints HTML resumes to PDF.
 *
 * Order: RESUME_BROWSER_PATH (an explicit choice wins), then an installed
 * Edge or Chrome (your PC, GitHub's Ubuntu runners), then
 * @sparticuz/chromium on serverless hosts (Vercel), where no browser is
 * installed. There is no non-browser fallback: every PDF comes from Chromium
 * and one HTML template, so it looks the same everywhere.
 *
 * One browser is shared while anything holds it (`withBrowser`): the daily
 * pass renders many resumes on one launch, and a single dashboard re-render
 * launches and closes its own, so no process outlives a serverless request.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Browser } from "playwright-core";
import { loadEnv } from "../env";

type Env = Record<string, string | undefined>;

export type BrowserChoice = { kind: "local"; path: string; source: string } | { kind: "serverless" };

/** True on hosts with no installed browser, where @sparticuz/chromium is used. */
export function isServerless(e: Env = process.env): boolean {
  return Boolean(e.VERCEL || e.AWS_LAMBDA_FUNCTION_NAME);
}

/** Where Edge and Chrome install themselves, per platform, in preference order. */
export function browserCandidates(platform: NodeJS.Platform = process.platform, e: Env = process.env): { source: string; path: string }[] {
  if (platform === "win32") {
    const roots = [e["PROGRAMFILES(X86)"] ?? "C:\\Program Files (x86)", e.PROGRAMFILES ?? "C:\\Program Files", e.LOCALAPPDATA].filter((r): r is string => Boolean(r));
    return [
      ...roots.map((r) => ({ source: "Edge", path: join(r, "Microsoft", "Edge", "Application", "msedge.exe") })),
      ...roots.map((r) => ({ source: "Chrome", path: join(r, "Google", "Chrome", "Application", "chrome.exe") })),
    ];
  }
  if (platform === "darwin") {
    return [
      { source: "Edge", path: "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge" },
      { source: "Chrome", path: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" },
    ];
  }
  return [
    { source: "Edge", path: "/usr/bin/microsoft-edge" },
    { source: "Edge", path: "/usr/bin/microsoft-edge-stable" },
    { source: "Chrome", path: "/usr/bin/google-chrome" },
    { source: "Chrome", path: "/usr/bin/google-chrome-stable" },
    { source: "Chromium", path: "/usr/bin/chromium" },
    { source: "Chromium", path: "/usr/bin/chromium-browser" },
  ];
}

export function findBrowser(o: { platform?: NodeJS.Platform; env?: Env; exists?: (p: string) => boolean } = {}): BrowserChoice | null {
  const e = o.env ?? process.env;
  const exists = o.exists ?? existsSync;
  const override = e.RESUME_BROWSER_PATH?.trim();
  if (override) return exists(override) ? { kind: "local", path: override, source: "RESUME_BROWSER_PATH" } : null;
  const found = browserCandidates(o.platform, e).find((c) => exists(c.path));
  if (found) return { kind: "local", ...found };
  return isServerless(e) ? { kind: "serverless" } : null;
}

export const NO_BROWSER_MESSAGE =
  "No browser found to print the resume. Install Microsoft Edge or Google Chrome, or set RESUME_BROWSER_PATH to a Chromium-based browser. " +
  "On a host with no browser, re-render on your PC (npm run app), or set materials.template to classic in config.yaml.";

async function launch(): Promise<Browser> {
  loadEnv(); // so RESUME_BROWSER_PATH in .env counts
  const override = process.env.RESUME_BROWSER_PATH?.trim();
  const choice = findBrowser();
  if (!choice) throw new Error(override ? `RESUME_BROWSER_PATH (${override}) does not exist. ${NO_BROWSER_MESSAGE}` : NO_BROWSER_MESSAGE);
  const { chromium } = await import("playwright-core");
  if (choice.kind === "local") return chromium.launch({ executablePath: choice.path, headless: true });
  try {
    // Only imported here, so local runs never load the 60 MB serverless build.
    const serverless = (await import("@sparticuz/chromium")).default;
    return await chromium.launch({ executablePath: await serverless.executablePath(), args: serverless.args, headless: true });
  } catch (e) {
    throw new Error(`Couldn't start the serverless browser (${(e as Error).message}). ${NO_BROWSER_MESSAGE}`);
  }
}

let shared: Promise<Browser> | null = null;
let holders = 0;

/** Runs fn with the shared browser, launching it if needed; the last holder to finish closes it. */
export async function withBrowser<T>(fn: (browser: Browser) => Promise<T>): Promise<T> {
  holders++;
  try {
    shared ??= launch();
    let browser: Browser;
    try {
      browser = await shared;
    } catch (e) {
      shared = null; // let the next caller try again (e.g. after installing a browser)
      throw e;
    }
    if (!browser.isConnected()) {
      shared = launch();
      browser = await shared;
    }
    return await fn(browser);
  } finally {
    holders--;
    if (holders === 0) await closeBrowser();
  }
}

/**
 * Keeps the shared browser open across everything fn renders, without
 * launching one up front: the first render launches it, and it closes when
 * fn ends. For passes that render several resumes.
 */
export async function holdBrowser<T>(fn: () => Promise<T>): Promise<T> {
  holders++;
  try {
    return await fn();
  } finally {
    holders--;
    if (holders === 0) await closeBrowser();
  }
}

/** Closes the shared browser if one is open. Safe to call any time. */
export async function closeBrowser(): Promise<void> {
  const b = shared;
  shared = null;
  if (!b) return;
  try {
    await (await b).close();
  } catch {
    // never launched or already gone
  }
}
