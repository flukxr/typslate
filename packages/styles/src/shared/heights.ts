/** Heights of blocks on a page. */
import type { Block, Inline } from "@typslate/core";
import { textOf } from "./inlines.js";
import { boldWidth } from "./metrics.js";
import { sizeOf } from "./designed.js";
import type { Of } from "./kinds.js";
import type { Thesis } from "./state.js";

/** Height of a line of Times New Roman, as a share of its size. */
export const FONT_LINE = 1.15;

/** Height of its capitals, from which Typst counts a line. */
export const CAPITALS = 0.66;

/** Kept free at the end of a page, for lines that wrap in Word only. */
const PAGE_SLACK = 16;

/** The page with its fills sharing what its other blocks leave of it. */
export function filled(
  thesis: Thesis,
  blocks: readonly Block[],
  above: number,
): Block[] {
  const fills = blocks.flatMap((block) =>
    block.type === "spacing" && block.fill ? [block.size] : [],
  );
  const share = fills.reduce((total, size) => total + size, 0);
  if (share === 0) return [...blocks];
  const taken = blocks.reduce(
    (total, block) => total + heightOf(thesis, block, thesis.textWidth),
    above,
  );
  const left = Math.max(thesis.textHeight - PAGE_SLACK - taken, 0);
  return blocks.map((block) =>
    block.type === "spacing" && block.fill
      ? { ...block, size: (block.size / share) * left }
      : block,
  );
}

/** Estimated height in Word of a block of a page laid out by hand. */
export function heightOf(thesis: Thesis, block: Block, width: number): number {
  const { textSize } = thesis;
  switch (block.type) {
    case "spacing":
      return block.fill ? 0 : block.size;
    case "heading": {
      const style = thesis.guide.style.headings[block.level - 1];
      return (
        textSize * FONT_LINE * 1.5 + (style?.above ?? 0) + (style?.below ?? 0)
      );
    }
    case "paragraph": {
      const size = sizeOf([block]) ?? textSize;
      const room = Math.max(width - (block.indentLeft ?? 0), size);
      const lines = linesOf(block.content).reduce(
        (total, line) =>
          total + Math.max(Math.ceil(boldWidth(line, size) / room), 1),
        0,
      );
      return lines * size * FONT_LINE * (block.lineSpacing ?? 1.5);
    }
    case "table":
      return block.rows.reduce(
        (total, row) =>
          total +
          (block.inset?.top ?? 0) +
          (block.inset?.bottom ?? 0) +
          Math.max(
            0,
            ...row.map((cell) =>
              cell.content.reduce(
                (sum, child) =>
                  sum + heightOf(thesis, child, width / block.columns),
                0,
              ),
            ),
          ),
        0,
      );
    case "figure":
      return block.body.reduce(
        (total, child) => total + heightOf(thesis, child, width),
        block.caption ? thesis.guide.blankLine.size : 0,
      );
    case "image":
      return block.height ?? 0;
    case "list":
      return block.items
        .flat()
        .reduce((total, child) => total + heightOf(thesis, child, width), 0);
    default:
      return textSize * FONT_LINE * 1.5;
  }
}

/** The text of a paragraph, by the lines its breaks make. */
function linesOf(inlines: readonly Inline[]): string[] {
  const lines = [""];
  const visit = (items: readonly Inline[]) => {
    for (const inline of items)
      if (inline.type === "line-break") lines.push("");
      else if ("content" in inline && inline.type !== "footnote")
        visit(inline.content);
      else lines[lines.length - 1] += textOf([inline]);
  };
  visit(inlines);
  return lines;
}

/** The block without where Typst set it, which the style changes. */
export function unplaced(block: Block): Block {
  const { gapBefore: _gap, ...rest } = block;
  return rest;
}

/** The picture no wider than the text. */
export function fitted(thesis: Thesis, image: Of<"image">): Block {
  const { width, height } = image;
  const { textWidth } = thesis;
  const scale =
    width !== undefined && width > textWidth ? textWidth / width : 1;
  return {
    ...(unplaced(image) as Of<"image">),
    ...(width !== undefined && height !== undefined
      ? { width: width * scale, height: height * scale }
      : {}),
  };
}
