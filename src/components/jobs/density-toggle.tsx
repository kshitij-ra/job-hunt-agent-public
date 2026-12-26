import { Rows3, Rows4 } from "lucide-react";
import { setDensity } from "@/app/actions";
import { Button } from "@/components/ui/button";
import type { Density } from "./jobs-table";

const FORM_ID = "density-form";

/** The form behind `DensityToggle`. It sits outside the filter bar, because a form can't be nested in another. */
export function DensityForm({ density, back }: { density: Density; back: string }) {
  return (
    <form id={FORM_ID} action={setDensity} className="hidden">
      <input type="hidden" name="density" value={density === "compact" ? "comfortable" : "compact"} />
      <input type="hidden" name="back" value={back} />
    </form>
  );
}

/** Switches the table between roomy and compact rows. Hidden where the list is cards, which have one density. */
export function DensityToggle({ density }: { density: Density }) {
  const compact = density === "compact";
  return <Button type="submit" form={FORM_ID} iconOnly variant="ghost" icon={compact ? <Rows3 /> : <Rows4 />} aria-label={compact ? "Use comfortable rows" : "Use compact rows"} className="max-md:hidden" />;
}
