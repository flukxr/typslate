import type { Block } from "@typslate/core";
import { listsByOwnText, type Contents } from "./contents.js";

/**
 * The page numbers of the tables of contents, as Typst laid the document out.
 *
 * `docx` bookmarks each paragraph a table lists as `_Toc1`, `_Toc2`, ... in
 * document order and asks for the page each bookmark is on. Those are the
 * headings the outlines of headings list and the captions the outlines of
 * figures list, in the same order, so the n-th bookmark gets the page of the
 * n-th of them; a bibliography's title is a heading of the first level there.
 * When the counts differ, no page is given: Word fills them in when it
 * updates the tables.
 */
export function tocPages(blocks: readonly Block[], contents: Contents) {
  const pages = listed(blocks);
  return (body: unknown) => {
    const names = bookmarks(body).filter((name) => name.startsWith("_Toc"));
    const found = contents.pages();
    if (names.length === pages.length)
      names.forEach((name, index) => {
        const page = pages[index];
        if (page !== undefined) found.set(name, page);
      });
    return { bookmarks: found };
  };
}

/**
 * Whether Word has to update the tables of contents before they are whole:
 * they list a page Typst did not tell.
 */
export function needsUpdate(
  blocks: readonly Block[],
  contents: Contents,
): boolean {
  return (
    blocks.some((block) => block.type === "outline") &&
    (listed(blocks).includes(undefined) || !contents.isWhole())
  );
}

/**
 * What the outlines `docx` fills in list: headings to a depth, and figures
 * of some kinds.
 */
interface Listing {
  /** The deepest level an outline of headings lists; 0 with none. */
  readonly depth: number;
  /** Kinds of figures an outline lists; `true` when one lists every kind. */
  readonly kinds: ReadonlySet<string> | true;
}

function listingOf(blocks: readonly Block[]): Listing {
  let depth = 0;
  let every = false;
  const kinds = new Set<string>();
  const ownText = listsByOwnText(blocks);
  eachBlock(blocks, (block) => {
    if (block.type !== "outline") return;
    if (block.list !== undefined || (ownText && !block.figures)) return;
    if (!block.figures) depth = Math.max(depth, block.depth ?? 6);
    else if (block.figures.kind === undefined) every = true;
    else kinds.add(block.figures.kind);
  });
  return { depth, kinds: every ? true : kinds };
}

/** The page of each paragraph the tables list, in order; undefined where unknown. */
function listed(blocks: readonly Block[]): (string | undefined)[] {
  const { depth, kinds } = listingOf(blocks);
  const out: (string | undefined)[] = [];
  eachBlock(blocks, (block) => {
    if (block.type === "heading") {
      // `docx` lists headings by their style, which one listed as something
      // else does not have
      if (
        block.outlined !== false &&
        block.listedAs === undefined &&
        block.level <= depth
      )
        out.push(block.page);
    } else if (block.type === "bibliography") {
      if (block.title && depth >= 1) out.push(block.page);
    } else if (block.type === "figure") {
      if (
        block.caption &&
        block.kind !== undefined &&
        (kinds === true || kinds.has(block.kind))
      )
        out.push(block.page);
    }
  });
  return out;
}

/**
 * Calls `visit` for each block in the order it is written, those inside
 * figures, lists and tables too. A figure comes where its caption is: before
 * its body when the caption is on top.
 */
export function eachBlock(
  blocks: readonly Block[],
  visit: (block: Block) => void,
): void {
  const walk = (block: Block) => {
    if (block.type === "figure") {
      if (block.captionPosition === "top") visit(block);
      block.body.forEach(walk);
      if (block.captionPosition !== "top") visit(block);
      return;
    }
    visit(block);
    if (block.type === "list")
      block.items.forEach((item) => item.forEach(walk));
    else if (block.type === "table")
      block.rows.forEach((row) =>
        row.forEach((cell) => cell.content.forEach(walk)),
      );
  };
  blocks.forEach(walk);
}

/** Names of the bookmarks in the body `docx` is writing, in order. */
function bookmarks(node: unknown, out: string[] = []): string[] {
  if (Array.isArray(node)) {
    for (const item of node) bookmarks(item, out);
  } else if (typeof node === "object" && node !== null) {
    for (const [key, value] of Object.entries(node)) {
      if (key === "w:bookmarkStart") {
        const name = (value as { _attr?: Record<string, unknown> })?._attr?.[
          "w:name"
        ];
        if (typeof name === "string") out.push(name);
      } else {
        bookmarks(value, out);
      }
    }
  }
  return out;
}
