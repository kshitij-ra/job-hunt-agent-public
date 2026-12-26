import { CheckCircle2, TriangleAlert } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/card";

export interface Connection {
  name: string;
  ok: boolean;
  /** What it's for, or what doesn't work without it. */
  detail: string;
  /** The names of the settings to add. Names only: a value never reaches the page. */
  vars: string;
}

/** Which connections are set up. `where` says how to add a missing one in the place this dashboard runs (A-47). */
export function Connections({ items, where }: { items: Connection[]; where: string }) {
  return (
    <Card as="section" id="connections" className="scroll-mt-20">
      <CardHeader title="Connections" description="Whether each one is set up. Run npm run doctor on your PC to test them." />
      <ul className="divide-y divide-border">
        {items.map((c) => (
          <li key={c.name} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
            {c.ok ? (
              <CheckCircle2 size={16} strokeWidth={1.75} aria-hidden="true" className="mt-0.5 shrink-0 text-success-text" />
            ) : (
              <TriangleAlert size={16} strokeWidth={1.75} aria-hidden="true" className="mt-0.5 shrink-0 text-warning-text" />
            )}
            <div className="min-w-0">
              <p className="text-body">
                <span className="font-medium">{c.name}</span> <span className={c.ok ? "text-success-text" : "text-warning-text"}>{c.ok ? "Set up" : "Not set up"}</span>
              </p>
              <p className="text-small text-fg-muted">{c.detail}</p>
              {!c.ok && (
                <p className="mt-1 text-small wrap-anywhere text-fg-muted">
                  Needs {c.vars}. {where}
                </p>
              )}
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}
