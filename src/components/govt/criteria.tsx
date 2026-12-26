import { CheckCircle2, HelpCircle, MinusCircle } from "lucide-react";
import { EligibilityBadge } from "@/components/ui/badge";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import type { PostResult, Verdict } from "@/lib/govt/eligibility";
import { cn } from "@/lib/ui/cn";
import { humanize } from "@/lib/ui/status";

const RESULT = {
  yes: { label: "Met", icon: CheckCircle2, text: "text-success-text" },
  maybe: { label: "Check", icon: HelpCircle, text: "text-warning-text" },
  no: { label: "Not met", icon: MinusCircle, text: "text-danger-text" },
} satisfies Record<Verdict, unknown>;

function Result({ verdict, className }: { verdict: Verdict; className?: string }) {
  const r = RESULT[verdict];
  return (
    <span className={cn("items-center gap-1 text-small whitespace-nowrap", r.text, className)}>
      <r.icon size={14} strokeWidth={1.75} aria-hidden="true" />
      {r.label}
    </span>
  );
}

/** One post of a notice: its verdict, and a row per criterion. On a phone the result sits under the criterion, so the detail keeps its width. */
export function PostCriteria({ post }: { post: PostResult }) {
  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="min-w-0 text-body font-semibold wrap-break-word">{post.post}</h3>
        <EligibilityBadge value={post.verdict} />
      </div>
      {post.checks.length ? (
        <div className="overflow-clip rounded-md ring-1 ring-border">
          <Table caption={`Criteria for ${post.post}`}>
            <THead>
              <tr>
                <Th className="w-28">Criterion</Th>
                <Th className="w-28 max-sm:hidden">Result</Th>
                <Th>Detail</Th>
              </tr>
            </THead>
            <TBody>
              {post.checks.map((c, i) => (
                <Tr key={`${c.criterion}-${i}`}>
                  <Td>
                    <span className="font-medium">{humanize(c.criterion)}</span>
                    <Result verdict={c.verdict} className="mt-0.5 flex sm:hidden" />
                  </Td>
                  <Td className="max-sm:hidden">
                    <Result verdict={c.verdict} className="inline-flex" />
                  </Td>
                  <Td className="wrap-anywhere">{c.detail}</Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        </div>
      ) : (
        <p className="text-body text-fg-muted">The notice states no criteria for this post.</p>
      )}
    </section>
  );
}
