import { Callout } from "@/components/ui/callout";
import { ExtLink } from "@/components/ui/ext-link";
import type { Row } from "@/lib/schema";
import type { Tone } from "@/lib/ui/status";

/** How far to trust what was read. `fetched` needs no box. */
const NOTES: Record<string, { tone: Tone; title: string; body: string }> = {
  scanned: { tone: "warning", title: "The official notice is a scan", body: "Claude read the images, but its quotes couldn't be checked against the text. Check the notice yourself." },
  mirror: { tone: "warning", title: "Read from a copy of the notice", body: "The official site didn't connect, so a copy of its PDF was read (from FreeJobAlert or a file host). Check it on the official site before you apply." },
  unreachable: { tone: "warning", title: "Not read from the official notice", body: "The official site couldn't be reached, so anything shown here came from the listing's summary. Check the notice yourself." },
  no_link: { tone: "warning", title: "No official notice link was found", body: "Anything shown here came from the listing's summary, never from FreeJobAlert's own text. Look for the notice on the organization's site." },
  pending: { tone: "info", title: "Not read yet", body: "The next daily run reads the official notice, or you can start it now." },
};

export function DocStatusNote({ row }: { row: Row }) {
  const n = NOTES[row.doc_status || "pending"];
  if (!n) return null;
  return (
    <Callout tone={n.tone} title={n.title}>
      {n.body}{" "}
      <ExtLink href={row.notification_url} className="font-medium">
        Open the notice
      </ExtLink>
    </Callout>
  );
}
