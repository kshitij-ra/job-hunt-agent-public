import type { ComponentProps, ElementType, ReactNode } from "react";
import { cn } from "@/lib/ui/cn";

/**
 * The surface everything sits on: a ring shadow, not a border, so it stays crisp
 * in dark mode. `inset` drops the padding, for a table that runs edge to edge.
 */
export function Card({ as: Tag = "div", inset, className, ...rest }: { as?: ElementType; inset?: boolean } & ComponentProps<"div">) {
  return <Tag data-inset={inset ? "" : undefined} className={cn("group/card rounded-lg bg-surface shadow-card", inset ? "flow-root overflow-clip" : "p-4 md:p-5", className)} {...rest} />;
}

/** The title (an `h2`), an optional one-line description and the actions on the right. */
export function CardHeader({ title, description, actions, className }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <div className={cn("mb-3 flex flex-wrap items-start justify-between gap-x-3 gap-y-2 group-data-[inset]/card:mx-4 group-data-[inset]/card:mt-4 md:group-data-[inset]/card:mx-5 md:group-data-[inset]/card:mt-5", className)}>
      <div className="min-w-0">
        <h2 className="text-heading wrap-break-word">{title}</h2>
        {description && <p className="mt-0.5 text-small text-fg-muted">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function CardBody({ className, ...rest }: ComponentProps<"div">) {
  return <div className={cn(className)} {...rest} />;
}

/** Secondary information under the body ("Scored by ... · rubric v1.0"). It bleeds to the card's edges. */
export function CardFooter({ className, ...rest }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "-mx-4 mt-4 -mb-4 rounded-b-lg border-t border-border bg-surface-2 px-4 py-3 text-small text-fg-muted md:-mx-5 md:-mb-5 md:px-5",
        "group-data-[inset]/card:m-0 group-data-[inset]/card:mt-0",
        className,
      )}
      {...rest}
    />
  );
}
