/** Rows of a table placed under one another, and frames around it. */
import type { TableCell } from "../../ir/types.js";
import type { RawNode } from "../raw.js";
import type { Positioned } from "../printed.js";
import { isNode } from "../nodes.js";
import type { ReadState, PrintedLine } from "../state.js";
import { sameEdge, placedAt } from "./placing.js";

/** Elements that set space around the text they hold. */
const FRAMES = new Set([
  "rect",
  "square",
  "circle",
  "ellipse",
  "pad",
  "table",
  "grid",
]);

/** Fields with which a box or block sets space around its text. */
const SPACED = ["inset", "outset", "width", "stroke"];

/** Whether `node` holds an element that may widen it beyond its text. */
export function framed(node: RawNode): boolean {
  if (FRAMES.has(node.kind)) return true;
  if (
    (node.kind === "box" || node.kind === "block") &&
    SPACED.some((name) => node.fields[name] !== undefined)
  )
    return true;
  return Object.values(node.fields).some((value) =>
    (Array.isArray(value) ? value : [value]).some(
      (item) => isNode(item) && framed(item),
    ),
  );
}

/** The first text in `node` whose place on the page is known. */
export function firstPrinted(
  state: ReadState,
  node: RawNode | undefined,
): Positioned | undefined {
  if (!node) return undefined;
  const at = state.positions.get(node);
  if (at) return at;
  for (const value of Object.values(node.fields)) {
    for (const item of Array.isArray(value) ? value : [value]) {
      if (!isNode(item)) continue;
      const found = firstPrinted(state, item);
      if (found) return found;
    }
  }
  return undefined;
}

/**
 * Cells whose first block carries its distance from the last line of the
 * rows above, as Typst set them, less the cells' insets, which Word gives
 * as margins. The row gutter shows in it, whatever unit it was given in.
 */
export function rowsPlaced(
  state: ReadState,
  rows: readonly (readonly TableCell[])[],
  inset: { readonly top: number; readonly bottom: number },
): TableCell[][] {
  const lastOf = (cell: TableCell) => {
    const block = cell.content.at(-1);
    return block && state.extents.get(block)?.last;
  };
  const firstOf = (cell: TableCell) => {
    const block = cell.content[0];
    return block && state.extents.get(block)?.first;
  };
  // The lowest line each row ends on, as its cells' last blocks started it
  const ends: (PrintedLine | undefined)[] = [];
  rows.forEach((row, y) => {
    for (const cell of row) {
      const end = y + (cell.rowspan ?? 1) - 1;
      const last = lastOf(cell);
      const known = ends[end];
      if (
        last &&
        (!known ||
          last.page > known.page ||
          (last.page === known.page && last.baseline > known.baseline))
      )
        ends[end] = last;
    }
  });
  return rows.map((row, y) => {
    const above = y > 0 ? ends[y - 1] : undefined;
    if (!above) return [...row];
    const firsts = row.map(firstOf);
    const top = Math.min(
      ...firsts
        .filter((first) => first?.page === above.page)
        .map((first) => first!.baseline),
    );
    if (!Number.isFinite(top)) return [...row];
    // A last piece of text may run on over more lines
    let last = above.baseline;
    for (const line of state.lines.get(above.page) ?? [])
      if (
        sameEdge(line, above) &&
        line.baseline > last &&
        line.baseline < top - 0.5
      )
        last = line.baseline;
    return row.map((cell, index) => {
      const first = firsts[index];
      const block = cell.content[0];
      if (!block || first?.page !== above.page || first.baseline <= last)
        return cell;
      // Text in the middle or at the bottom of its cell is lowered by that
      const start =
        cell.valign === "horizon" || cell.valign === "bottom"
          ? top
          : first.baseline;
      const gap = start - last - inset.top - inset.bottom;
      return {
        ...cell,
        content: [
          placedAt(state, block, Math.round(gap * 100) / 100),
          ...cell.content.slice(1),
        ],
      };
    });
  });
}
