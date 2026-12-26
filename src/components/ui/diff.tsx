import { splitUnchanged } from "@/lib/ui/text";

export interface DiffPart {
  value: string;
  added?: boolean;
  removed?: boolean;
}

/**
 * A text diff (the `diff` package's parts). Added text is underlined on green,
 * removed text struck through on red, and a screen reader hears "[added: ...]"
 * and "[removed: ...]", so colour never carries it alone. A long unchanged run
 * folds into "… 12 unchanged lines" that opens in place (a native `<details>`, so
 * it needs no JavaScript).
 */
export function Diff({ parts }: { parts: DiffPart[] }) {
  return (
    <div>
      <p className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-caption text-fg-muted">
        <span>
          <ins className="rounded-sm bg-tone-success-bg px-1 text-tone-success-fg underline underline-offset-2">Added</ins>
        </span>
        <span>
          <del className="rounded-sm bg-tone-danger-bg px-1 text-tone-danger-fg line-through">Removed</del>
        </span>
        <span>Unchanged</span>
      </p>
      <div className="rounded-md bg-surface-2 p-3 font-mono text-small wrap-break-word whitespace-pre-wrap">
        {parts.map((p, i) => {
          if (p.added)
            return (
              <ins key={i} className="bg-tone-success-bg text-tone-success-fg underline underline-offset-2">
                <span className="sr-only">[added: </span>
                {p.value}
                <span className="sr-only">]</span>
              </ins>
            );
          if (p.removed)
            return (
              <del key={i} className="bg-tone-danger-bg text-tone-danger-fg line-through">
                <span className="sr-only">[removed: </span>
                {p.value}
                <span className="sr-only">]</span>
              </del>
            );
          const s = splitUnchanged(p.value);
          if (!s.hidden) return <span key={i}>{p.value}</span>;
          return (
            <span key={i}>
              {s.head}
              <details className="my-1 font-sans">
                <summary className="cursor-pointer text-small text-accent-text">… {s.hiddenLines} unchanged lines</summary>
                <span className="font-mono">{s.hidden}</span>
              </details>
              {s.tail}
            </span>
          );
        })}
      </div>
    </div>
  );
}
