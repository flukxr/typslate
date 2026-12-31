/** Blocks from the content tree. */
import type { Block } from "../../ir/types.js";
import type { RawNode } from "../raw.js";
import { flatten, IGNORED } from "../nodes.js";
import type { ReadState } from "../state.js";
import {
  readColumns,
  readContainer,
  readParagraph,
  readPlace,
} from "./containers.js";
import { isStructured, readDrawn, readLayout } from "./drawn.js";
import { readFigure, readImage } from "./figures.js";
import { readHeading } from "./headings.js";
import { passLists, readList, readListItems, readTerm } from "./lists.js";
import { readBibliography, readOutline, readOwnContents } from "./outlines.js";
import { placed } from "./placing.js";
import { readSpace, readCode, readEquation, readPageBreak } from "./simple.js";
import { BlockStream } from "./stream.js";
import { readTable } from "./tables.js";

const LIST_ITEMS = new Set(["list-item", "enum-item"]);

/** Block-level spacing and breaks end the current paragraph, like in Typst. */
const PARAGRAPH_BREAKS = new Set(["parbreak", "colbreak"]);

export function blocksOf(state: ReadState, node: RawNode | undefined): Block[] {
  return blocksFromStream(state, flatten(node));
}

type BlockReader = (out: BlockStream, node: RawNode) => void;

/** What reads a node as a block of its own; undefined for text. */
function readerOf(state: ReadState, node: RawNode): BlockReader | undefined {
  switch (node.kind) {
    case "v":
      return readSpace;
    case "heading":
      return readHeading;
    case "bibliography":
      return readBibliography;
    case "outline":
      return readOutline;
    case "context":
      if (state.contents.own.has(node)) return readOwnContents;
      return isStructured(state, node) ? readDrawn : undefined;
    case "layout":
      return state.drawn.has(node) ? readDrawn : readLayout;
    case "raw":
      return node.fields.block === true ? readCode : undefined;
    case "equation":
      return node.fields.block === true ? readEquation : undefined;
    case "table":
    case "grid":
      return readTable;
    case "figure":
      return readFigure;
    case "image":
      return readImage;
    case "pagebreak":
      return readPageBreak;
    case "align":
    case "block":
    case "pad":
      return readContainer;
    case "columns":
      return readColumns;
    case "place":
      return readPlace;
    case "par":
      return readParagraph;
    case "list":
    case "enum":
    case "terms":
      return readList;
    case "terms-item":
      return readTerm;
    default:
      return undefined;
  }
}

export function blocksFromStream(
  state: ReadState,
  stream: readonly RawNode[],
): Block[] {
  const out = new BlockStream(state);
  for (let index = 0; index < stream.length; index++) {
    const node = stream[index]!;
    const read = readerOf(state, node);
    if (read) {
      out.flush();
      read(out, node);
    } else if (PARAGRAPH_BREAKS.has(node.kind)) {
      out.flush();
    } else if (LIST_ITEMS.has(node.kind)) {
      out.flush();
      index = readListItems(out, stream, index);
    } else if (!IGNORED.has(node.kind)) {
      passLists(state, node);
      out.append(node);
    }
  }
  out.flush();
  return placed(state, out.blocks);
}
