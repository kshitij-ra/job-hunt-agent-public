/**
 * Google Drive access as YOU (OAuth refresh token), not the service account:
 * service accounts can't store files in a personal Drive.
 *
 * Scope is `drive.file`: the app can only see files and folders it created,
 * never the rest of your Drive. That's why the "Job Hunt" folder is created by
 * the app rather than picked from existing folders.
 */
import { Readable } from "node:stream";
import { auth as gauth, drive as driveApi, type drive_v3 } from "@googleapis/drive";
import { env, requireEnv } from "./env";

export const DRIVE_SCOPES = ["https://www.googleapis.com/auth/drive.file"];
const FOLDER = "application/vnd.google-apps.folder";
const GDOC = "application/vnd.google-apps.document";

export function oauthClient() {
  return new gauth.OAuth2(
    requireEnv("GOOGLE_OAUTH_CLIENT_ID", "Create an OAuth client (docs/setup-google.md §3)."),
    requireEnv("GOOGLE_OAUTH_CLIENT_SECRET"),
  );
}

let client: drive_v3.Drive | null = null;
export function drive(): drive_v3.Drive {
  if (client) return client;
  const o = oauthClient();
  o.setCredentials({ refresh_token: requireEnv("GOOGLE_OAUTH_REFRESH_TOKEN", "Run: npm run google:auth") });
  client = driveApi({ version: "v3", auth: o });
  return client;
}

const q = (s: string) => s.replace(/\\/g, "\\\\").replace(/'/g, "\\'");

async function findByName(name: string, parent: string | null, mimeType?: string): Promise<drive_v3.Schema$File | undefined> {
  const conds = [`name = '${q(name)}'`, "trashed = false", parent ? `'${parent}' in parents` : "", mimeType ? `mimeType = '${mimeType}'` : ""];
  const res = await drive().files.list({ q: conds.filter(Boolean).join(" and "), fields: "files(id,name,webViewLink)", pageSize: 5 });
  return res.data.files?.[0];
}

/** Finds or creates a folder; returns its id. */
export async function ensureFolder(name: string, parent: string | null = null): Promise<string> {
  const found = await findByName(name, parent, FOLDER);
  if (found?.id) return found.id;
  const res = await drive().files.create({
    requestBody: { name, mimeType: FOLDER, parents: parent ? [parent] : undefined },
    fields: "id",
  });
  return res.data.id!;
}

/** The root "Job Hunt" folder (or GOOGLE_DRIVE_FOLDER_ID if you created one through this app). */
export async function rootFolder(): Promise<string> {
  return env("GOOGLE_DRIVE_FOLDER_ID") ?? ensureFolder("Job Hunt");
}

/**
 * Creates or updates a Google Doc from Markdown (Drive converts it), keeping
 * the same file and link on updates. Returns the Doc's link.
 */
export async function upsertMarkdownDoc(folderId: string, name: string, markdown: string): Promise<string> {
  const media = { mimeType: "text/markdown", body: Readable.from([markdown]) };
  const existing = await findByName(name, folderId, GDOC);
  if (existing?.id) {
    const res = await drive().files.update({ fileId: existing.id, media, fields: "webViewLink" });
    return res.data.webViewLink!;
  }
  const res = await drive().files.create({
    requestBody: { name, mimeType: GDOC, parents: [folderId] },
    media,
    fields: "webViewLink",
  });
  return res.data.webViewLink!;
}

export async function folderLink(id: string): Promise<string> {
  const res = await drive().files.get({ fileId: id, fields: "webViewLink" });
  return res.data.webViewLink!;
}

/** Creates or replaces a binary/text file (PDF, DOCX, JSON) by name in a folder. Returns its link. */
export async function upsertFile(folderId: string, name: string, mimeType: string, data: Buffer | string): Promise<{ id: string; link: string }> {
  const media = { mimeType, body: Readable.from([typeof data === "string" ? Buffer.from(data) : data]) };
  const existing = await findByName(name, folderId);
  const res = existing?.id
    ? await drive().files.update({ fileId: existing.id, media, fields: "id,webViewLink" })
    : await drive().files.create({ requestBody: { name, parents: [folderId] }, media, fields: "id,webViewLink" });
  return { id: res.data.id!, link: res.data.webViewLink! };
}

/** Reads a text file (e.g. resume.json) from a folder, or null if absent. */
export async function readFileText(folderId: string, name: string): Promise<string | null> {
  const f = await findByName(name, folderId);
  if (!f?.id) return null;
  const res = await drive().files.get({ fileId: f.id, alt: "media" }, { responseType: "text" });
  return typeof res.data === "string" ? res.data : JSON.stringify(res.data);
}

/** "Job Hunt/Jobs/<Company> – <Role> (<id>)": one folder per job so file names never collide. */
export async function jobFolder(job: { id: string; company: string; title: string }): Promise<string> {
  const jobs = await ensureFolder("Jobs", await rootFolder());
  const name = `${job.company} – ${job.title}`.replace(/[\\/]/g, "-").slice(0, 90) + ` (${job.id})`;
  return ensureFolder(name, jobs);
}
