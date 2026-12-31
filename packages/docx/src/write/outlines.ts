/** Tables of contents and bibliographies. */
import {
  HeadingLevel,
  Paragraph,
  StyleLevel,
  TableOfContents,
  TextRun,
} from "docx";
import type { Bibliography, Outline } from "@typslate/core";
import { BODY_STYLE, twips } from "../style.js";
import { captionStyleOf } from "./figures.js";
import { HEADINGS, unlistedHeadingStyle } from "./headings.js";
import { ENTRY_LIST, writeInlines } from "./inlines.js";
import { lineOf } from "./line-height.js";
import { DEFAULT_TEXT_WIDTH, DocxState, type DocxBlock } from "./state.js";

/** A table of contents, or a list of figures. */
export function writeOutline(state: DocxState, block: Outline): DocxBlock[] {
  const title = block.title
    ? [
        new Paragraph({
          style: unlistedHeadingStyle(1),
          children: writeInlines(state, block.title, {}),
        }),
      ]
    : [];
  if (block.figures) {
    // Word lists the captions of the styles of those kinds
    const kinds =
      block.figures.kind === undefined
        ? state.figureKinds
        : [block.figures.kind];
    return [
      ...title,
      new TableOfContents("Table of Figures", {
        hyperlink: true,
        stylesWithLevels: kinds.map(
          (kind) => new StyleLevel(captionStyleOf(kind).name, 1),
        ),
      }),
    ];
  }
  if (block.list !== undefined)
    return [
      ...title,
      state.contents.table(
        block,
        { hyperlink: true, tcFieldIdentifier: block.list },
        twips(state.pageWidth ?? DEFAULT_TEXT_WIDTH),
        HEADINGS.length,
      ),
    ];
  // Typst lists every level unless the outline sets a depth
  const depth = Math.min(
    Math.max(block.depth ?? HEADINGS.length, 1),
    HEADINGS.length,
  );
  return [
    ...title,
    state.contents.table(
      block,
      {
        hyperlink: true,
        headingStyleRange: `1-${depth}`,
        ...(state.listsEntries ? { tcFieldIdentifier: ENTRY_LIST } : {}),
      },
      twips(state.pageWidth ?? DEFAULT_TEXT_WIDTH),
      depth,
    ),
  ];
}

/** A bibliography, a paragraph for each entry. */
export function writeBibliography(
  state: DocxState,
  block: Bibliography,
): DocxBlock[] {
  const title = block.title
    ? [
        new Paragraph({
          heading: HeadingLevel.HEADING_1,
          children: [
            ...state.contents.markOf(block),
            ...writeInlines(state, block.title, {}),
          ],
        }),
      ]
    : [];
  const entries = block.entries.map((entry) => {
    const line = lineOf(state, entry.content);
    return new Paragraph({
      // Entries are paragraphs of the body where a style sets it apart
      ...(state.style?.body?.lineSpacing !== undefined
        ? { style: BODY_STYLE }
        : {}),
      ...(line ? { spacing: line } : {}),
      children: [
        ...(entry.prefix ? [new TextRun({ text: `${entry.prefix} ` })] : []),
        ...writeInlines(state, entry.content, {}),
      ],
    });
  });
  return [...title, ...entries];
}
