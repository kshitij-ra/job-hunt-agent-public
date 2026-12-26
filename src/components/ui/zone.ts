import { getConfig } from "@/lib/dashboard/data";

/** The display time zone (`dashboard.timezone`, default Asia/Kolkata). Server components only. */
export function displayZone(): string {
  try {
    return getConfig().dashboard.timezone;
  } catch {
    return "Asia/Kolkata";
  }
}
