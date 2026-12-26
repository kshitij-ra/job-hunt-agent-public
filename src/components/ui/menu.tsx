"use client";

import { Menu as BaseMenu } from "@base-ui/react/menu";
import Link from "next/link";
import { Check } from "lucide-react";
import { Fragment, type ReactElement, type ReactNode } from "react";
import { cn } from "@/lib/ui/cn";
import { renderIcon, type IconLike } from "./icon";
import { Kbd } from "./kbd";
import { ANCHORED_POPUP } from "./overlay";

export interface MenuItemSpec {
  label: string;
  icon?: IconLike;
  /** A trailing key hint, such as "E". */
  shortcut?: string;
  tone?: "danger";
  disabled?: boolean;
  /** Marks the choice in effect (a check mark, read out as "current"). */
  current?: boolean;
  /** Navigates (a Next link). */
  href?: string;
  /** Runs in the browser. Not available to server components (a function can't cross); use `href` or `form` there. */
  onSelect?: () => void;
  /**
   * Submits a form with `name` = `value` added: `form` is the form's `id` (the menu renders in a portal,
   * outside the form), and the form keeps its own `action`. React ignores a button's name and value when
   * it has a function `formAction`, so the pair goes in as a hidden field for the length of the submit.
   */
  form?: string;
  name?: string;
  value?: string;
}

export interface MenuSection {
  /** A small heading above the group. */
  label?: string;
  items: MenuItemSpec[];
}

const ITEM =
  "flex h-8 w-full cursor-default items-center gap-2 rounded-md px-2 text-left text-body text-fg select-none data-[disabled]:opacity-50 data-[highlighted]:bg-surface-2 pointer-coarse:h-11";

/** Submits the form with the item's name and value as a transient hidden field. */
function submitForm({ form, name, value }: MenuItemSpec) {
  const el = form ? document.getElementById(form) : null;
  if (!(el instanceof HTMLFormElement)) return;
  let field: HTMLInputElement | null = null;
  if (name) {
    field = document.createElement("input");
    field.type = "hidden";
    field.name = name;
    field.value = value ?? "";
    el.appendChild(field);
  }
  el.requestSubmit();
  field?.remove();
}

function Item({ spec }: { spec: MenuItemSpec }) {
  const inner = (
    <>
      {renderIcon(spec.icon)}
      <span className="min-w-0 flex-1 truncate">{spec.label}</span>
      {spec.current && (
        <>
          <span className="sr-only">(current)</span>
          <Check size={16} strokeWidth={1.75} aria-hidden="true" className="text-accent-text" />
        </>
      )}
      {spec.shortcut && <Kbd>{spec.shortcut}</Kbd>}
    </>
  );
  const cls = cn(ITEM, spec.tone === "danger" && "text-danger-text");
  if (spec.href)
    return (
      <BaseMenu.LinkItem render={<Link href={spec.href} />} className={cls}>
        {inner}
      </BaseMenu.LinkItem>
    );
  if (spec.form)
    return (
      <BaseMenu.Item disabled={spec.disabled} onClick={() => submitForm(spec)} className={cls}>
        {inner}
      </BaseMenu.Item>
    );
  return (
    <BaseMenu.Item disabled={spec.disabled} onClick={spec.onSelect} className={cls}>
      {inner}
    </BaseMenu.Item>
  );
}

/**
 * A menu (Base UI) opened by `trigger` (a button element). Arrow keys move,
 * type-ahead works, Esc closes and focus goes back to the trigger. The popup
 * scales from the trigger. Used for row actions and "More" in the selection bar.
 */
export function Menu({ trigger, sections, align = "end", side = "bottom" }: { trigger: ReactElement; sections: MenuSection[]; align?: "start" | "center" | "end"; side?: "top" | "bottom" }): ReactNode {
  return (
    <BaseMenu.Root>
      <BaseMenu.Trigger render={trigger} />
      <BaseMenu.Portal>
        <BaseMenu.Positioner side={side} align={align} sideOffset={4} className="z-50">
          <BaseMenu.Popup className={cn(ANCHORED_POPUP, "min-w-48 p-1")}>
            {sections.map((s, i) => (
              <Fragment key={s.label ?? i}>
                {i > 0 && <BaseMenu.Separator className="my-1 h-px bg-border" />}
                {s.label ? (
                  <BaseMenu.Group>
                    <BaseMenu.GroupLabel className="px-2 py-1 text-caption text-fg-muted">{s.label}</BaseMenu.GroupLabel>
                    {s.items.map((it) => (
                      <Item key={it.label} spec={it} />
                    ))}
                  </BaseMenu.Group>
                ) : (
                  s.items.map((it) => <Item key={it.label} spec={it} />)
                )}
              </Fragment>
            ))}
          </BaseMenu.Popup>
        </BaseMenu.Positioner>
      </BaseMenu.Portal>
    </BaseMenu.Root>
  );
}
