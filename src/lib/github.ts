/**
 * GitHub REST calls used by the dashboard:
 *  - trigger the on-demand workflow (regenerate materials, re-score)
 *  - commit profile/experience-bank.md when you mark a skill learned
 *
 * Env: GITHUB_TOKEN — a fine-grained personal access token for this one repo
 * with "Actions: read & write" and "Contents: read & write";
 * GITHUB_REPO — "owner/repo". Setup: docs/deploy-dashboard.md.
 */
import { env } from "./env";

export function githubConfigured(): boolean {
  return Boolean(env("GITHUB_TOKEN") && env("GITHUB_REPO"));
}

async function gh(path: string, init: RequestInit = {}): Promise<Response> {
  const token = env("GITHUB_TOKEN");
  const repo = env("GITHUB_REPO");
  if (!token || !repo) throw new Error("GITHUB_TOKEN and GITHUB_REPO are not set");
  const res = await fetch(`https://api.github.com/repos/${repo}${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${token}`,
      accept: "application/vnd.github+json",
      "x-github-api-version": "2022-11-28",
      "content-type": "application/json",
      ...init.headers,
    },
  });
  if (!res.ok) throw new Error(`GitHub ${init.method ?? "GET"} ${path}: HTTP ${res.status} ${(await res.text()).slice(0, 300)}`);
  return res;
}

export type OnDemandAction = "materials" | "render" | "rescore" | "govt" | "gemini";

/** workflow_dispatch allows 65,535 characters for all inputs together; the pasted Gemini table gets most of that. */
export const GEMINI_TEXT_MAX = 60_000;

/** Extra inputs of the "gemini" action: the pasted table, and whether to only preview. */
export interface OnDemandExtra {
  text?: string;
  dryRun?: boolean;
}

/** Starts .github/workflows/on-demand.yml on the default branch. */
export async function dispatchOnDemand(action: OnDemandAction, ids: string[], instructions = "", extra: OnDemandExtra = {}): Promise<void> {
  if ((extra.text ?? "").length > GEMINI_TEXT_MAX) throw new Error(`The pasted table is over ${GEMINI_TEXT_MAX} characters, which GitHub won't accept. Paste fewer rows.`);
  const repo = await (await gh("")).json();
  await gh(`/actions/workflows/on-demand.yml/dispatches`, {
    method: "POST",
    body: JSON.stringify({
      ref: repo.default_branch,
      inputs: {
        action, ids: ids.join(","), instructions: instructions.slice(0, 2000),
        ...(action === "gemini" ? { text: extra.text ?? "", dry_run: extra.dryRun ? "true" : "false" } : {}),
      },
    }),
  });
}

/** A repo file on the default branch: its text and blob sha (for a safe update). */
export async function getRepoFile(path: string): Promise<{ text: string; sha: string }> {
  const cur = await gh(`/contents/${path}`, { cache: "no-store" }).then((r) => r.json());
  return { text: Buffer.from(cur.content, "base64").toString("utf8"), sha: cur.sha };
}

/** Thrown by putRepoFile when the file changed after it was read. */
export class RepoConflictError extends Error {}

/**
 * Replaces a repo file in one commit on the default branch. `sha` is the blob
 * the edit was based on: GitHub refuses (409) if the file changed since.
 */
export async function putRepoFile(path: string, text: string, message: string, sha: string): Promise<void> {
  try {
    await gh(`/contents/${path}`, {
      method: "PUT",
      body: JSON.stringify({ message, content: Buffer.from(text).toString("base64"), sha }),
    });
  } catch (e: any) {
    if (/HTTP 409/.test(e.message)) throw new RepoConflictError(`${path} changed since it was read`);
    throw e;
  }
}

/** Appends text to a repo file in one commit (creates the file if missing). */
export async function appendToRepoFile(path: string, text: string, message: string): Promise<void> {
  const cur = await gh(`/contents/${path}`).then((r) => r.json());
  const content = Buffer.from(cur.content, "base64").toString("utf8");
  const updated = content.replace(/\s*$/, "\n") + text;
  await gh(`/contents/${path}`, {
    method: "PUT",
    body: JSON.stringify({ message, content: Buffer.from(updated).toString("base64"), sha: cur.sha }),
  });
}

/** The experience-bank entry added when a skill is marked learned. */
export function learnedEntry(skill: string, evidence: string, link: string, date: string): string {
  const slug = skill.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const oneLine = evidence.replace(/\s*\n+\s*/g, " ").trim();
  return [
    "",
    `### learned.${slug} | ${skill}`,
    `- date_learned: ${date}`,
    `- ownership: built alone (self-directed learning project)`,
    ...(link ? [`- link: ${link}`] : []),
    `- skills: ${skill}`,
    `- evidence: ${oneLine}`,
    `- bullets:`,
    `  - ${oneLine}`,
    "",
  ].join("\n");
}
