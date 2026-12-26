import { FileText } from "lucide-react";
import { Callout } from "@/components/ui/callout";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ExtLink } from "@/components/ui/ext-link";
import type { Row } from "@/lib/schema";

/** The job description at a readable size and measure. It's outside text, so it's only ever rendered as text. */
export function JobDescription({ row, jd }: { row: Row; jd: string }) {
  const posting = <ExtLink href={row.url}>Open the posting</ExtLink>;
  if (!jd.trim())
    return (
      <Card>
        <EmptyState icon={FileText} title="No job description saved" action={row.url && posting}>
          The daily run couldn&apos;t read the full text of this posting.
        </EmptyState>
      </Card>
    );
  return (
    <Card>
      <CardHeader title="Job description" actions={row.url && posting} />
      {row.jd_quality === "snippet" && (
        <Callout tone="warning" className="mb-4">
          Only a short excerpt was available, so the score is less certain. Read the full posting before you apply.
        </Callout>
      )}
      {/* 15/24 px, a reading size: the type roles stop at 14 px for running text. */}
      <div className="max-w-[72ch] wrap-anywhere whitespace-pre-wrap" style={{ fontSize: "0.9375rem", lineHeight: "1.5rem" }}>
        {jd}
      </div>
    </Card>
  );
}
