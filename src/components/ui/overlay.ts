/**
 * Class strings shared by the overlay components (dialog, confirm, menu, popover).
 * Motion: popups scale from their trigger
 * (`--transform-origin`), dialogs from the centre; 0.96 to 1 plus a fade; exits
 * are faster than enters; reduced motion keeps the fade and drops the scale.
 */

/** The dimmed layer behind a dialog. */
export const BACKDROP =
  "fixed inset-0 z-40 bg-scrim transition-opacity duration-(--dur-base) ease-(--ease-out) data-[ending-style]:opacity-0 data-[ending-style]:duration-(--dur-fast) data-[starting-style]:opacity-0";

/** A centred dialog panel. `scale` and `translate` are separate CSS properties, so the centring never fights the animation. */
export const DIALOG_POPUP =
  "fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-2rem)] w-[min(28rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 overflow-y-auto rounded-lg bg-surface p-5 text-fg shadow-overlay transition-[opacity,scale] duration-(--dur-base) ease-(--ease-out) data-[ending-style]:scale-[0.96] data-[ending-style]:opacity-0 data-[ending-style]:duration-(--dur-fast) data-[starting-style]:scale-[0.96] data-[starting-style]:opacity-0 motion-reduce:data-[ending-style]:scale-100 motion-reduce:data-[starting-style]:scale-100";

/** A menu or popover panel anchored to its trigger. */
export const ANCHORED_POPUP =
  "origin-(--transform-origin) rounded-lg bg-surface text-fg shadow-raised transition-[opacity,scale] duration-(--dur-fast) ease-(--ease-out) data-[ending-style]:scale-[0.96] data-[ending-style]:opacity-0 data-[ending-style]:duration-100 data-[starting-style]:scale-[0.96] data-[starting-style]:opacity-0 motion-reduce:data-[ending-style]:scale-100 motion-reduce:data-[starting-style]:scale-100";
