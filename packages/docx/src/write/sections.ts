/** Sections: pages with one setup. */
import type { Block, IrDocument, PageStyle } from "@typslate/core";
import { textHeight, textWidth } from "../style.js";
import { writeBlocks } from "./blocks.js";
import { DocxState, type DocxBlock } from "./state.js";

/** Pages with one setup, counted on, with a header and footer or without. */
interface Section {
  readonly page: PageStyle | undefined;
  /** Whether the header and footer are printed from its first page on. */
  readonly startsFurniture: boolean;
  /** The number of its first page, where it does not go on from before. */
  readonly number: number | undefined;
  readonly blocks: readonly Block[];
}

/**
 * The document cut at the page breaks where the header and footer start, the
 * pages are counted anew or their size and margins change.
 */
export function sectionsOf({ blocks, style }: IrDocument): Section[] {
  const late = blocks.some(
    (block) => block.type === "page-break" && block.startsFurniture === true,
  );
  const out: Section[] = [];
  let page = style?.firstPage ?? style?.page;
  let startsFurniture = !late;
  let number: number | undefined;
  let from = 0;
  blocks.forEach((block, index) => {
    if (
      block.type !== "page-break" ||
      !(block.startsFurniture || block.page || block.number !== undefined)
    )
      return;
    const section = blocks.slice(from, index);
    out.push({ page, startsFurniture, number, blocks: section });
    page = block.page ?? page;
    startsFurniture = block.startsFurniture === true;
    number = block.number;
    from = index + 1;
  });
  out.push({ page, startsFurniture, number, blocks: blocks.slice(from) });
  return out;
}

/** The blocks of pages set up as `page`. */
export function writeSection(
  state: DocxState,
  page: PageStyle | undefined,
  blocks: readonly Block[],
): Promise<DocxBlock[]> {
  state.pageWidth = state.width = textWidth(page);
  state.pageHeight = textHeight(page);
  return writeBlocks(state, blocks, 0);
}
