/** Small pure text helpers for the display components. */

/** True for values that show nothing: null, undefined, false, and strings that are empty or only whitespace. */
export function isBlank(node: unknown): boolean {
  if (node === null || node === undefined || node === false) return true;
  if (typeof node === "string") return node.trim() === "";
  if (Array.isArray(node)) return node.every(isBlank);
  return false;
}

export interface UnchangedSplit {
  head: string;
  /** The folded middle; "" when the text is short enough to show whole. */
  hidden: string;
  tail: string;
  hiddenLines: number;
}

/**
 * Folds the middle of a long unchanged run of a diff: keeps `keep` lines at
 * each end and hides the rest when the run is longer than `keep * 2 + 2` lines, so
 * a fold always hides at least three lines.
 */
export function splitUnchanged(value: string, keep = 2): UnchangedSplit {
  const lines = value.split("\n");
  if (lines.length <= keep * 2 + 2) return { head: value, hidden: "", tail: "", hiddenLines: 0 };
  return {
    head: lines.slice(0, keep).join("\n"),
    hidden: lines.slice(keep, lines.length - keep).join("\n"),
    tail: lines.slice(lines.length - keep).join("\n"),
    hiddenLines: lines.length - keep * 2,
  };
}
