/** Paragraphs of text. */
import { LineRuleType, Paragraph, TabStopType } from "docx";
import type {
  Block,
  Inline,
  Paragraph as ParagraphBlock,
} from "@typslate/core";
import { alignmentOf, BODY_STYLE, multipleOf, twips } from "../style.js";
import { ownPitch } from "./gaps.js";
import { writeInlines } from "./inlines.js";
import { lineOf } from "./line-height.js";
import { unhyphenated } from "./paragraph-parts.js";
import { DocxState, type DocxBlock, type RunStyle } from "./state.js";

/** A paragraph of the body or of a cell. */
export function writeParagraph(
  state: DocxState,
  block: ParagraphBlock,
  previous: Block | undefined,
  before: number | undefined,
): DocxBlock[] {
  const label = state.figureLabel;
  state.figureLabel = undefined;
  const spaced = before === undefined ? {} : { before };
  // A paragraph that turns justification off is set flush left
  const alignment = alignmentOf(
    block.align ?? (block.justify === false ? "start" : undefined),
    block.justify,
  );
  const aligned = alignment ? { alignment } : {};
  const body = state.style?.body;
  const pitch = ownPitch(state, block);
  const line = {
    ...(block.lineSpacing !== undefined
      ? multipleOf(block.lineSpacing)
      : pitch === undefined
        ? lineOf(state, block.content)
        : { line: twips(pitch), lineRule: LineRuleType.EXACT }),
    ...spaced,
  };
  const lined = Object.keys(line).length > 0 ? { spacing: line } : {};
  const left = {
    ...(block.indentLeft ? { left: twips(block.indentLeft) } : {}),
    ...(block.indentRight ? { right: twips(block.indentRight) } : {}),
  };
  const kept = {
    ...(block.keepWithNext ? { keepNext: true } : {}),
    ...(block.keepLines ? { keepLines: true } : {}),
  };
  const look: RunStyle = block.tracking
    ? { characterSpacing: twips(block.tracking) }
    : {};
  const whole = (paragraph: Paragraph) => [
    block.hyphenate === false && state.style?.body?.hyphenate
      ? unhyphenated(paragraph)
      : paragraph,
  ];
  // Tab stops measure from the margin; a cell's width is not known here
  const width = state.inCell ? undefined : state.pageWidth;
  const stops =
    width === undefined ? undefined : fillStopsOf(block.content, width);
  const tabbed = stops ? { tabStops: stops } : {};
  const content = stops ? block.content : withoutFills(block.content);
  // Text in a table cell is laid out on its own, not as a paragraph
  // of the body: no indent and no space around it
  if (!body || state.inCell)
    return whole(
      new Paragraph({
        ...(state.cellStyle ? { style: state.cellStyle } : {}),
        ...kept,
        ...aligned,
        ...tabbed,
        ...(state.inCell
          ? {
              spacing: { before: 0, after: 0, ...line },
              indent: { ...left, firstLine: 0 },
            }
          : {
              ...lined,
              ...(Object.keys(left).length > 0 ? { indent: left } : {}),
            }),
        children: state.marked(label, writeInlines(state, content, look)),
      }),
    );
  // Typst does not indent text set to the middle or the end and, by default,
  // only a paragraph that follows another
  const indented =
    !["center", "end", "right"].includes(block.align ?? "") &&
    ((block.indentAll ?? body.indentAll) || previous?.type === "paragraph");
  const own = block.firstLineIndent;
  const firstLine = !indented
    ? { firstLine: 0 }
    : own !== undefined
      ? { firstLine: twips(own) }
      : {};
  const indent =
    Object.keys(firstLine).length + Object.keys(left).length > 0
      ? { indent: { ...left, ...firstLine } }
      : {};
  return whole(
    new Paragraph({
      style: BODY_STYLE,
      ...kept,
      ...aligned,
      ...tabbed,
      ...indent,
      ...lined,
      children: state.marked(label, writeInlines(state, content, look)),
    }),
  );
}

/**
 * Tab stops that set the text after each fill of a line where Typst set
 * it: one fill sends it to the right edge, `width` from the margin; two
 * put what is between them in the middle. Undefined where none is needed.
 */
function fillStopsOf(
  inlines: readonly Inline[],
  width: number,
):
  | { type: (typeof TabStopType)[keyof typeof TabStopType]; position: number }[]
  | undefined {
  const most = Math.max(...fillsPerLine(inlines));
  if (most === 0) return undefined;
  const right = { type: TabStopType.RIGHT, position: twips(width) };
  return most === 1
    ? [right]
    : [{ type: TabStopType.CENTER, position: twips(width / 2) }, right];
}

/** How many fills each line of `inlines` has. */
function fillsPerLine(inlines: readonly Inline[]): number[] {
  const lines = [0];
  const visit = (items: readonly Inline[]) => {
    for (const inline of items)
      if (inline.type === "fill") lines[lines.length - 1]!++;
      else if (inline.type === "line-break") lines.push(0);
      else if ("content" in inline && inline.type !== "footnote")
        visit(inline.content);
  };
  visit(inlines);
  return lines;
}

/** `inlines` with each fill as a space, where no tab stop can stand in. */
function withoutFills(inlines: readonly Inline[]): Inline[] {
  return inlines.map((inline): Inline =>
    inline.type === "fill"
      ? { type: "text", text: " " }
      : "content" in inline && inline.type !== "footnote"
        ? ({ ...inline, content: withoutFills(inline.content) } as Inline)
        : inline,
  );
}
