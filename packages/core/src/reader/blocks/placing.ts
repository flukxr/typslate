/** How far apart blocks were printed. */
import type { Block } from "../../ir/types.js";
import type { RawNode } from "../raw.js";
import { FILL_SHARE } from "../printed/spacings.js";
import type { ReadState, Extent, PlacedAt, PrintedLine } from "../state.js";
import { extentOf } from "./lines.js";
import { pageAt } from "./pages.js";
import { ownSettingsOf, pitchOf } from "./paragraph-settings.js";

/**
 * Gives each block its distance from the block before it, where both were
 * printed with text on one page. `spacing` blocks between the two count as
 * part of that distance; any other block without text breaks the chain.
 */
export function placed(state: ReadState, blocks: readonly Block[]): Block[] {
  let before: Extent | undefined;
  // Space taken from `v(1fr)` between the two, which Word may not fill
  let kept = 0;
  const out = blocks.map((block) => {
    if (block.type === "spacing") {
      if (block.fill) kept += block.size * (1 / FILL_SHARE - 1);
      return block;
    }
    // A table's text spans from its first row to its last. One in a cell
    // is left unmeasured: Word sets the space around a table nested in
    // another apart from the lines it holds
    const extent =
      block.type !== "table"
        ? state.extents.get(block)
        : state.inCell
          ? undefined
          : (tableExtentOf(state, block) ?? state.extents.get(block));
    const gap = gapBetween(state, before, extent);
    before = extent;
    // Only the block that ends its page may run past it: Word keeps the
    // part of a line below its baseline inside the page, about a fifth of
    // the line, where Typst lets it hang; half a line also leaves room for
    // lines above set a little lower than Typst sets them
    const body = state.body;
    const half =
      body?.lineHeight !== undefined && body.leading !== undefined
        ? (body.lineHeight + body.leading) / 2
        : 0;
    const short = kept > 0 && endsPage(state, extent) ? kept + half : 0;
    kept = 0;
    return gap === undefined
      ? block
      : placedAt(state, block, Math.round((gap - short) * 100) / 100);
  });
  // A paragraph's lines end before the block after it starts
  return out.map((block, index) => {
    if (block.type !== "paragraph") return block;
    const extent = state.extents.get(block);
    const next = out.slice(index + 1).find((other) => other.type !== "spacing");
    const own = ownSettingsOf(state, block, extent);
    // A single line in a cell has no distance to measure; its settings
    // give it. Lines elsewhere may be another column's
    const leading = typeof own.leading === "number" ? own.leading : undefined;
    const single =
      state.inCell === true &&
      !extent?.breaks &&
      extent?.first !== undefined &&
      extent.first.page === extent.last.page &&
      Math.abs(extent.first.baseline - extent.last.baseline) < 0.5;
    const pitch =
      block.pitch ??
      pitchOf(state, extent, next && state.extents.get(next)?.first) ??
      ((single || state.inCell === true) &&
      leading !== undefined &&
      extent?.size !== undefined &&
      state.capHeight !== undefined
        ? Math.round((state.capHeight * extent.size + leading) * 100) / 100
        : undefined);
    const fields = {
      ...own,
      ...(pitch !== undefined && block.pitch === undefined ? { pitch } : {}),
    };
    return Object.keys(fields).length > 0
      ? withExtent(state, block, fields)
      : block;
  });
}

/**
 * Whether text of the page is set above `node`'s first line, below the top
 * of the text area: it does not start its page. False where unknown.
 */
export function runsOn(state: ReadState, node: RawNode): boolean {
  const first = extentOf(state, [node])?.first;
  return first !== undefined && isBelowText(state, first);
}

/** Whether text of the page is set above the line `first`. */
export function isBelowText(state: ReadState, first: PlacedAt): boolean {
  const top = pageAt(state, first.page)?.margin.top;
  if (top === undefined) return false;
  return (state.lines.get(first.page) ?? []).some(
    (line) => line.baseline > top && line.baseline < first.baseline - 1,
  );
}

/**
 * Whether two lines are in one column: by the edge of their column, and,
 * where the layout tells where their text runs, by text that overlaps, so
 * that cells side by side in a narrow grid are told apart.
 */
export function sameColumn(a: PrintedLine, b: PrintedLine): boolean {
  if (!sameEdge(a, b)) return false;
  if (
    a.left === undefined ||
    a.right === undefined ||
    b.left === undefined ||
    b.right === undefined
  )
    return true;
  return a.left <= b.right + 0.5 && b.left <= a.right + 0.5;
}

/**
 * Whether two lines start at one column edge. Lines of one paragraph may
 * set their text far apart, as a line pushed right does, so the lines of a
 * paragraph already found are told by this alone.
 */
export function sameEdge(a: PrintedLine, b: PrintedLine): boolean {
  return Math.abs(a.x - b.x) <= 1;
}

/** Whether no line of the page is set below the last line of `extent`. */
function endsPage(state: ReadState, extent: Extent | undefined): boolean {
  const last = extent?.last;
  if (!last) return false;
  return !(state.lines.get(last.page) ?? []).some(
    (line) => line.baseline > last.baseline + 0.5,
  );
}

/**
 * Where a table's text was printed: the highest first line of its first
 * row's cells and the lowest last line of its last row's, on one page.
 */
function tableExtentOf(
  state: ReadState,
  table: Extract<Block, { type: "table" }>,
): Extent | undefined {
  let first: PrintedLine | undefined;
  for (const cell of table.rows[0] ?? []) {
    const block = cell.content[0];
    const line = block && state.extents.get(block)?.first;
    if (line && (!first || line.baseline < first.baseline)) first = line;
  }
  let last: PrintedLine | undefined;
  const tails: PrintedLine[] = [];
  for (const cell of table.rows.at(-1) ?? []) {
    const block = cell.content.at(-1);
    const line = block && state.extents.get(block)?.last;
    if (!line) continue;
    tails.push(line);
    if (!last || line.baseline > last.baseline) last = line;
  }
  if (!first || !last || first.page !== last.page) return undefined;
  return { first, last, ...(tails.length > 1 ? { tails } : {}) };
}

/** `block` with its distance from the block before, keeping its extent. */
export function placedAt(state: ReadState, block: Block, gap: number): Block {
  return withExtent(state, block, { gapBefore: gap });
}

/** `block` with `fields` added, keeping its extent. */
export function withExtent(
  state: ReadState,
  block: Block,
  fields: Partial<Record<string, unknown>>,
): Block {
  const out = { ...block, ...fields } as Block;
  const extent = state.extents.get(block);
  if (extent) state.extents.set(out, extent);
  return out;
}

/**
 * Distance between the baselines of the last line of `before` and the first
 * of `after`, when both are in one column of one page and `after` is below.
 * The last line of `before` is the last line of that column above `after`,
 * from the line its last piece of text starts on: a piece of text may run
 * over several lines, and only where it starts is recorded.
 */
export function gapBetween(
  state: ReadState,
  before: Extent | undefined,
  after: Extent | undefined,
): number | undefined {
  const start = before?.last;
  const first = after?.first;
  if (
    !start ||
    !first ||
    start.page !== first.page ||
    !sameEdge(start, first) ||
    first.baseline <= start.baseline
  )
    return undefined;
  // A line under the block before or above the block after belongs to the
  // first; a line beside both is another column's
  const tails = before.tails ?? [start];
  let last = start;
  for (const line of state.lines.get(start.page) ?? [])
    if (
      (tails.some((tail) => sameColumn(line, tail)) ||
        sameColumn(line, first)) &&
      line.baseline > last.baseline &&
      line.baseline < first.baseline - 0.01
    )
      last = line;
  return Math.round((first.baseline - last.baseline) * 100) / 100;
}
