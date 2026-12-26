/** The `runs` row an import writes (npm run import:gemini). Pure; the script does the Sheet I/O. */
import type { Row } from "./schema";

/** `calls` is counted against the source's monthly cap. */
export function importRunRow(a: {
  runId: string;
  started: string;
  finished: string;
  foundBy: string;
  source: string;
  calls: number;
  stats: Record<string, number | string>;
  /** First entry of `errors`: what was imported. */
  label: string;
  errors?: string[];
}): Row {
  return {
    run_id: a.runId,
    started: a.started,
    finished: a.finished,
    found_by: a.foundBy,
    ...Object.fromEntries(Object.entries(a.stats).map(([k, v]) => [k, String(v)])),
    errors: [a.label, ...(a.errors ?? [])].join(" | ").slice(0, 5000),
    source_calls: JSON.stringify({ [a.source]: a.calls }),
  };
}
