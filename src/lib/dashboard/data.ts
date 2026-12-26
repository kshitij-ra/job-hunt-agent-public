/**
 * Server-side data access for the dashboard. Each request reads the sheet
 * once (React cache dedupes calls within a render). All values are strings.
 */
import { cache } from "react";
import { loadConfig } from "../config";
import { Sheet } from "../sheets";
import type { Row } from "../schema";

export const getSheet = cache(() => new Sheet());

export const getConfig = cache(() => loadConfig());

const read = (tab: "jobs" | "jd" | "skills" | "exclusions" | "history" | "runs" | "govt_jobs" | "govt_docs") =>
  cache(async (): Promise<Row[]> => (await getSheet().read(tab)).rows);

export const getJobs = read("jobs");
export const getSkills = read("skills");
export const getExclusions = read("exclusions");
export const getRuns = read("runs");
export const getHistory = read("history");

export const getGovtJobs = read("govt_jobs");
export const getGovtDocs = read("govt_docs");
export const getGovtJob = cache(async (id: string): Promise<Row | undefined> => (await getGovtJobs()).find((r) => r.id === id));
export const getGovtDoc = cache(async (id: string): Promise<Row | undefined> => (await getGovtDocs()).find((r) => r.id === id));

export const getJob = cache(async (id: string): Promise<Row | undefined> => (await getJobs()).find((r) => r.id === id));

export const getJd = cache(async (id: string): Promise<string> => {
  const rows = (await getSheet().read("jd")).rows;
  return rows.find((r) => r.id === id)?.jd_text ?? "";
});

export const today = () => new Date().toISOString().slice(0, 10);
