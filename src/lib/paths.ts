/**
 * Absolute paths to the repo's well-known folders, independent of the cwd.
 *
 * Scripts (tsx) resolve the repo from this file's location. Inside the
 * Next.js server bundle that location is somewhere under .next/, so we fall
 * back to the working directory, which is the project root both in
 * `next start` and on Vercel. REPO_ROOT can also be set explicitly.
 */
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

function findRoot(): string {
  if (process.env.REPO_ROOT) return process.env.REPO_ROOT;
  const candidates: string[] = [];
  try {
    candidates.push(join(dirname(fileURLToPath(import.meta.url)), "..", ".."));
  } catch {
    // not a file: URL (bundled); use cwd below
  }
  candidates.push(process.cwd());
  return candidates.find((c) => existsSync(join(c, "config", "config.yaml"))) ?? process.cwd();
}

export const REPO_ROOT = findRoot();
export const PROFILE_DIR = join(REPO_ROOT, "profile");
export const CONFIG_DIR = join(REPO_ROOT, "config");
export const CACHE_DIR = join(REPO_ROOT, ".cache");
