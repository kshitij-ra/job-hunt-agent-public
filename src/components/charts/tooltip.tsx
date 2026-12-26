/** What every chart's tooltip looks like. `datum` carries its own preformatted lines, so no formatter crosses the server boundary. */
export function ChartTooltip({ active, payload }: { active?: boolean; payload?: readonly { payload?: { tip?: string[] } }[] }) {
  const tip = active ? payload?.[0]?.payload?.tip : undefined;
  if (!tip?.length) return null;
  return (
    <div className="rounded-md bg-surface px-2.5 py-1.5 text-small shadow-raised">
      {tip.map((line, i) => (
        <p key={i} className={i ? "text-fg-muted" : "font-medium text-fg"}>
          {line}
        </p>
      ))}
    </div>
  );
}

/** Axis text: the caption size in the quiet text colour, which switches with the theme. */
export const AXIS_TICK = { fill: "var(--fg-subtle)", fontSize: 12 } as const;
