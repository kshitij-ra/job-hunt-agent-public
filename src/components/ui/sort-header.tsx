import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/ui/cn";
import { nextDir, sortHref, sortState, type Params, type SortDir } from "@/lib/ui/filters";
import { Th } from "./table";

const WORD = { asc: "ascending", desc: "descending" } as const;

/**
 * A column header that sorts. It is a link (works without JavaScript) inside a
 * `<th aria-sort>`. A screen reader hears "Score, sorted descending. Sort
 * ascending"; an unsorted column says what the click will do.
 */
export function SortHeader({
  label,
  sortKey,
  basePath,
  params,
  defaultSort,
  firstDir,
  numeric,
}: {
  label: string;
  sortKey: string;
  /** The list's path, such as "/jobs". */
  basePath: string;
  /** The page's current search params; every one except the transient ones is kept in the link. */
  params: Params;
  /** The column the list is sorted by when the URL has no `sort`. */
  defaultSort?: string;
  /** The direction a first click sorts in (default descending). */
  firstDir?: SortDir;
  numeric?: boolean;
}) {
  const opts = { defaultSort, firstDir };
  const now = sortState(params, sortKey, defaultSort);
  const next = nextDir(params, sortKey, opts);
  const Icon = now === "asc" ? ArrowUp : now === "desc" ? ArrowDown : ArrowUpDown;
  return (
    <Th numeric={numeric} aria-sort={now ? WORD[now] : undefined}>
      <Link href={sortHref(basePath, params, sortKey, opts)} className={cn("press inline-flex items-center gap-1 rounded-sm hover:text-fg", numeric && "flex-row-reverse")}>
        {label}
        <Icon size={14} strokeWidth={1.75} aria-hidden="true" className={now ? "text-fg" : "text-fg-subtle"} />
        <span className="sr-only">{now ? `, sorted ${WORD[now]}. Sort ${WORD[next]}` : `. Sort ${WORD[next]}`}</span>
      </Link>
    </Th>
  );
}
