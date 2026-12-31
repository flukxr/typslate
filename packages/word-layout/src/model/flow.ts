/** Where a paragraph breaks: widows and orphans, keep lines, keep with next, a hyphen at the bottom of a page. */
import type { Row } from "./rows.ts";
import type { ParaProps } from "./props.ts";

export type PageRuleId =
  | "out-of-room" | "orphan" | "widow" | "keep-lines" | "keep-next"
  | "keep-next-tail" | "hyphen-at-bottom" | "page-break" | "column-break" | "page-break-before" | "section" | "footnote" | "table-row";

/** Widow control keeps two lines together (ECMA-376, 17.3.1.44). */
export const WIDOW = 2;

export interface Split { at: number; rule: PageRuleId }

/** How many lines from the top fit; `fits(y, i)` answers for one line standing at `y`. */
export function fitCount(lines: readonly Row[], top: number, fits: (y: number, i: number) => boolean): number {
  let y = top, i = 0;
  while (i < lines.length && fits(y, i)) y += lines[i++]!.box.height;
  return i;
}

/**
 * Rule `widow-control`. Of the `count` lines left, `fit` fit (0 < fit < count).
 * Returns how many lines stay on the page; 0 when all that is left moves on.
 */
export function widowSplit(fit: number, count: number, props: ParaProps, whole: boolean): Split {
  if (whole) return { at: 0, rule: "keep-lines" };
  if (!props.widowControl) return { at: fit, rule: "out-of-room" };
  if (fit < WIDOW) return { at: 0, rule: "orphan" };
  if (count - fit < WIDOW) {
    const at = count - WIDOW;
    return at < WIDOW ? { at: 0, rule: "widow" } : { at, rule: "widow" };
  }
  return { at: fit, rule: "out-of-room" };
}

/**
 * Rule `hyphen-at-bottom`: a page does not end with a hyphen, it gives up exactly one line.
 * If that would leave a single opening line, with widow control the whole paragraph moves on.
 */
export function hyphenSplit(split: Split, lines: readonly Row[], from: number, props: ParaProps, startsHere: boolean): Split {
  if (split.at === 0 || !lines[from + split.at - 1]!.hyphen) return split;
  const at = split.at - 1;
  if (startsHere && props.widowControl && at < WIDOW) return { at: 0, rule: "hyphen-at-bottom" };
  return at === 0 && !startsHere ? split : { at, rule: "hyphen-at-bottom" };
}

/** Rule `keep-next`: a keepNext paragraph that can be split gives the next one only its tail. */
export function splitsKept(props: ParaProps, count: number, mode: number): boolean {
  return mode >= 15 && props.keepNext && !props.keepLines && count >= (props.widowControl ? 2 * WIDOW : 2);
}

/** How many lines from the top must stand on the page for the paragraph to start there. */
export function neededLines(props: ParaProps, count: number): number {
  if (props.keepLines) return count;
  if (!props.widowControl) return Math.min(1, count);
  return count < 2 * WIDOW ? count : WIDOW;
}
