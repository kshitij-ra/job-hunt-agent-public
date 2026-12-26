import type { ReactNode } from "react";
import { Card, CardHeader } from "@/components/ui/card";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";

export interface ChartTable {
  columns: string[];
  /** The first cell of a row names it; the rest are right-aligned figures. */
  rows: (string | number)[][];
}

/**
 * The card every chart sits in: a title, a one-line summary that also names the
 * figure for screen readers, the chart, and the same numbers as a table. The
 * table is a native <details>, so it works without JavaScript; so does the
 * summary line, which is why it's visible text and not only a label.
 */
export function ChartFrame({ title, summary, table, empty, note, children }: { title: string; summary: string; table: ChartTable; empty?: string; note?: ReactNode; children: ReactNode }) {
  return (
    <Card as="section" className="min-w-0">
      <CardHeader title={title} description={empty ? undefined : summary} />
      {empty ? (
        <p className="py-8 text-center text-body text-fg-muted">{empty}</p>
      ) : (
        <>
          <figure aria-label={`${title}: ${summary}`} className="min-w-0">
            {children}
          </figure>
          <details className="mt-2">
            <summary className="w-fit cursor-pointer rounded-sm py-1 text-small text-accent-text underline-offset-2 hover:underline pointer-coarse:py-3">View as table</summary>
            <Table caption={title} density="compact" className="mt-1">
              <THead>
                <tr>
                  {table.columns.map((c, i) => (
                    <Th key={c} numeric={i > 0}>
                      {c}
                    </Th>
                  ))}
                </tr>
              </THead>
              <TBody>
                {table.rows.map((row) => (
                  <Tr key={String(row[0])}>
                    {row.map((cell, i) => (
                      <Td key={table.columns[i]} numeric={i > 0}>
                        {cell}
                      </Td>
                    ))}
                  </Tr>
                ))}
              </TBody>
            </Table>
          </details>
        </>
      )}
      {note && !empty && <p className="mt-2 text-small text-fg-subtle">{note}</p>}
    </Card>
  );
}
