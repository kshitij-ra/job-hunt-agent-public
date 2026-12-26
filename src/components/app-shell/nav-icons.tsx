import { Briefcase, GraduationCap, Landmark, LayoutDashboard, MailQuestion, Send, Settings, Sparkles, type LucideIcon } from "lucide-react";

const ICONS: Record<string, LucideIcon> = {
  "/": LayoutDashboard,
  "/jobs": Briefcase,
  "/queue": Send,
  "/followups": MailQuestion,
  "/gemini": Sparkles,
  "/skills": GraduationCap,
  "/govt": Landmark,
  "/settings": Settings,
};

/** The icon for a nav item, 20 px. */
export function NavIcon({ href }: { href: string }) {
  const Icon = ICONS[href] ?? Briefcase;
  return <Icon size={20} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />;
}
