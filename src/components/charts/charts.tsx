"use client";

// recharts is loaded on demand, so no other page pays for it. Each wrapper holds the chart's final height,
// and the skeleton fills it, so nothing moves when the chart arrives.
import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";
import type { ColumnDatum } from "./column";
import type { HBarProps } from "./hbar";
import type { HistogramProps } from "./histogram";

const loading = () => <Skeleton className="h-full w-full" />;
const HBar = dynamic(() => import("./hbar"), { ssr: false, loading });
const Column = dynamic(() => import("./column"), { ssr: false, loading });
const Histogram = dynamic(() => import("./histogram"), { ssr: false, loading });

const ROW = 30;

export function HBarChart(props: HBarProps) {
  return (
    <div style={{ height: props.data.length * ROW + 8 }} className="min-w-0">
      <HBar {...props} />
    </div>
  );
}

export function ColumnChart({ data }: { data: ColumnDatum[] }) {
  return (
    <div className="h-52 min-w-0">
      <Column data={data} />
    </div>
  );
}

export function HistogramChart(props: HistogramProps) {
  return (
    <div className="h-52 min-w-0">
      <Histogram {...props} />
    </div>
  );
}
