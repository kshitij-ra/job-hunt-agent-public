import { Plus, Trash2 } from "lucide-react";
import { addExclusion, removeExclusion } from "@/app/actions";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { ConfirmSubmit } from "@/components/ui/confirm-submit";
import { DateText } from "@/components/ui/date-text";
import { Field, Input, Select } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import type { Row } from "@/lib/schema";
import { humanize } from "@/lib/ui/status";

const TYPES: Record<string, string> = { company: "Company", keyword: "Keyword", title: "Title word", location: "Location" };

/** What searches skip: the Sheet's exclusions tab (removable here) and the companies in config.yaml (not). */
export function Exclusions({ rows, configCompanies, error }: { rows: Row[]; configCompanies: string[]; error?: string }) {
  return (
    <Card as="section" id="exclusions" className="scroll-mt-20">
      <CardHeader title="Excluded companies and keywords" description="Every search skips these: the daily run and Gemini both read the Sheet's exclusions tab." />
      <form action={addExclusion} className="grid items-start gap-3 sm:grid-cols-2 lg:grid-cols-[11rem_1fr_1fr_auto]">
        <Field label="Type">
          <Select name="type" defaultValue="company">
            <option value="company">Company</option>
            <option value="keyword">Keyword (title or description)</option>
            <option value="title">Title word</option>
            <option value="location">Location</option>
          </Select>
        </Field>
        <Field label="Value" error={error}>
          <Input name="value" placeholder="Acme" required autoComplete="off" />
        </Field>
        <Field label="Reason (optional)">
          <Input name="reason" autoComplete="off" />
        </Field>
        {/* Lines up with the inputs, under their labels. */}
        <SubmitButton icon={<Plus />} pendingLabel="Adding…" className="self-start lg:mt-5.5">
          Add exclusion
        </SubmitButton>
      </form>

      {rows.length + configCompanies.length > 0 ? (
        <div className="mt-4 overflow-clip rounded-md ring-1 ring-border">
          <Table caption="Exclusions">
            <THead>
              <tr>
                <Th>Value</Th>
                <Th className="max-sm:hidden">Reason</Th>
                <Th className="max-md:hidden">Added</Th>
                <Th className="w-24">
                  <span className="sr-only">Remove</span>
                </Th>
              </tr>
            </THead>
            <TBody>
              {rows.map((e, i) => (
                <Tr key={`${e.type}:${e.value}:${i}`}>
                  <Td>
                    <span className="block font-medium wrap-anywhere">{e.value}</span>
                    <span className="block text-small text-fg-muted">{TYPES[e.type] ?? humanize(e.type)}</span>
                    {e.reason && <span className="block text-small wrap-anywhere text-fg-muted sm:hidden">{e.reason}</span>}
                  </Td>
                  <Td className="wrap-anywhere text-fg-muted max-sm:hidden">{e.reason}</Td>
                  <Td className="whitespace-nowrap text-fg-muted max-md:hidden">
                    <DateText value={e.added_date} />
                  </Td>
                  <Td className="text-right">
                    <form action={removeExclusion}>
                      <input type="hidden" name="value" value={e.value} />
                      <ConfirmSubmit
                        variant="ghost"
                        size="sm"
                        icon={<Trash2 />}
                        title={`Remove “${e.value}” from exclusions?`}
                        description={`Future searches will include ${e.value} again. Jobs already excluded stay excluded.`}
                        confirmLabel="Remove"
                        aria-label={`Remove ${e.value}`}
                      >
                        Remove
                      </ConfirmSubmit>
                    </form>
                  </Td>
                </Tr>
              ))}
              {configCompanies.map((c) => (
                <Tr key={`config:${c}`}>
                  <Td>
                    <span className="block font-medium wrap-anywhere">{c}</span>
                    <span className="block text-small text-fg-muted">Company</span>
                    <span className="block text-small text-fg-muted sm:hidden">Edit exclude_companies in config/config.yaml</span>
                  </Td>
                  <Td className="text-fg-muted max-sm:hidden">Edit exclude_companies in config/config.yaml to remove it</Td>
                  <Td className="max-md:hidden" />
                  <Td className="text-right">
                    <Badge>config.yaml</Badge>
                  </Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        </div>
      ) : (
        <p className="mt-4 text-body text-fg-muted">Nothing is excluded yet.</p>
      )}
    </Card>
  );
}
