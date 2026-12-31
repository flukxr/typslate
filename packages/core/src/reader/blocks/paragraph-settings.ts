/** Settings a paragraph was printed with, where they are not those of most. */
import type { Alignment, Block } from "../../ir/types.js";
import type { RawNode } from "../raw.js";
import type { ReadState, Extent, ParagraphAt, PrintedLine } from "../state.js";
import { followsRule } from "../nodes.js";
import { extentOf, piecesOf, sideOf } from "./lines.js";
import { pageAt } from "./pages.js";
import { sameColumn, sameEdge } from "./placing.js";
import { ALIGNMENTS } from "../style.js";

/**
 * The settings a paragraph was laid out with where they differ from the
 * body's and the paragraph does not give them itself: a set rule inside a
 * page or block, which the content tree does not show, changes them.
 * Its `par-style` probe is the one placed at its first line.
 */
export function ownSettingsOf(
  state: ReadState,
  block: Extract<Block, { type: "paragraph" }>,
  extent: Extent | undefined,
): Partial<
  Record<
    | "firstLineIndent"
    | "indentAll"
    | "justify"
    | "leading"
    | "align"
    | "hyphenate"
    | "tracking",
    unknown
  >
> {
  const first = extent?.first;
  const body = state.body;
  const sided = (align: Alignment | undefined) =>
    block.align === undefined && sideOf(align) !== sideOf(body?.align)
      ? { align: sideOf(align) }
      : {};
  // A line filled to the margin is not set there
  const told =
    extent && !block.content.some(({ type }) => type === "fill")
      ? alignOf(state, extent)
      : undefined;
  if (!first || !body || state.paragraphs.length === 0)
    return told ? sided(told) : {};
  const found = startingAt(state, first);
  const differs = (own: number | undefined, base: number | undefined) =>
    own !== undefined && Math.abs(own - (base ?? 0)) > 0.5;
  // Text alone in a block is not a paragraph in Typst, and its first line
  // is not indented; its lines are set as a paragraph's otherwise, with
  // the leading of the cell it is in
  if (!found)
    return {
      ...(told ? sided(told) : {}),
      ...(block.firstLineIndent === undefined &&
      (body.firstLineIndent ?? 0) > 0.5
        ? { firstLineIndent: 0 }
        : {}),
      ...(block.leading === undefined &&
      differs(state.cellLeading, body.leading)
        ? { leading: state.cellLeading }
        : {}),
      // No settings to tell, but the lines show whether words are broken
      ...(body.hyphenate && keepsWords(state, extent)
        ? { hyphenate: false }
        : {}),
    };
  return {
    ...sided(found.align),
    ...(block.firstLineIndent === undefined &&
    differs(found.firstLineIndent, body.firstLineIndent)
      ? { firstLineIndent: found.firstLineIndent }
      : {}),
    ...(block.indentAll === undefined &&
    found.indentAll !== undefined &&
    found.indentAll !== (body.indentAll ?? false)
      ? { indentAll: found.indentAll }
      : {}),
    ...(block.justify === undefined &&
    found.justify !== undefined &&
    found.justify !== (body.justify ?? false)
      ? { justify: found.justify }
      : {}),
    ...(block.leading === undefined && differs(found.leading, body.leading)
      ? { leading: found.leading }
      : {}),
    ...(body.hyphenate && found.hyphenate === false
      ? { hyphenate: false }
      : {}),
    ...(found.tracking !== undefined &&
    Math.abs(found.tracking - (body.tracking ?? 0)) > 0.01
      ? { tracking: found.tracking }
      : {}),
  };
}

/** The paragraph that starts on the line `first`, if one does. */
function startingAt(
  state: ReadState,
  first: PrintedLine,
): ParagraphAt | undefined {
  // The probe sits at the top left of the first line: below the line before
  // it in its column, above its baseline. A line is known by the place of
  // its number, left of its column. Text set to the middle or the right may
  // run past none of the text below it, so only in a cell, which has others
  // beside it, does a line count by where its text runs; there the cell's
  // top keeps out what is above the table
  let above = state.cellTop ?? -Infinity;
  const before = state.inCell ? sameColumn : sameEdge;
  for (const line of state.lines.get(first.page) ?? [])
    if (before(line, first) && line.baseline < first.baseline - 0.5)
      above = Math.max(above, line.baseline);
  let found: ParagraphAt | undefined;
  for (const at of state.paragraphs)
    if (
      at.page === first.page &&
      at.y > above &&
      at.y <= first.baseline + 0.5 &&
      at.x >= first.x - 1 &&
      (!found || at.x < found.x || (at.x === found.x && at.y > found.y))
    )
      found = at;
  return found;
}

/** Elements inside a line, whatever the alignment of what they hold. */
const WITHIN_A_LINE = new Set(["box", "equation", "image"]);

/**
 * The text of `nodes` by the paragraphs it is printed in where these are
 * aligned differently: Typst ends a paragraph where a set rule changes the
 * alignment, and the content tree does not show the rule. Nothing where the
 * text is aligned in one way.
 */
export function alignedApart(
  state: ReadState,
  nodes: readonly RawNode[],
): { nodes: RawNode[]; align: Alignment }[] {
  // The items of a list, and the cells of a table in a figure, are not told
  // their alignment (`printedAlign`)
  if (state.inItem || (state.inCell && state.inFigure)) return [];
  const runs: { nodes: RawNode[]; align?: Alignment; told?: number }[] = [
    { nodes: [] },
  ];
  for (const node of nodes) {
    const align = WITHIN_A_LINE.has(node.kind)
      ? undefined
      : startAlign(state, node);
    const run = runs.at(-1)!;
    if (align && run.align && align !== run.align) {
      // What tells no alignment, such as a formula, goes with the text after
      // it where the rule stands before it
      const from = run.nodes.map(followsRule).lastIndexOf(true);
      const moved = from > run.told! ? run.nodes.splice(from) : [];
      runs.push({ nodes: [...moved, node], align, told: moved.length });
    } else {
      run.nodes.push(node);
      if (align) {
        run.align = align;
        run.told = run.nodes.length - 1;
      }
    }
  }
  return runs.length > 1
    ? runs.map((run) => ({ nodes: run.nodes, align: run.align ?? "start" }))
    : [];
}

/**
 * How a paragraph inside an `align` is aligned where a set rule in it has
 * changed that, as for who wrote a thesis on a title page set to the middle.
 * A block narrower than the page is not kept, so a line of text in it keeps
 * to the side the block is on: text to the left has to start at the edge or,
 * as more than a line reads badly in the middle, below or in such a
 * paragraph.
 */
export function alignedWithin(
  state: ReadState,
  nodes: readonly RawNode[],
): Alignment | undefined {
  if (state.inItem || (state.inCell && state.inFigure)) return undefined;
  const first = nodes.find((node) => piecesOf(state, [node]).length > 0);
  if (!first || WITHIN_A_LINE.has(first.kind)) return undefined;
  const align = startAlign(state, first);
  if (align === sideOf(state.align)) return undefined;
  if (align !== "start") return state.align === "center" ? align : undefined;
  const pieces = piecesOf(state, nodes);
  const { x, page: number } = pieces[0]!;
  const indent = (state.body?.firstLineIndent ?? 0) + NEAR;
  if (state.inCell)
    return state.cellLeft !== undefined && x < state.cellLeft + indent
      ? align
      : undefined;
  const page = pageAt(state, number);
  const line = extentOf(state, [first])?.first;
  if (!page) return undefined;
  const { left, right } = page.margin;
  // Where the layout does not tell the line, its `x` is that of its number,
  // which stands right of the text in the last column; what floats has none
  const edge =
    line?.left !== undefined ? line.x : line && line.x > x ? x : left;
  if (x < edge + (state.inset ?? 0) + indent) return align;
  if (state.align !== "center") return undefined;
  const width = pieces.reduce((sum, { w }) => sum + (w ?? 0), 0);
  const long =
    width > page.width - left - right ||
    pieces.some(({ y, end }) => end !== undefined && end.y > y + 1);
  // What starts where a long paragraph did is in the same block
  if (long) state.longAt = { page: number, x };
  const { longAt } = state;
  return longAt?.page === number && Math.abs(longAt.x - x) < 1
    ? align
    : undefined;
}

/** Points from the edge at which text still starts there, as after a mark. */
const NEAR = 20;

/**
 * How the text of a node is aligned: as the probe of its first piece tells,
 * or, with the layout adapter, the paragraph that starts with it.
 */
function startAlign(state: ReadState, node: RawNode): Alignment | undefined {
  const piece = piecesOf(state, [node])[0];
  if (piece?.al !== undefined)
    return sideOf(ALIGNMENTS.find((item) => item === piece.al));
  const first = piece && extentOf(state, [node])?.first;
  if (first?.left === undefined || piece!.x > first.left + 1) return undefined;
  const at = startingAt(state, first);
  // One that starts right of this text is beside it, in the next column
  return at && at.x <= piece!.x + 1 ? sideOf(at.align) : undefined;
}

/**
 * How text alone in a block is aligned, where the layout adapter takes the
 * place of the probe that tells it (`printedAlign`): as its lines stand to
 * each other, or a single line between the margins. Where a line stands in
 * a cell or in an item of a list tells nothing.
 */
function alignOf(state: ReadState, extent: Extent): Alignment | undefined {
  const { first, last, size = 0 } = extent;
  if (state.inItem || state.inCell || first?.page !== last.page)
    return undefined;
  const lines = ownLines(state, first, last);
  const end = lines.at(-1);
  if (!end) return undefined;
  const middle = (line: Span) => (line.left + line.right) / 2;
  if (lines.length > 1) {
    const least = Math.min(...lines.map((line) => line.left));
    if (lines.every((line) => line.left < least + 1)) return undefined;
    // The space a line ends in may count in its width
    const near = (one: number, other: number) =>
      Math.abs(one - other) < Math.max(size * 0.3, 0.5);
    if (lines.every((line) => near(middle(line), middle(end)))) return "center";
    return lines.every((line) => near(line.right, end.right))
      ? "right"
      : undefined;
  }
  const page = pageAt(state, first.page);
  const margins = page && {
    left: page.margin.left,
    right: page.width - page.margin.right,
  };
  if (!margins || end.left < margins.left + 1) return undefined;
  if (Math.abs(middle(end) - middle(margins)) < 0.5) return "center";
  // In a column on the right a full line ends at the margin too
  return Math.abs(first.x - margins.left) < 1 &&
    Math.abs(end.right - margins.right) < 0.5
    ? "right"
    : undefined;
}

interface Span {
  readonly left: number;
  readonly right: number;
}

/**
 * The lines from `first` to `last` in their column, from the top, where the
 * layout tells where their text runs.
 */
const ownLines = (state: ReadState, first: PrintedLine, last: PrintedLine) =>
  (state.lines.get(first.page) ?? [])
    .flatMap((line) =>
      sameEdge(line, first) &&
      line.left !== undefined &&
      line.right !== undefined &&
      line.baseline >= first.baseline - 0.5 &&
      line.baseline <= last.baseline + 0.5
        ? [{ ...line, left: line.left, right: line.right }]
        : [],
    )
    .sort((a, b) => a.baseline - b.baseline);

/** Whether text on more lines than one, on one page, has no word broken. */
function keepsWords(state: ReadState, extent: Extent): boolean {
  const { first, last } = extent;
  if (!first || first.page !== last.page) return false;
  const lines = ownLines(state, first, last);
  return (
    last.baseline - first.baseline > 0.5 && !lines.some((line) => line.broken)
  );
}

/**
 * Distance between the baselines of a paragraph's lines, when it has more
 * than one on a page. Its lines are those of its column from its first to
 * the line its last piece of text starts on, and at least one past each of
 * its line breaks: a piece that follows a line break records where the line
 * before ends. None reach `next`, the first line of the block after it,
 * though lines a template adds above that block, such as a chapter label
 * above a heading, are not known to be outside: the most common distance is
 * taken rather than the mean.
 */
export function pitchOf(
  state: ReadState,
  extent: Extent | undefined,
  next: PrintedLine | undefined,
): number | undefined {
  const first = extent?.first;
  const last = extent?.last;
  if (!first || !last || first.page !== last.page) return undefined;
  const bounded =
    next !== undefined &&
    next.page === first.page &&
    sameEdge(next, first) &&
    next.baseline > first.baseline;
  const together = state.inCell ? sameColumn : sameEdge;
  const found = (state.lines.get(first.page) ?? [])
    .filter(
      (line) =>
        together(line, first) &&
        line.baseline >= first.baseline - 0.01 &&
        (!bounded || line.baseline < next.baseline - 0.01),
    )
    .map((line) => line.baseline)
    .sort((a, b) => a - b);
  // Lines side by side, as in the cells of a grid, share a baseline
  const column = found.filter(
    (baseline, index) => index === 0 || baseline - found[index - 1]! > 0.5,
  );
  const baselines = column.slice(
    0,
    Math.max(
      column.filter((baseline) => baseline <= last.baseline + 0.01).length,
      (extent.breaks ?? 0) + 1,
    ),
  );
  if (baselines.length < 2) return undefined;
  const distances = baselines
    .slice(1)
    .map((baseline, index) => baseline - baselines[index]!)
    .sort((a, b) => a - b);
  const pitch = distances[distances.length >> 1]!;
  // Lines closer than a capital is tall are another column's or region's,
  // interleaved with the paragraph's
  if (
    extent.size !== undefined &&
    pitch < (state.capHeight ?? 0.75) * extent.size
  )
    return undefined;
  return Math.round(pitch * 100) / 100;
}
