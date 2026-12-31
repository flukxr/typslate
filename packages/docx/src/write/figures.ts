/** Figures and their captions. */
import {
  AlignmentType,
  Table as DocxTable,
  LineRuleType,
  Paragraph,
} from "docx";
import type { Block, Figure } from "@typslate/core";
import { eachBlock } from "../pages.js";
import { alignmentOf, twips } from "../style.js";
import { writeBlock, writeBlocks } from "./blocks.js";
import { leadingLook } from "./furniture.js";
import { imageParagraph } from "./images.js";
import { writeInlines } from "./inlines.js";
import { lineOf } from "./line-height.js";
import { keptWithNext, unhyphenated } from "./paragraph-parts.js";
import { DocxState, type DocxBlock } from "./state.js";

/**
 * The caption style of a kind of figure. Word lists figures by the style of
 * their captions, so each kind has its own, based on Caption, for a list of
 * figures or of tables to take those of its kind only. The name holds the
 * kind in letters and digits alone, as the TOC field gives style names
 * between commas.
 */
export const captionStyleOf = (kind: string) => {
  const token = [...kind]
    .map((char) =>
      /^[A-Za-z0-9]$/.test(char)
        ? char
        : `_${char.codePointAt(0)!.toString(16)}`,
    )
    .join("");
  return { id: `TypslateCaption_${token}`, name: `Caption ${token}` };
};

/** The kinds of figures in the blocks, in order. */
export function figureKinds(blocks: readonly Block[]): string[] {
  const kinds = new Set<string>();
  eachBlock(blocks, (block) => {
    if (block.type === "figure" && block.kind !== undefined)
      kinds.add(block.kind);
  });
  return [...kinds];
}

export function captionStylesOf(blocks: readonly Block[]) {
  return figureKinds(blocks).map((kind) => ({
    ...captionStyleOf(kind),
    basedOn: "Caption",
    next: "Normal",
    quickFormat: true,
    // Word's caption leaves space below it; where Typst set the block after
    // a figure is measured from the caption's baseline
    paragraph: { spacing: { after: 0 } },
  }));
}

/**
 * Keeps `blocks` on one page, as Typst keeps a figure: Word moves a line
 * to the next page along with the one it is kept with. Those that take
 * more than a page still divide.
 */
export function keptTogether(
  state: DocxState,
  blocks: DocxBlock[],
): DocxBlock[] {
  const rows = blocks.flatMap((block) =>
    block instanceof Paragraph
      ? [[block]]
      : block instanceof DocxTable
        ? (state.rowLines.get(block) ?? [])
        : [],
  );
  for (const paragraph of rows.slice(0, -1).flat()) keptWithNext(paragraph);
  return blocks;
}

export async function writeFigure(
  state: DocxState,
  block: Figure,
  listLevel: number,
  before?: number,
): Promise<DocxBlock[]> {
  if (!block.caption) {
    // Without a caption a reference leads to the picture itself
    const [first, ...rest] = block.body;
    if (first?.type === "image")
      return [
        await imageParagraph(state, first, block.label, before),
        ...(await writeFigureBody(state, rest, listLevel)),
      ];
    // Nor is there one to a theorem, which starts with its number
    if (first?.type === "paragraph") state.figureLabel = block.label;
    return writeFigureBody(state, block.body, listLevel, before);
  }
  const top = block.captionPosition === "top";
  const { keepWithBody, aboveBody } = state.style?.captions ?? {};
  const outer = state.keptWithCaption;
  state.keptWithCaption = keepWithBody === true && !top;
  let body: DocxBlock[];
  try {
    body = await writeFigureBody(
      state,
      block.body,
      listLevel,
      top ? undefined : before,
    );
  } finally {
    state.keptWithCaption = outer;
  }
  const captionLine = state.style?.captions
    ? undefined
    : lineOf(state, block.caption);
  const captionSpacing = {
    ...(captionLine ??
      (block.captionPitch !== undefined && !state.style?.captions
        ? {
            line: twips(block.captionPitch),
            lineRule: LineRuleType.EXACT,
          }
        : {})),
    ...(top && before !== undefined ? { before } : {}),
    ...(top && aboveBody !== undefined ? { after: twips(aboveBody) } : {}),
  };
  // The number looks like the text it stands before
  const [lead] = writeInlines(
    state,
    leadingLook(block.caption, block.captionPrefix ?? ""),
    {},
  );
  const written = new Paragraph({
    style: block.kind === undefined ? "Caption" : captionStyleOf(block.kind).id,
    ...(Object.keys(captionSpacing).length > 0
      ? { spacing: captionSpacing }
      : {}),
    ...(top && keepWithBody ? { keepNext: true } : {}),
    alignment: alignmentOf(block.captionAlign) ?? AlignmentType.CENTER,
    children: state.marked(block.label, [
      ...(block.captionPrefix && lead ? [lead] : []),
      ...writeInlines(state, block.caption, {}),
    ]),
  });
  const caption =
    block.captionHyphenate === false && state.style?.body?.hyphenate
      ? unhyphenated(written)
      : written;
  return block.captionPosition === "top"
    ? [caption, ...body]
    : [...body, caption];
}

async function writeFigureBody(
  state: DocxState,
  blocks: readonly Block[],
  listLevel: number,
  before?: number,
): Promise<DocxBlock[]> {
  const outer = state.inFigure;
  state.inFigure = true;
  try {
    // The space before the figure goes before its first block
    const [first, ...rest] = blocks;
    if (before === undefined || !first)
      return await writeBlocks(state, blocks, listLevel);
    return [
      ...(await writeBlock(state, first, listLevel, undefined, before)),
      ...(await writeBlocks(state, rest, listLevel)),
    ];
  } finally {
    state.inFigure = outer;
  }
}
