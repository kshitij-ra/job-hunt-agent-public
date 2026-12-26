import type { ComponentProps } from "react";
import { cn } from "@/lib/ui/cn";

/**
 * Semantic table primitives. A row highlights while
 * any of its `ids` checkboxes is checked, in plain CSS, so selection needs no
 * per-row state. Numeric columns are right-aligned with tabular figures.
 */
export function Table({
  caption,
  density = "comfortable",
  stickyHeader,
  className,
  children,
  ...rest
}: { caption: string; density?: "comfortable" | "compact"; stickyHeader?: boolean } & ComponentProps<"table">) {
  const table = (
    <table data-density={density} data-sticky={stickyHeader ? "" : undefined} className={cn("group/table relative w-full text-left text-body", className)} {...rest}>
      <caption className="sr-only">{caption}</caption>
      {children}
    </table>
  );
  // `relative` makes the table the containing block for the screen-reader-only text inside it, so scrolling clips that text too.
  // A sticky header pins to the page, which an overflow wrapper would break; below `md` lists are cards anyway.
  return stickyHeader ? table : <div className="relative overflow-x-auto">{table}</div>;
}

export function THead(props: ComponentProps<"thead">) {
  return <thead {...props} />;
}

export function TBody(props: ComponentProps<"tbody">) {
  return <tbody {...props} />;
}

export function Tr({ className, ...rest }: ComponentProps<"tr">) {
  return <tr className={cn("hover:bg-surface-2 has-[input[name=ids]:checked]:bg-accent-subtle", className)} {...rest} />;
}

export function Th({ numeric, className, ...rest }: { numeric?: boolean } & ComponentProps<"th">) {
  return (
    <th
      scope="col"
      className={cn(
        "border-b border-border bg-surface-2 px-3 py-2 text-caption font-semibold text-fg-muted",
        numeric ? "text-right" : "text-left",
        "group-data-[sticky]/table:sticky group-data-[sticky]/table:top-(--sticky-top,0px) group-data-[sticky]/table:z-10",
        className,
      )}
      {...rest}
    />
  );
}

export function Td({ numeric, className, ...rest }: { numeric?: boolean } & ComponentProps<"td">) {
  return (
    <td
      className={cn("border-b border-border px-3 py-2.5 align-top group-data-[density=compact]/table:py-1.5", numeric && "text-right tabular-nums", className)}
      {...rest}
    />
  );
}
