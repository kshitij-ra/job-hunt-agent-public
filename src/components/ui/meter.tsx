import { useId } from "react";

/**
 * A score-breakdown row: the dimension, its weight, a 6 px bar and the value on
 * the right. The bar is one chart colour (a status tone would mean something it
 * doesn't). It is exposed as an ARIA `meter` named by the visible label; a native
 * `<meter>` can't be styled the same in every browser.
 */
export function Meter({ label, value, max = 100, weight, format }: { label: string; value: number; max?: number; weight?: number; format?: (value: number) => string }) {
  const id = useId();
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  return (
    <div className="grid grid-cols-[1fr_auto] items-baseline gap-x-3 gap-y-1">
      <div id={id} className="text-body">
        {label}
        {weight !== undefined && <span className="ml-1.5 text-small text-fg-subtle">{weight} %</span>}
      </div>
      <div className="text-body tabular-nums">{format ? format(value) : value}</div>
      <div role="meter" aria-labelledby={id} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} className="col-span-2 h-1.5 overflow-hidden rounded-full bg-surface-3">
        <div className="h-full rounded-full bg-chart-1" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
