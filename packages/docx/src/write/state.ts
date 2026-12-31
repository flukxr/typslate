/** What is kept while a document is written. */
import {
  Bookmark,
  Table as DocxTable,
  Paragraph,
  TableOfContents,
  type ParagraphChild,
} from "docx";
import type { DocumentStyle, WriteContext } from "@typslate/core";
import { Contents } from "../contents.js";
import { Numberings } from "../numbering.js";
import { codeRunOf, textHeight, textWidth } from "../style.js";
import { figureGapsOf } from "../measured.js";
import type { RunningHeadings } from "./running-headings.js";

/** Width of the text, in points, when the page size is not known: A4 with 2 cm margins. */
export const DEFAULT_TEXT_WIDTH = 481.9;

export interface RunStyle {
  readonly bold?: boolean;
  readonly italics?: boolean;
  readonly font?: string;
  /** Half-points. */
  readonly size?: number;
  /** Six hex digits. */
  readonly color?: string;
  readonly subScript?: boolean;
  readonly superScript?: boolean;
  /** Raised above the baseline, or lowered below it. */
  readonly position?: `${number}pt`;
  /** Space added between letters, in twips. */
  readonly characterSpacing?: number;
  /** Id of a character style. */
  readonly style?: string;
}

export type DocxBlock = Paragraph | DocxTable | TableOfContents;

export class DocxState {
  readonly footnotes: Record<number, { children: Paragraph[] }> = {};
  nextFootnote = 1;
  /** Whether what is written is in a footnote. */
  inFootnote = false;
  orderedInstance = 0;
  /** Width the blocks are laid out in, in points, when it is known. */
  width: number | undefined;
  /** Width between the margins of the pages being written, when known. */
  pageWidth: number | undefined;
  /** Height between them. */
  pageHeight: number | undefined;
  inCell = false;
  /** Whether the cell being written has a colour behind it. */
  onFill = false;
  /** Set while writing a list, whose paragraphs have no space of their own. */
  inList = false;
  /** Typst centres the body of a figure. */
  inFigure = false;
  /** The label of a figure without a caption, for its first paragraph. */
  figureLabel: string | undefined;
  /** Whether the caption below what is being written stays on its page. */
  keptWithCaption = false;
  /** Whether the figure around stays on one page, so its rows do too. */
  whole = false;
  /** The paragraphs in the rows of each table, from the top. */
  readonly rowLines = new WeakMap<DocxTable, Paragraph[][]>();
  /** The style of text in the cell being written, where tables have one. */
  cellStyle: string | undefined;
  /** Font and size of code. */
  readonly code: { font: string; size?: number };
  /** Numbering formats of the ordered lists, by the markers Typst printed. */
  readonly numberings: Numberings;

  constructor(
    readonly context: WriteContext,
    readonly style: DocumentStyle | undefined,
    /** Bookmark names of the labelled blocks, by label. */
    readonly anchors: ReadonlyMap<string, string>,
    /** The kinds of figures in the document, which a list of every figure lists. */
    readonly figureKinds: readonly string[],
    /** Whether a heading is listed under a text of its own. */
    readonly listsEntries: boolean,
    /** The tables of contents the docx library cannot fill in. */
    readonly contents: Contents,
    /** Distance of a figure from the block next to it, by the others'. */
    readonly figureGap: ReturnType<typeof figureGapsOf>,
    /** What headers and footers print of the headings. */
    readonly running: RunningHeadings,
  ) {
    this.pageWidth = this.width = textWidth(style?.page);
    this.pageHeight = textHeight(style?.page);
    this.code = codeRunOf(style);
    this.numberings = new Numberings(style?.lists);
  }

  /** The children inside a bookmark that references to `label` link to. */
  marked(
    label: string | undefined,
    children: ParagraphChild[],
  ): ParagraphChild[] {
    const id = label === undefined ? undefined : this.anchors.get(label);
    return id === undefined ? children : [new Bookmark({ id, children })];
  }
}
