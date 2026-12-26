import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Switch } from "@/components/ui/switch";
import type { Config } from "@/lib/config";
import { fieldName, onName, seenName, valueAt, type SettingField as Spec } from "@/lib/settings";
import { formatCount } from "@/lib/ui/format";
import { humanize } from "@/lib/ui/status";

/**
 * One editable value of config.yaml. The names come from src/lib/settings.ts,
 * which also reads them back; a switch that is off sends nothing, so it (and a
 * count) carries a `seen:` marker saying it was on the form.
 */
export function SettingField({ f, cfg }: { f: Spec; cfg: Config }) {
  const v = valueAt(cfg, f.path);
  const name = fieldName(f.path);
  const seen = <input type="hidden" name={seenName(f.path)} value="1" />;
  switch (f.kind) {
    case "bool":
      return (
        <div className="min-w-0">
          {seen}
          <Switch name={name} label={f.label} hint={f.help} defaultChecked={v === true} />
        </div>
      );
    case "count": {
      const n = Number(v ?? 0);
      return (
        <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-6 gap-y-1">
          {seen}
          <Switch name={onName(f.path)} label={f.label} hint={f.help} defaultChecked={n > 0} className="flex-1 basis-64" />
          <label className="inline-flex shrink-0 items-center gap-2 text-body text-fg-muted">
            <span>
              <span className="sr-only">{f.label}: </span>up to
            </span>
            <Input type="number" name={name} min={1} max={f.max} defaultValue={n > 0 ? n : f.onDefault} className="w-20!" />
            per run
          </label>
        </div>
      );
    }
    case "int":
    case "number":
      return (
        <Field label={f.label} hint={f.help} className="min-w-0">
          <Input type="number" name={name} min={f.min} max={f.max} step={f.kind === "int" ? 1 : "any"} defaultValue={v == null ? "" : String(v)} className="max-w-32" />
        </Field>
      );
    case "list": {
      const items = (Array.isArray(v) ? v : []) as string[];
      return (
        <Field label={`${f.label} (${formatCount(items.length)})`} hint={f.help} className="min-w-0">
          <Textarea name={name} rows={7} spellCheck={false} defaultValue={items.join("\n")} className="font-mono" />
        </Field>
      );
    }
    case "enum":
      return (
        <Field label={f.label} hint={f.help} className="min-w-0">
          <Select name={name} defaultValue={String(v)} className="max-w-56">
            {f.options?.map((o) => (
              <option key={String(o)} value={String(o)}>
                {humanize(String(o))}
              </option>
            ))}
          </Select>
        </Field>
      );
  }
}
