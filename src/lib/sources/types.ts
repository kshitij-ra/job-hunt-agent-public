import type { REMOTE, SOURCES } from "../schema";

/** A job posting normalised from any source, before filtering and scoring. */
export interface JobPosting {
  source: (typeof SOURCES)[number];
  source_job_id: string;
  company: string;
  title: string;
  location: string;
  remote: (typeof REMOTE)[number];
  url: string;
  apply_url: string;
  posted_date: string; // YYYY-MM-DD or ""
  deadline: string; // YYYY-MM-DD or ""
  salary: string;
  jd_text: string;
  jd_quality: "full" | "snippet";
  /** Lowest years of experience the board itself states (Naukri's "0-2 Yrs"); the filter prefers it to reading the JD. Not a sheet column. */
  min_years?: number;
}

export interface SourceResult {
  jobs: JobPosting[];
  errors: string[];
  /** boardKey(source, company) of every company board fetched without error. */
  okBoards?: Set<string>;
}
