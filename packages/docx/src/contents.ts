import {
  Bookmark,
  InternalHyperlink,
  LeaderType,
  PageReference,
  Paragraph,
  Tab,
  TableOfContents,
  TabStopType,
  TextRun,
  type ITableOfContentsOptions,
} from "docx";
import type { Block, Outline } from "@typslate/core";
import { eachBlock } from "./pages.js";

/** A line of a table of contents. */
interface Entry {
  readonly level: number;
  readonly text: string;
  /** Bookmark at the heading it lists. */
  readonly anchor: string;
  /** Page number as Typst shows it, where known. */
  readonly page?: string;
}

/**
 * The tables of contents `docx` cannot fill in, as it goes by the style of
 * headings: those that list a heading by a text of its own, or only some of
 * the headings. Word would fill them in, but asks the reader first, each
 * time the file is opened.
 */
export class Contents {
  /** The bookmark at each heading they list. */
  readonly #anchors = new Map<Block, string>();
  /** The lines of the tables, by `Outline.list`; the main one has no name. */
  readonly #entries = new Map<string | undefined, Entry[]>();

  /** `textOf` gives the text of a heading without its number. */
  constructor(blocks: readonly Block[], textOf: (block: Block) => string) {
    const main = listsByOwnText(blocks);
    eachBlock(blocks, (block) => {
      if (block.type === "bibliography") {
        if (main && block.title)
          this.#add(undefined, block, 1, textOf(block), block.page);
        return;
      }
      if (block.type !== "heading") return;
      const { level, number, page } = block;
      if (main && block.outlined !== false)
        this.#add(
          undefined,
          block,
          level,
          block.listedAs ?? `${number ? `${number} ` : ""}${textOf(block)}`,
          page,
        );
      for (const { list, text, level } of block.listedIn ?? [])
        this.#add(list, block, level, text, page);
    });
  }

  #add(
    list: string | undefined,
    block: Block,
    level: number,
    text: string,
    page: string | undefined,
  ) {
    const anchor =
      this.#anchors.get(block) ?? `_Contents${this.#anchors.size + 1}`;
    this.#anchors.set(block, anchor);
    const entries = this.#entries.get(list) ?? [];
    this.#entries.set(list, entries);
    entries.push({
      level,
      text: text.replace(/\s+/g, " ").trim(),
      anchor,
      ...(page !== undefined ? { page } : {}),
    });
  }

  /** The bookmark at `block`, for the start of its paragraph. */
  markOf(block: Block): Bookmark[] {
    const id = this.#anchors.get(block);
    return id === undefined ? [] : [new Bookmark({ id, children: [] })];
  }

  /** The page of each bookmark, where known. */
  pages(): Map<string, string> {
    const out = new Map<string, string>();
    for (const { anchor, page } of [...this.#entries.values()].flat())
      if (page !== undefined) out.set(anchor, page);
    return out;
  }

  /** Whether the page of every heading listed is known. */
  isWhole(): boolean {
    return this.pages().size === this.#anchors.size;
  }

  /**
   * The field of `outline`, with its lines where `docx` cannot tell them.
   * `width` is that of the text, in twips, `depth` the deepest level listed.
   */
  table(
    outline: Outline,
    options: ITableOfContentsOptions,
    width: number,
    depth: number,
  ): TableOfContents {
    const entries = (this.#entries.get(outline.list) ?? []).filter(
      ({ level }) => outline.list !== undefined || level <= depth,
    );
    if (entries.length === 0) return new TableOfContents(ALIAS, options);
    const table = new TableOfContents(ALIAS, {
      ...options,
      contentChildren: entries.map(
        ({ level, text, anchor }) =>
          new Paragraph({
            style: `TOC${level}`,
            tabStops: [
              {
                type: TabStopType.RIGHT,
                position: width,
                leader: LeaderType.DOT,
              },
            ],
            children: [
              new InternalHyperlink({
                anchor,
                children: [
                  new TextRun(text),
                  new TextRun({ children: [new Tab()] }),
                  new PageReference(anchor, { hyperlink: true }),
                ],
              }),
            ],
          }),
      ),
    });
    // `docx` starts the field in a paragraph of its own, an empty line above
    // the first entry: Word starts it in that entry
    const content = (table as unknown as Rooted<Rooted>).root.at(-1)!;
    const [start, first] = content.root as unknown as Rooted[];
    first!.root.splice(1, 0, ...start!.root.slice(1));
    content.root.shift();
    return table;
  }
}

const ALIAS = "Table of Contents";

/** The parts of an element the docx library keeps to itself. */
interface Rooted<T = unknown> {
  readonly root: T[];
}

/** Whether a heading is listed under a text of its own. */
export function listsByOwnText(blocks: readonly Block[]): boolean {
  return blocks.some(
    (block) => block.type === "heading" && block.listedAs !== undefined,
  );
}

/** The document's own table of contents, not one of figures or an appendix. */
export function mainContentsOf(blocks: readonly Block[]): Outline | undefined {
  let main: Outline | undefined;
  eachBlock(blocks, (block) => {
    if (block.type === "outline" && !block.figures && block.list === undefined)
      main ??= block;
  });
  return main;
}
