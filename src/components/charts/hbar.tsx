"use client";

import { useId } from "react";
import { Bar, BarChart, LabelList, Rectangle, ResponsiveContainer, Tooltip, XAxis, YAxis, type BarShapeProps } from "recharts";
import { AXIS_TICK, ChartTooltip } from "./tooltip";

export interface HBarDatum {
  label: string;
  value: number;
  /** The text at the end of the bar: "312 · 24%". */
  display: string;
  /** Tooltip lines. */
  tip: string[];
  /** Too little data to trust: drawn hatched. */
  hatched?: boolean;
}

export interface HBarProps {
  data: HBarDatum[];
  /** The value of a full-width bar; defaults to the largest one. */
  max?: number;
  /** Room for the category names and for the end labels, in px. */
  labelWidth?: number;
  endWidth?: number;
}

export default function HBar({ data, max, labelWidth = 96, endWidth = 80 }: HBarProps) {
  const hatch = useId().replace(/:/g, "");
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} layout="vertical" margin={{ top: 0, right: endWidth, bottom: 0, left: 0 }} barCategoryGap={6} accessibilityLayer>
        <defs>
          <pattern id={hatch} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="6" height="6" fill="var(--chart-muted)" />
            <rect width="2.5" height="6" fill="var(--chart-1)" />
          </pattern>
        </defs>
        <XAxis type="number" hide domain={[0, max ?? "dataMax"]} />
        <YAxis type="category" dataKey="label" width={labelWidth} interval={0} axisLine={{ stroke: "var(--border-strong)" }} tickLine={false} tick={AXIS_TICK} />
        <Tooltip content={<ChartTooltip />} cursor={{ fill: "var(--surface-2)" }} isAnimationActive={false} />
        <Bar
          dataKey="value"
          barSize={18}
          isAnimationActive={false}
          shape={(p: BarShapeProps) => <Rectangle {...p} radius={[0, 4, 4, 0]} fill={(p.payload as HBarDatum).hatched ? `url(#${hatch})` : "var(--chart-1)"} />}
        >
          <LabelList dataKey="display" position="right" offset={6} fill="var(--fg-muted)" fontSize={12} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
