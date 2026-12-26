/**
 * Where the Settings page reads and saves config/config.yaml.
 *
 * With GITHUB_TOKEN + GITHUB_REPO set (Vercel, or a local
 * dashboard with RUNNER=github) the file on the default branch is the one
 * that counts: GitHub Actions runs from it and Vercel redeploys from it. So
 * the page reads it from GitHub and a save is one commit there.
 * Without them (a purely local setup) it reads and writes the local file.
 *
 * `version` guards against lost updates: the blob sha on GitHub, a content
 * hash locally. A save based on an older version is refused.
 */
import { createHash } from "node:crypto";
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { getRepoFile, githubConfigured, putRepoFile, RepoConflictError } from "./github";
import { REPO_ROOT } from "./paths";

export const CONFIG_REPO_PATH = "config/config.yaml";
const LOCAL = join(REPO_ROOT, CONFIG_REPO_PATH);

export type ConfigSource = "github" | "local";

export class StaleSettingsError extends Error {}

const hash = (s: string) => createHash("sha1").update(s).digest("hex");

export function configSource(): ConfigSource {
  return githubConfigured() ? "github" : "local";
}

export async function readConfigText(): Promise<{ text: string; version: string; source: ConfigSource }> {
  if (configSource() === "github") {
    const { text, sha } = await getRepoFile(CONFIG_REPO_PATH);
    return { text, version: sha, source: "github" };
  }
  const text = readFileSync(LOCAL, "utf8");
  return { text, version: hash(text), source: "local" };
}

export async function saveConfigText(text: string, version: string, message: string): Promise<ConfigSource> {
  if (configSource() === "github") {
    try {
      await putRepoFile(CONFIG_REPO_PATH, text, message, version);
    } catch (e) {
      if (e instanceof RepoConflictError) throw new StaleSettingsError(e.message);
      throw e;
    }
    return "github";
  }
  if (hash(readFileSync(LOCAL, "utf8")) !== version) throw new StaleSettingsError("config.yaml changed since the page was opened");
  // Write a temp file then rename, so a crash never leaves half a config.
  writeFileSync(`${LOCAL}.tmp`, text);
  renameSync(`${LOCAL}.tmp`, LOCAL);
  return "local";
}
