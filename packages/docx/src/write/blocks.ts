/** Blocks, each by its kind. */
import { LineRuleType, PageBreak, Paragraph, TextRun } from "docx";
import type { Block } from "@typslate/core";
import { twips } from "../style.js";
import { headingStyleOf } from "../measured.js";
import { writeCode } from "./code.js";
import { keptTogether, writeFigure } from "./figures.js";
import { writeMath } from "./formulas.js";
import { afterBefore, beforeOf, loweredBy, shortfallAfter } from "./gaps.js";
import { writeHeading } from "./headings.js";
import { imageParagraph } from "./images.js";
import { writeList } from "./lists.js";
import { writeBibliography, writeOutline } from "./outlines.js";
import { emptyLine, emptyTextLine } from "./paragraph-parts.js";
import { writeParagraph } from "./paragraphs.js";
import { DocxState, type DocxBlock } from "./state.js";
import { writeTable } from "./tables.js";

export async function writeBlocks(
  state: DocxState,
  blocks: readonly Block[],
  listLevel: number,
): Promise<DocxBlock[]> {
  const out: DocxBlock[] = [];
  let previous: Block | undefined;
  // The block before that Word puts space after: `spacing` blocks leave it
  let written: Block | undefined;
  for (const [index, block] of blocks.entries()) {
    // A measured gap already holds the spacing before it
    if (
      block.type === "spacing" &&
      isPlaced(blocks.slice(index + 1).find((next) => next.type !== "spacing"))
    )
      continue;
    // A heading that starts a page breaks it itself: Typst skips the weak
    // break such a heading makes right after an explicit one
    if (block.type === "page-break") {
      const next = blocks
        .slice(index + 1)
        .find((other) => other.type !== "spacing");
      if (
        next?.type === "heading" &&
        headingStyleOf(state.style, next).startsPage
      )
        continue;
    }
    const next = blocks
      .slice(index + 1)
      .find((other) => other.type !== "spacing");
    const shortfall = shortfallAfter(state, block, next);
    const after = afterBefore(state, block, next);
    let before = beforeOf(state, block, written, shortfall);
    // Word drops the space before a paragraph at the top of a page: an
    // empty line of that height keeps it
    if (
      before !== undefined &&
      before > 0 &&
      block.fromTop !== undefined &&
      written?.type === "page-break" &&
      block.type !== "heading" &&
      block.type !== "table"
    ) {
      out.push(emptyLine(before));
      before = undefined;
    }
    out.push(
      ...(await writeBlock(
        state,
        block,
        listLevel,
        previous,
        before,
        loweredBy(state, block, written, shortfall),
        after,
      )),
    );
    previous = block;
    if (block.type !== "spacing") written = block;
  }
  return out;
}

export async function writeBlock(
  state: DocxState,
  block: Block,
  listLevel: number,
  previous?: Block,
  before?: number,
  lowered = 0,
  after?: number,
): Promise<DocxBlock[]> {
  switch (block.type) {
    case "heading":
      return writeHeading(state, block, before, lowered, after);
    case "paragraph":
      return writeParagraph(state, block, previous, before);
    case "list":
      return writeList(state, block, listLevel, before);
    case "code-block":
      return writeCode(state, block, before);
    case "math-block":
      return writeMath(state, block);
    case "table":
      // Word sets no space before a table: an empty line of that height
      // stands in for it
      return [
        ...(before !== undefined && before > 0 ? [emptyLine(before)] : []),
        await writeTable(state, block),
      ];
    case "figure": {
      const outer = state.whole;
      state.whole = !block.breakable;
      try {
        const written = await writeFigure(state, block, listLevel, before);
        return block.breakable ? written : keptTogether(state, written);
      } finally {
        state.whole = outer;
      }
    }
    case "image":
      return [await imageParagraph(state, block, undefined, before)];
    case "page-break":
      // Word puts the break on a line of its own: kept a point high, it
      // fits on a page Typst filled to the bottom, as `v(1fr)` does
      return [
        new Paragraph({
          spacing: {
            before: 0,
            after: 0,
            line: 20,
            lineRule: LineRuleType.EXACT,
          },
          children: [new PageBreak()],
        }),
      ];
    case "spacing":
      // An empty line of exactly that height, with no spacing of its own
      return [
        block.line ? emptyTextLine(block.line) : emptyLine(twips(block.size)),
      ];
    case "outline":
      return writeOutline(state, block);
    case "bibliography":
      return writeBibliography(state, block);
    case "unsupported":
      return [new Paragraph({ children: [new TextRun({ text: block.text })] })];
  }
}

/** Whether where `block` stands is measured, with the space above it. */
function isPlaced(block: Block | undefined): boolean {
  return block?.gapBefore !== undefined || block?.fromTop !== undefined;
}
