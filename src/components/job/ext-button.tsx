import { ArrowUpRight } from "lucide-react";
import type { ReactNode } from "react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/ui/cn";

/** An outside link that looks like a button (opens in a new tab). Like `ExtLink`, only http(s) addresses; anything else renders nothing. */
export function ExtButton({ href, variant = "secondary", className, children }: { href?: string; variant?: "primary" | "secondary"; className?: string; children: ReactNode }) {
  const url = (href ?? "").trim();
  if (!/^https?:\/\//i.test(url)) return null;
  return (
    <a href={url} target="_blank" rel="noreferrer" className={cn(buttonVariants({ variant }), className)}>
      {children}
      <ArrowUpRight size={14} strokeWidth={1.75} aria-hidden="true" />
      <span className="sr-only">(opens in new tab)</span>
    </a>
  );
}
