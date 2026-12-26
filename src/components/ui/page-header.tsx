import type { ReactNode } from "react";
import { cn } from "@/lib/ui/cn";
import { formatCount } from "@/lib/ui/format";
import { BackLink } from "./ext-link";

/**
 * The top of a page: back link, title (`h1`), a count ("12 of 1,284"), one line
 * of description, a row of badges (`meta`) and the actions. Long titles wrap.
 * On a phone the actions wrap under the title.
 */
export function PageHeader({
  title,
  count,
  description,
  back,
  actions,
  meta,
  className,
}: {
  title: ReactNode;
  count?: { shown: number; total: number };
  description?: ReactNode;
  back?: { href: string; label: string };
  actions?: ReactNode;
  meta?: ReactNode;
  className?: string;
}) {
  return (
    <header className={cn("flex flex-col gap-3", className)}>
      {back && <BackLink href={back.href}>{back.label}</BackLink>}
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1 basis-72">
          <h1 className="text-display wrap-break-word">
            {title}
            {count && (
              <span className="ml-2 align-baseline text-body font-normal text-fg-muted tabular-nums">
                {formatCount(count.shown)} of {formatCount(count.total)}
              </span>
            )}
          </h1>
          {description && <p className="mt-1 text-body text-fg-muted">{description}</p>}
          {meta && <div className="mt-2 flex flex-wrap items-center gap-2">{meta}</div>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2 max-md:w-full">{actions}</div>}
      </div>
    </header>
  );
}
