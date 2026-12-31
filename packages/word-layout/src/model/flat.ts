/** The contents of a cell or a footnote as one column of lines, with the spacing inside the heights. */
import type { Block } from "./document.ts";
import { WIDOW } from "./flow.ts";
import { setParagraph, type Context, type SetLine } from "./paragraph.ts";
import { AFTER_TABLE, afterOf, gap, joined, previousOf, type Previous } from "./spacing.ts";
import type { ParaProps } from "./props.ts";
import { rowHeights } from "./table.ts";
import { fromTwips } from "./units.ts";

export interface FlatLine {
  line?: SetLine;
  /** The spacing above the line, and the whole height with it and with the spacing under the paragraph's last line. */
  above: number; height: number;
  /** Whether a new page may start with this line (widows and orphans, keep lines together). */
  breakable: boolean;
}

/** `holds`: whether widow control, keep lines and keep with next apply: in cells only from mode 15, in footnotes always. */
export function flatten(blocks: readonly Block[], width: number, context: Context, holds = true): FlatLine[] {
  const out: FlatLine[] = [];
  let previous: Previous | undefined;
  for (const [index, block] of blocks.entries()) {
    if (block.type === "table") {
      for (const height of rowHeights(block, context, width)) out.push({ above: 0, height, breakable: true });
      previous = AFTER_TABLE;
      continue;
    }
    const { props } = block;
    const lines = setParagraph(block, width, context);
    const space = gap(previous, props, context.settings), last = index === blocks.length - 1;
    const after = last && props.afterAuto ? 0 : afterOf(props, context.settings);
    const near = (i: number): ParaProps | undefined => { const b = blocks[i]; return b?.type === "paragraph" ? b.props : undefined; };
    const over = joined(near(index - 1), props) ? 0 : props.borderTop, under = joined(props, near(index + 1)) ? 0 : props.borderBottom;
    if (previous && space.after < previous.after) out[out.length - 1]!.height -= fromTwips(previous.after - space.after);
    lines.forEach((line, i) => {
      const above = i === 0 ? fromTwips(space.own + over) : 0;
      out.push({
        line, above, height: above + line.box.height + (i === lines.length - 1 ? fromTwips(after + under) : 0),
        breakable: !holds || (i === 0 ? !near(index - 1)?.keepNext : !props.keepLines && (!props.widowControl || (i >= WIDOW && lines.length - i >= WIDOW))),
      });
    });
    previous = previousOf(props, context.settings);
  }
  return out;
}

export const total = (lines: readonly FlatLine[]): number => lines.reduce((s, l) => s + l.height, 0);

/** How many lines from the top can stay in `room`: the farthest break allowed. */
export function pieceOf(lines: readonly FlatLine[], room: number): number {
  let used = 0, best = 0;
  for (let i = 0; i < lines.length; i++) {
    used += lines[i]!.height;
    if (used > room) break;
    if (i === lines.length - 1 || lines[i + 1]!.breakable) best = i + 1;
  }
  return best;
}
