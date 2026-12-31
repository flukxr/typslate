/** The spacing between paragraphs (rules `spacing-between`, `spacing-contextual`, `spacing-auto`). */
import type { ParaProps } from "./props.ts";
import type { Settings } from "./settings.ts";

export interface Previous { style?: string; contextual: boolean; after: number; afterAuto?: boolean; list?: string }

export const previousOf = (p: ParaProps, s: Settings): Previous => ({
  after: afterOf(p, s), contextual: p.contextual, afterAuto: p.afterAuto,
  ...(p.style ? { style: p.style } : {}), ...(p.numId && p.numId !== "0" ? { list: p.numId } : {}),
});
/** After a table there is nothing to combine with: the next paragraph gets its spacing in full. */
export const AFTER_TABLE: Previous = { after: 0, contextual: false };

/** Rule `paragraph-border`: a border takes room above and below; neighbours with the same border share one. */
export const joined = (a: ParaProps | undefined, b: ParaProps | undefined): boolean =>
  a !== undefined && b !== undefined && a.borderKey !== "" && a.borderKey === b.borderKey && a.left === b.left && a.right === b.right;

/** The automatic spacing of HTML: 14 pt, and with doNotUseHTMLParagraphAutoSpacing 5 pt above and 10 pt below. */
export const beforeOf = (p: ParaProps, s: Settings): number => (p.beforeAuto ? (s.addSpacing ? 100 : 280) : p.before);
export const afterOf = (p: ParaProps, s: Settings): number => (p.afterAuto ? (s.addSpacing ? 200 : 280) : p.after);

/** Twips: how much stays after the paragraph before, and how much the next one adds. */
export function gap(previous: Previous | undefined, next: ParaProps, settings: Settings): { after: number; own: number } {
  const same = previous !== undefined && previous.style === next.style;
  // Automatic spacing disappears at the start of the document and of a cell and between the items of one list
  const listed = previous?.list !== undefined && previous.list === next.numId;
  const after = previous && !(previous.contextual && same) && !(previous.afterAuto && listed) ? previous.after : 0;
  const quiet = (next.contextual && same) || (next.beforeAuto && (previous === undefined || listed));
  const before = quiet ? 0 : beforeOf(next, settings);
  // The after of the paragraph before is taken off before even when its own contextualSpacing dropped it
  return { after, own: settings.addSpacing ? before : Math.max(before - (previous && !(previous.afterAuto && listed) ? previous.after : 0), 0) };
}
