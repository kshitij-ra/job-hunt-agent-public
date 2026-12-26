"use client";

import { Bar, BarChart, CartesianGrid, Rectangle, ResponsiveContainer, Tooltip, XAxis, YAxis, type BarShapeProps } from "recharts";
import { AXIS_TICK, ChartTooltip } from "./tooltip";

export interface ColumnDatum {
  label: string;
  value: number;
  tip: string[];
}

/** One column per day; the last one (today) is in the series colour and the rest step back. */
export default function Column({ data }: { data: ColumnDatum[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap={1} accessibilityLayer>
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis dataKey="label" interval="preserveStartEnd" minTickGap={16} axisLine={{ stroke: "var(--border-strong)" }} tickLine={false} tick={AXIS_TICK} />
        <YAxis width={36} allowDecimals={false} axisLine={false} tickLine={false} tick={AXIS_TICK} />
        <Tooltip content={<ChartTooltip />} cursor={{ fill: "var(--surface-2)" }} isAnimationActive={false} />
        <Bar
          dataKey="value"
          isAnimationActive={false}
          shape={(p: BarShapeProps) => <Rectangle {...p} radius={[4, 4, 0, 0]} fill={p.index === data.length - 1 ? "var(--chart-1)" : "var(--chart-muted)"} />}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}
