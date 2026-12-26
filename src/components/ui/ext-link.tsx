import { ArrowLeft, ArrowUpRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/ui/cn";

const SAFE = /^https?:\/\//i;

/**
 * A link that leaves the app (opens in a new tab). No `href` renders nothing,
 * not a dash: a caller that needs a placeholder uses `EmptyState` or
 * `DescriptionList`'s `emptyText`. Only http(s) addresses become links; anything
 * else (a `javascript:` value pasted into the Sheet) shows as plain text.
 */
export function ExtLink({ href, children, className }: { href?: string | null; children: ReactNode; className?: string }) {
  const url = (href ?? "").trim();
  if (!url) return null;
  if (!SAFE.test(url)) return <span className={className}>{children}</span>;
  return (
    <a className={cn("inline-flex items-center gap-0.5 text-accent-text underline-offset-2 hover:underline", className)} href={url} target="_blank" rel="noreferrer">
      {children}
      <ArrowUpRight size={12} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />
      <span className="sr-only">(opens in new tab)</span>
    </a>
  );
}

/** "Back to Jobs" above a page title. */
export function BackLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return (
    <Link href={href} className={cn("press inline-flex w-fit items-center gap-1 rounded-sm text-small text-fg-muted hover:text-fg", className)}>
      <ArrowLeft size={14} strokeWidth={1.75} aria-hidden="true" />
      {children}
    </Link>
  );
}
