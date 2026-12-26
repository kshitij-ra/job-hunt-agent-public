/**
 * The app shell's navigation and its attention counts. Pure: the icons live with the components.
 */
import { applyQueue, followUpsDue } from "../dashboard/logic";
import { deadlinesSoon } from "../govt/logic";
import type { Row } from "../schema";
import { plural } from "./format";

export type CountKey = "queue" | "followups" | "govt";

export interface NavItem {
  href: string;
  label: string;
  /** The mobile tab bar's label, where the full one doesn't fit. */
  short?: string;
  count?: CountKey;
}
export interface NavGroup {
  label?: string;
  items: NavItem[];
}

const TODAY: NavItem = { href: "/", label: "Today" };
const JOBS: NavItem = { href: "/jobs", label: "Jobs" };
const QUEUE: NavItem = { href: "/queue", label: "Apply queue", short: "Queue", count: "queue" };
const FOLLOWUPS: NavItem = { href: "/followups", label: "Follow-ups", count: "followups" };
const GEMINI: NavItem = { href: "/gemini", label: "Add from Gemini" };
const SKILLS: NavItem = { href: "/skills", label: "Skills" };
const GOVT: NavItem = { href: "/govt", label: "Government jobs", short: "Govt", count: "govt" };

export const SETTINGS_ITEM: NavItem = { href: "/settings", label: "Settings" };

export const NAV_GROUPS: NavGroup[] = [
  { items: [TODAY, JOBS, QUEUE, FOLLOWUPS, GEMINI] },
  { label: "Grow", items: [SKILLS] },
  { label: "Government", items: [GOVT] },
];

/** The mobile tab bar; its fifth item is "More", which holds `MORE_ITEMS`. */
export const TAB_ITEMS: NavItem[] = [TODAY, JOBS, QUEUE, GOVT];
export const MORE_ITEMS: NavItem[] = [FOLLOWUPS, GEMINI, SKILLS, SETTINGS_ITEM];

export const ALL_ITEMS: NavItem[] = [...NAV_GROUPS.flatMap((g) => g.items), SETTINGS_ITEM];

/** Today only on "/" itself; every other item on its own path and anything under it. */
export function isActivePath(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** The top bar's title for a path, so pages don't have to pass one. */
export function pageTitle(pathname: string): string {
  return ALL_ITEMS.find((i) => isActivePath(pathname, i.href))?.label ?? "Job Hunt";
}

export interface NavCounts {
  queue: number;
  needsYou: number;
  followups: number;
  govt: number;
}

export function navCounts(jobs: Row[], govt: Row[], followUp: { days: number; max_follow_ups: number }, today: string): NavCounts {
  return {
    queue: applyQueue(jobs, today).length,
    needsYou: jobs.filter((r) => r.status === "needs_me").length,
    followups: followUpsDue(jobs, today, followUp.days, followUp.max_follow_ups).length,
    govt: deadlinesSoon(govt, today, 7).length,
  };
}

export interface NavBadgeSpec {
  /** The number in a pill; null when a dot alone says it. */
  count: number | null;
  attention: boolean;
  /** What a screen reader hears after the item's name. */
  text: string;
}

export function navBadge(key: CountKey, c: NavCounts): NavBadgeSpec | null {
  if (key === "queue") {
    const words = [c.queue ? `${c.queue} ready to apply` : "", c.needsYou ? `${c.needsYou} ${c.needsYou === 1 ? "needs" : "need"} you` : ""].filter(Boolean);
    return words.length ? { count: c.queue || null, attention: c.needsYou > 0, text: words.join(", ") } : null;
  }
  if (key === "followups") return c.followups ? { count: null, attention: true, text: `${plural(c.followups, "follow-up")} due` } : null;
  return c.govt ? { count: c.govt, attention: false, text: `${c.govt} closing within 7 days` } : null;
}
