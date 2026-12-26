/**
 * Every built keyword source. To add one: write a `Source` (see
 * framework.ts and adzuna.ts), list it here, and give it an entry in
 * config.yaml `sources:` (its name must be in SEARCH_SOURCES in schema.ts).
 */
import { adzunaSource } from "./adzuna";
import type { Source } from "./framework";
import { indianApiSource } from "./indianapi";
import { joobleSource } from "./jooble";
import { jobspyGlassdoorSource, jobspyGoogleSource, jobspyIndeedSource, jobspyLinkedinSource, jobspyNaukriSource } from "./jobspy";
import { himalayasSource, jobicySource, nodeskSource, remoteOkSource, remotiveSource, weWorkRemotelySource, workingNomadsSource } from "./remote-boards";
// custom scrapers
import { SCRAPER_SOURCES } from "./scrapers";

export const SEARCH_SOURCE_LIST: Source[] = [
  adzunaSource,
  himalayasSource,
  remotiveSource,
  jobicySource,
  remoteOkSource,
  weWorkRemotelySource,
  workingNomadsSource,
  nodeskSource,
  joobleSource,
  indianApiSource,
  jobspyLinkedinSource,
  jobspyIndeedSource,
  jobspyNaukriSource,
  jobspyGlassdoorSource,
  jobspyGoogleSource,
  ...SCRAPER_SOURCES,
];
