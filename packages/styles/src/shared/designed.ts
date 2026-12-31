/** Pages laid out by hand, such as the title page: kept as the author set them. */
import type {
  Block,
  Inline,
  Paragraph,
  ParagraphStyle,
  Table,
} from "@typslate/core";
import { CAPITALS, filled, FONT_LINE, heightOf, unplaced } from "./heights.js";
import type { Of } from "./kinds.js";
import { startsPage } from "./spacing.js";
import { Thesis } from "./state.js";
import { formatCells } from "./tables.js";

// ------------------------------------------------------- Pages as set

/**
 * The blocks of a page the author laid out, as far apart as Typst set
 * them; space that takes what is left of the page does so in Word's lines.
 */
export function designedPage(
  thesis: Thesis,
  blocks: readonly Block[],
  size: number,
): Block[] {
  const out: Block[] = [];
  let spaces: Of<"spacing">[] = [];
  let previous: Block | undefined;
  for (const block of blocks) {
    if (block.type === "spacing") {
      spaces.push(block);
      continue;
    }
    if (spaces.some((space) => space.fill)) out.push(...spaces);
    else if (previous && block.gapBefore !== undefined) {
      const extra = block.gapBefore - sourcePitch(thesis, block);
      if (extra > 1) out.push({ type: "spacing", size: extra });
    } else {
      out.push(...spaces);
      const { spacing = 0, leading = 0 } = thesis.source;
      if (previous?.type === "paragraph" && spacing - leading > 1)
        out.push({ type: "spacing", size: spacing - leading });
    }
    spaces = [];
    out.push(designed(thesis, block, size));
    previous = block;
  }
  out.push(...spaces);
  return filled(thesis, out, takenAbove(thesis));
}

/** Height of what is on the page already, such as «ПРИЛОЖЕНИЕ А». */
function takenAbove(thesis: Thesis): number {
  let height = 0;
  for (const block of [...thesis.out].reverse()) {
    if (block.type === "page-break") break;
    height += heightOf(thesis, block, thesis.textWidth);
    if (startsPage(block)) break;
  }
  return height;
}

/** Distance between the lines Typst set a block's first text on. */
function sourcePitch(thesis: Thesis, block: Block): number {
  if (block.type === "table") {
    const lead = block.rows[0]?.[0]?.content[0];
    return lead ? sourcePitch(thesis, lead) : 0;
  }
  if (block.type !== "paragraph")
    return (
      (thesis.source.lineHeight ?? thesis.textSize * CAPITALS) +
      (thesis.source.leading ?? 0)
    );
  return pitchOf(
    block,
    sizeOf([block]) ?? thesis.source.size ?? thesis.textSize,
    thesis.source,
  );
}

/** The table with the space Typst left between its rows. */
function designedTable(
  thesis: Thesis,
  table: Of<"table">,
  size: number,
): Table {
  const between = table.rows.map((row, y) =>
    y === 0
      ? 0
      : Math.min(
          // An empty cell tells nothing of the space above its row
          ...row.flatMap(({ content: [lead] }) =>
            lead === undefined
              ? []
              : lead.gapBefore === undefined
                ? 0
                : lead.gapBefore -
                  sourcePitch(thesis, lead) -
                  (table.inset?.top ?? 0) -
                  (table.inset?.bottom ?? 0),
          ),
        ),
  );
  return formatCells(
    thesis,
    table,
    (block) => [designed(thesis, block, size)],
    (cell, row) =>
      between[row]! > 1 && Number.isFinite(between[row]!)
        ? {
            ...cell,
            content: [
              { type: "spacing", size: between[row]! },
              ...cell.content,
            ],
          }
        : cell,
  );
}

/**
 * A block of a page the author laid out, such as a title page: its look
 * and space stay, with Word's line spacing nearest to Typst's.
 */
function designed(thesis: Thesis, block: Block, size: number): Block {
  switch (block.type) {
    case "paragraph": {
      const own = sizeOf([block]);
      const { source } = thesis;
      const { align } = block;
      const justify = block.justify ?? source.justify ?? false;
      const indent =
        block.firstLineIndent ??
        (source.indentAll ? source.firstLineIndent : 0);
      return {
        type: "paragraph",
        content:
          size === thesis.textSize
            ? block.content
            : [{ type: "styled", style: { size }, content: block.content }],
        ...(align
          ? { align }
          : justify
            ? {}
            : { align: "start" as const, justify: false }),
        firstLineIndent: align === "center" ? 0 : (indent ?? 0),
        ...picked(block, [
          "indentLeft",
          "indentRight",
          "hyphenate",
          "tracking",
          "keepLines",
          "keepWithNext",
        ]),
        lineSpacing: spacingOf(block, own ?? source.size ?? size, source),
      };
    }
    case "table":
      return designedTable(thesis, block, size);
    case "list":
      return {
        ...block,
        items: block.items.map((item) =>
          item.map((child) => designed(thesis, child, size)),
        ),
      };
    case "figure":
      return {
        ...(unplaced(block) as Of<"figure">),
        body: block.body.map((child) => designed(thesis, child, size)),
      };
    default:
      return unplaced(block);
  }
}

/**
 * Blocks of pages laid out by hand, such as the title page of a user manual:
 * those with space that takes what is left of the page.
 */
export function designedPages(blocks: readonly Block[]): Set<number> {
  const found = new Set<number>();
  let page: number[] = [];
  let fills = false;
  const finish = () => {
    if (fills) page.forEach((index) => found.add(index));
    page = [];
    fills = false;
  };
  blocks.forEach((block, index) => {
    if (
      block.type === "page-break" ||
      block.type === "outline" ||
      block.type === "bibliography" ||
      (block.type === "heading" && block.level === 1)
    )
      finish();
    else page.push(index);
    if (block.type === "spacing" && block.fill) fills = true;
  });
  finish();
  return found;
}

/** Size of the blocks' text where all that sets one agree on the largest. */
export function sizeOf(blocks: readonly Block[]): number | undefined {
  let size: number | undefined;
  const visit = (inlines: readonly Inline[]) => {
    for (const inline of inlines) {
      if (inline.type === "styled" && inline.style.size !== undefined)
        size = Math.max(size ?? 0, inline.style.size);
      if ("content" in inline && inline.type !== "footnote")
        visit(inline.content);
    }
  };
  for (const block of blocks)
    if (block.type === "paragraph") visit(block.content);
  return size;
}

/** Word's line spacing, single or one and a half, nearest to Typst's. */
function spacingOf(
  block: Paragraph,
  size: number,
  source: ParagraphStyle,
): number {
  return pitchOf(block, size, source) / (size * FONT_LINE) > 1.3 ? 1.5 : 1;
}

/** Distance between the lines of a paragraph as Typst set them. */
function pitchOf(
  block: Paragraph,
  size: number,
  source: ParagraphStyle,
): number {
  const leading = block.leading ?? source.leading ?? size * CAPITALS;
  return block.pitch ?? size * CAPITALS + leading;
}

/** Those of the paragraph's own settings that it has. */
export function picked<K extends keyof Paragraph>(
  block: Paragraph,
  keys: readonly K[],
): Pick<Paragraph, K> {
  return Object.fromEntries(
    keys.flatMap((key) =>
      block[key] === undefined ? [] : [[key, block[key]]],
    ),
  ) as Pick<Paragraph, K>;
}
