import { cva, type VariantProps } from "class-variance-authority";
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/ui/cn";
import { renderIcon, type IconLike } from "./icon";
import { Tooltip } from "./tooltip";

const SOLID = ["primary", "secondary", "ghost", "danger"] as const;

/**
 * The one button look. Heights 28 / 32 / 40 px, and
 * 44 px on touch screens. Exported so a `<Link>` can look like a button.
 */
export const buttonVariants = cva(
  "press inline-flex shrink-0 cursor-pointer select-none items-center justify-center gap-1.5 whitespace-nowrap text-body font-medium disabled:cursor-default disabled:opacity-50 aria-disabled:cursor-default aria-disabled:opacity-50",
  {
    variants: {
      variant: {
        primary: "rounded-md bg-accent text-accent-fg hover:bg-accent-hover",
        secondary: "rounded-md bg-surface text-fg shadow-card hover:bg-surface-2",
        ghost: "rounded-md bg-transparent text-fg hover:bg-surface-2",
        danger: "rounded-md bg-surface text-danger-text shadow-card hover:bg-tone-danger-bg",
        link: "rounded-sm bg-transparent text-accent-text underline-offset-2 hover:underline",
      },
      size: { sm: "", md: "", lg: "" },
      iconOnly: { true: "", false: "" },
    },
    compoundVariants: [
      // Label buttons: height and horizontal padding by size. Links are inline text and keep neither.
      { variant: [...SOLID], size: "sm", iconOnly: false, class: "h-7 px-2.5 text-small pointer-coarse:min-h-11" },
      { variant: [...SOLID], size: "md", iconOnly: false, class: "h-8 px-3 pointer-coarse:min-h-11" },
      { variant: [...SOLID], size: "lg", iconOnly: false, class: "h-10 px-4 pointer-coarse:min-h-11" },
      // Icon-only buttons are square.
      { variant: [...SOLID], size: "sm", iconOnly: true, class: "size-7 pointer-coarse:size-11" },
      { variant: [...SOLID], size: "md", iconOnly: true, class: "size-8 pointer-coarse:size-11" },
      { variant: [...SOLID], size: "lg", iconOnly: true, class: "size-10 pointer-coarse:size-11" },
    ],
    defaultVariants: { variant: "secondary", size: "md", iconOnly: false },
  },
);

type Look = Pick<NonNullable<VariantProps<typeof buttonVariants>>, "variant" | "size">;
type Content =
  | { iconOnly: true; icon: IconLike; "aria-label": string; children?: never }
  | { iconOnly?: false; icon?: IconLike };

export type ButtonProps = Omit<ComponentProps<"button">, "children"> & Look & Content & { children?: ReactNode };

/**
 * A button for any action that isn't navigation. `type` defaults to "button";
 * use `SubmitButton` to submit a form. An icon-only button needs an
 * `aria-label`, which doubles as its tooltip.
 */
export function Button({ variant, size, icon, iconOnly, className, children, type = "button", ...rest }: ButtonProps) {
  const button = (
    <button type={type} className={cn(buttonVariants({ variant, size, iconOnly: !!iconOnly }), className)} {...rest}>
      {renderIcon(icon)}
      {children}
    </button>
  );
  return iconOnly ? <Tooltip label={rest["aria-label"]}>{button}</Tooltip> : button;
}

export type ButtonLinkProps = Omit<ComponentProps<typeof Link>, "children"> & Look & Content & { children?: ReactNode };

/** A Next `<Link>` that looks like a button. */
export function ButtonLink({ variant, size, icon, iconOnly, className, children, ...rest }: ButtonLinkProps) {
  const link = (
    <Link className={cn(buttonVariants({ variant, size, iconOnly: !!iconOnly }), className)} {...rest}>
      {renderIcon(icon)}
      {children}
    </Link>
  );
  return iconOnly ? <Tooltip label={rest["aria-label"]}>{link}</Tooltip> : link;
}
