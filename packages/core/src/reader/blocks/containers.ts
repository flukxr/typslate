/** Blocks around other blocks, whose layout moves what is in them. */
import type { Alignment, Block } from "../../ir/types.js";
import type { RawNode } from "../raw.js";
import { alignOf, lengthOf, sidesOf } from "../layout.js";
import { field } from "../nodes.js";
import type { ReadState } from "../state.js";
import { noteColumns, noteFrame, notePosition } from "../unsupported.js";
import { blocksOf } from "./blocks.js";
import { pageAt } from "./pages.js";
import { withExtent } from "./placing.js";
import { BlockStream } from "./stream.js";

/** The settings a `par(..)` call gives its paragraph. */
function parSettingsOf(node: RawNode) {
  const indent = node.fields["first-line-indent"];
  const amount = lengthOf(
    typeof indent === "object" && indent !== null
      ? (indent as { amount?: unknown }).amount
      : indent,
  );
  const all =
    typeof indent === "object" && indent !== null
      ? (indent as { all?: unknown }).all
      : undefined;
  const justify = node.fields.justify;
  return {
    // A share of the page width has no length here; leave the body's
    ...(amount && amount.ratio === 0 ? { firstLineIndent: amount.pt } : {}),
    ...(typeof all === "boolean" ? { indentAll: all } : {}),
    ...(typeof justify === "boolean" ? { justify } : {}),
  };
}

/** A block container: its content is kept, and of its layout what moves text. */
export function readContainer(out: BlockStream, node: RawNode): void {
  const { state, blocks } = out;
  if (node.kind === "block") noteFrame(state, node);
  const align =
    node.kind === "align" ? alignOf(node.fields.alignment).x : undefined;
  // Padding on the left moves the text in, or out where negative, as
  // into the margin; a share of the page has no length here. Padding
  // in a cell is left out: the paddings around the table, which Word
  // does not move it by, often take it back
  const left = node.kind === "pad" ? lengthOf(node.fields.left) : undefined;
  const right = node.kind === "pad" ? lengthOf(node.fields.right) : undefined;
  const outer = {
    left: state.inset,
    right: state.insetRight,
    within: state.within,
    inQuote: state.inQuote,
  };
  if (node.kind === "pad" && node.fields.quote === true) state.inQuote = true;
  if (left && left.ratio === 0 && left.pt !== 0 && !state.inCell)
    state.inset = (outer.left ?? 0) + left.pt;
  if (right && right.ratio === 0 && right.pt !== 0 && !state.inCell)
    state.insetRight = (outer.right ?? 0) + right.pt;
  state.within = widthIn(state, node, (left?.pt ?? 0) + (right?.pt ?? 0));
  const body = aligned(state, align, () => {
    try {
      return blocksOf(state, field(node, "body"));
    } finally {
      state.inset = outer.left;
      state.insetRight = outer.right;
      state.within = outer.within;
      state.inQuote = outer.inQuote;
    }
  });
  const inner =
    node.kind === "block" && node.fields.breakable === false && !state.inCell
      ? body.map((block, i) => onOnePage(state, block, i < body.length - 1))
      : body;
  // Text set to the left in a block that is itself set to the right
  const shifted =
    !state.inCell &&
    (align === "left" || align === "start") &&
    (state.align === "right" ||
      state.align === "end" ||
      state.align === "center");
  blocks.push(
    ...(shifted ? inner.map((block) => shiftedIn(state, block)) : inner),
  );
}

/** The width a container gives what it holds, where it or one around it is set. */
function widthIn(
  state: ReadState,
  node: RawNode,
  padding: number,
): number | undefined {
  if (node.kind === "pad" && state.within !== undefined)
    return state.within - padding;
  const width = node.kind === "block" ? lengthOf(node.fields.width) : undefined;
  if (!width) return state.within;
  const around = width.ratio === 0 ? 0 : textWidthOf(state);
  const sides = sidesOf(node.fields.inset, 0);
  return around === undefined
    ? undefined
    : width.pt +
        width.ratio * around -
        (sides?.left ?? 0) -
        (sides?.right ?? 0);
}

/** The width of the text around what is read, which in a cell is not known. */
export function textWidthOf({
  page,
  inCell,
  within,
  inset = 0,
  insetRight = 0,
}: ReadState): number | undefined {
  if (within !== undefined) return within;
  return page && !inCell
    ? page.width - page.margin.left - page.margin.right - inset - insetRight
    : undefined;
}

/** Content in columns: its blocks are kept, one after another. */
export function readColumns(out: BlockStream, node: RawNode): void {
  const { state, blocks } = out;
  noteColumns(state, node);
  blocks.push(...blocksOf(state, field(node, "body")));
}

/**
 * Content placed apart from the text around it. It ends the paragraph it is
 * called in, as in Typst, and its blocks are kept in the flow of the text.
 */
export function readPlace(out: BlockStream, node: RawNode): void {
  const { state, blocks } = out;
  const align = alignOf(node.fields.alignment).x;
  const body = aligned(state, align, () =>
    blocksOf(state, field(node, "body")),
  );
  // What left no block prints nothing, or was noted as lost where it was read
  if (body.some((block) => block.type !== "spacing")) notePosition(state, node);
  blocks.push(...body);
}

/** `par(..)[..]` called with settings of its own. */
export function readParagraph(out: BlockStream, node: RawNode): void {
  const { state, blocks } = out;
  const own = parSettingsOf(node);
  for (const block of blocksOf(state, field(node, "body"))) {
    if (block.type !== "paragraph") {
      blocks.push(block);
      continue;
    }
    const out = { ...block, ...own };
    const extent = state.extents.get(block);
    if (extent) state.extents.set(out, extent);
    blocks.push(out);
  }
}

/**
 * A paragraph set in from the left margin by as much as its lines are: the
 * block it is in is as wide as they are, and aligned to the right or centred.
 */
function shiftedIn(state: ReadState, block: Block): Block {
  const extent = state.extents.get(block);
  const { first, last } = extent ?? {};
  const page = first && pageAt(state, first.page);
  if (block.type !== "paragraph" || !page || last?.page !== first.page)
    return block;
  const lefts = (state.lines.get(first.page) ?? []).flatMap((line) =>
    line.left !== undefined &&
    line.baseline >= first.baseline - 0.5 &&
    line.baseline <= last.baseline + 0.5
      ? [line.left]
      : [],
  );
  const indent = Math.min(...lefts) - page.margin.left;
  return Number.isFinite(indent) && indent > 1
    ? withExtent(state, block, { indentLeft: Math.round(indent * 100) / 100 })
    : block;
}

/** A block of an unbreakable `block`; only paragraphs say so in Word. */
function onOnePage(state: ReadState, block: Block, followed: boolean): Block {
  if (block.type !== "paragraph") return block;
  const out: Block = {
    ...block,
    keepLines: true,
    ...(followed ? { keepWithNext: true } : {}),
  };
  const extent = state.extents.get(block);
  if (extent) state.extents.set(out, extent);
  return out;
}

/** Reads blocks with `align` as the alignment around them, when it is set. */
export function aligned<T>(
  state: ReadState,
  align: Alignment | undefined,
  read: () => T,
): T {
  if (align === undefined) return read();
  const { align: outer, longAt } = state;
  state.align = align;
  state.longAt = undefined;
  try {
    return read();
  } finally {
    state.align = outer;
    state.longAt = longAt;
  }
}
