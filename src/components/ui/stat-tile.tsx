import { Minus, TrendingDown, TrendingUp } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/ui/cn";
import { formatCount } from "@/lib/ui/format";

export interface Delta {
  value: number;
  period: "7d";
  /** Which direction is good news. Leave it out when "up" isn't clearly good: the delta then stays neutral. */
  better?: "up" | "down";
}

function deltaView(d: Delta) {
  const Icon = d.value > 0 ? TrendingUp : d.value < 0 ? TrendingDown : Minus;
  const text = d.value === 0 ? "No change this week" : `${d.value > 0 ? "+" : "−"}${formatCount(Math.abs(d.value))} this week`;
  const good = d.better && d.value !== 0 ? (d.value > 0) === (d.better === "up") : null;
  const tone = good === null ? "text-fg-muted" : good ? "text-success-text" : "text-danger-text";
  return { Icon, text, tone };
}

/**
 * One headline number: a label, the value, a line of context and an optional
 * 7-day delta. Numbers are never truncated ("1,28,400" stays whole). With
 * `href` the whole tile is a link.
 */
export function StatTile({ label, value, context, delta, href }: { label: string; value: ReactNode; context?: ReactNode; delta?: Delta; href?: string }) {
  const d = delta && deltaView(delta);
  const body = (
    <>
      <div className="text-caption text-fg-muted">{label}</div>
      <div className="mt-1 text-metric text-fg">{typeof value === "number" ? formatCount(value) : value}</div>
      {d && (
        <div className={cn("mt-1 flex items-center gap-1 text-small", d.tone)}>
          <d.Icon size={14} strokeWidth={1.75} aria-hidden="true" />
          {d.text}
        </div>
      )}
      {context && <div className="mt-1 text-small text-fg-subtle">{context}</div>}
    </>
  );
  const box = "block rounded-lg bg-surface p-4 shadow-card md:p-5";
  return href ? (
    <Link href={href} className={cn(box, "press hover:bg-surface-2")}>
      {body}
    </Link>
  ) : (
    <div className={box}>{body}</div>
  );
}
