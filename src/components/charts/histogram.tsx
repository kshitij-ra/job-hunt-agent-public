"use client";

import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AXIS_TICK, ChartTooltip } from "./tooltip";

export interface HistogramDatum {
  /** Middle of the bin on the 0..100 axis. */
  mid: number;
  count: number;
  tip: string[];
}

export interface HistogramProps {
  data: HistogramDatum[];
  /** Threshold lines, lowest first. */
  references: { value: number; label: string }[];
}

/** Height of one label row above the plot. Each line gets its own row, so two close thresholds can't overlap. */
const ROW = 14;

export default function Histogram({ data, references }: HistogramProps) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: references.length * ROW + 4, right: 12, bottom: 0, left: 0 }} barCategoryGap={1} accessibilityLayer>
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis type="number" dataKey="mid" domain={[0, 100]} ticks={[0, 20, 40, 60, 80, 100]} axisLine={{ stroke: "var(--border-strong)" }} tickLine={false} tick={AXIS_TICK} />
        <YAxis width={36} allowDecimals={false} axisLine={false} tickLine={false} tick={AXIS_TICK} />
        <Tooltip content={<ChartTooltip />} cursor={{ fill: "var(--surface-2)" }} isAnimationActive={false} />
        <Bar dataKey="count" fill="var(--chart-1)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
        {references.map((r, i) => (
          <ReferenceLine
            key={r.label}
            x={r.value}
            stroke="var(--fg-subtle)"
            strokeDasharray="4 3"
            label={({ viewBox }: { viewBox?: { x?: number; y?: number } }) => (
              // The text sits beside its line, towards whichever side has room.
              <text x={(viewBox?.x ?? 0) + (r.value > 60 ? -4 : 4)} y={(viewBox?.y ?? 0) - (references.length - 1 - i) * ROW - 4} textAnchor={r.value > 60 ? "end" : "start"} fill="var(--fg-muted)" fontSize={12}>
                {r.label}
              </text>
            )}
          />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}
