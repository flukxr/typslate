/** The tracks and cells of tables as Typst laid them out. */
import type { TrackSize } from "../../ir/types.js";
import type { RawNode } from "../raw.js";
import type { Positioned } from "../printed.js";
import type { ReadState, LaidOutGrid, ParagraphAt, CellAt } from "../state.js";
import { firstPrinted } from "./frames.js";
import { pageAt } from "./pages.js";

/** A cell of a table being read, by the first of its text Typst printed. */
export interface CellAnchor {
  readonly column: number;
  readonly row: number;
  readonly colspan: number;
  readonly printed: Positioned;
  /** Where the cell's printed text reaches furthest right. */
  readonly end?: number;
}

/**
 * The table's tracks with each `auto` column given the width Typst laid it
 * out at: the distance from where its cells start to where the next
 * column's do, less the gutter between them, or for the last column to
 * where the text in its cells ends. A cell is known by its column
 * and row and by being the nearest such cell above its first printed text.
 * A column whose width cannot be told stays `auto`, as does every column
 * when the gutter is unknown.
 */
export function measuredTracks(
  state: ReadState,
  tracks: readonly TrackSize[],
  anchors: readonly CellAnchor[],
  gutter: number | undefined,
  inset: number,
  laidOut: LaidOutGrid | undefined,
): TrackSize[] {
  if (
    gutter === undefined ||
    state.cells.length === 0 ||
    !tracks.some((track) => track.kind === "auto")
  )
    return [...tracks];
  const starts: (number | undefined)[] = [];
  for (const { column, row, colspan, printed } of anchors) {
    if (colspan !== 1 || starts[column] !== undefined) continue;
    const found = cellAt(state, column, row, printed, laidOut);
    if (found) starts[column] = found.x;
  }
  // The last column ends where its text does, with its cells' inset: an
  // auto column is as wide as what it holds. A cell's end is left unknown
  // where a frame or padding around its text widens it
  const last = tracks.length - 1;
  const ends = anchors
    .filter((anchor) => anchor.column === last && anchor.colspan === 1)
    .map((anchor) => anchor.end);
  // Text runs over lines in auto columns only where the table is as wide as
  // the page allows
  const page = laidOut && pageAt(state, laidOut.page);
  const wrapped = anchors.some(
    ({ column, printed }) =>
      tracks[column]?.kind === "auto" &&
      printed.end !== undefined &&
      printed.end.page === printed.page &&
      printed.end.y > printed.y + 0.5,
  );
  const full =
    wrapped &&
    page !== undefined &&
    Math.abs(laidOut!.x - page.margin.left) < 1 &&
    tracks.every((track) => track.kind === "auto");
  const end = full
    ? page.width - page.margin.right
    : ends.every((value) => value !== undefined)
      ? Math.max(...ends) + inset
      : undefined;
  return tracks.map((track, column) => {
    const start = starts[column];
    const next =
      column === last
        ? end !== undefined && Number.isFinite(end)
          ? end + gutter
          : undefined
        : starts[column + 1];
    if (track.kind !== "auto" || start === undefined || next === undefined)
      return track;
    const width = next - start - gutter;
    return width >= 0
      ? { kind: "auto", laidOut: Math.round(width * 100) / 100 }
      : track;
  });
}

/**
 * The laid out cell in `column` and `row` that `printed` text is in. Cells
 * of other tables share the column and row: the cell is the nearest left of
 * the text and then above it. Text set to the right of a narrow column may
 * start left of its cell, but it ends inside it. Where the table is known
 * as `laidOut`, the cells above it are other tables'.
 */
export function cellAt(
  state: ReadState,
  column: number,
  row: number,
  printed: Positioned,
  laidOut?: ParagraphAt,
): CellAt | undefined {
  const candidates = state.cells.filter(
    (cell) =>
      !(cell.page === laidOut?.page && cell.y < laidOut.y - 0.5) &&
      cell.column === column &&
      cell.row === row &&
      cell.page === printed.page &&
      cell.y <= printed.y + 0.5,
  );
  const left = candidates.filter((cell) => cell.x <= printed.x + 0.5);
  const end = printed.x + (printed.w ?? 0);
  let found: CellAt | undefined;
  for (const cell of left.length > 0
    ? left
    : candidates.filter((cell) => cell.x <= end + 0.5))
    if (
      !found ||
      cell.x > found.x + 0.01 ||
      (Math.abs(cell.x - found.x) <= 0.01 && cell.y > found.y)
    )
      found = cell;
  return found;
}

/** The laid out cell of a known table in `column` and `row`, with no text. */
export function bareCellAt(
  state: ReadState,
  column: number,
  row: number,
  laidOut: ParagraphAt | undefined,
): CellAt | undefined {
  const after = (cell: ParagraphAt, from: ParagraphAt) =>
    cell.page > from.page ||
    (cell.page === from.page && cell.y >= from.y - 0.5);
  return (
    laidOut &&
    state.cells.find(
      (cell) =>
        cell.column === column && cell.row === row && after(cell, laidOut),
    )
  );
}

/**
 * The laid out table or grid `node` is: of its kind and number of children,
 * not taken yet, the lowest that starts above the first of its text Typst
 * printed and left of where that text ends. Of grids starting at one height
 * the leftmost holds the others and is read first. Undefined where none
 * fits, as for one with no text.
 */
export function laidOutGrid(
  state: ReadState,
  node: RawNode,
): LaidOutGrid | undefined {
  const printed = firstPrinted(state, node);
  if (!printed) return undefined;
  const children = node.fields.children;
  const count = Array.isArray(children) ? children.length : 0;
  // Text set to the right of a narrow column may start left of the grid,
  // but it ends inside it
  const end = printed.x + (printed.w ?? 0);
  let found: LaidOutGrid | undefined;
  for (const grid of state.grids) {
    if (
      state.gridsTaken.has(grid) ||
      grid.kind !== node.kind ||
      grid.children !== count ||
      grid.page !== printed.page ||
      grid.x > end + 0.5 ||
      grid.y > printed.y + 0.5
    )
      continue;
    if (
      !found ||
      grid.y > found.y + 0.01 ||
      (Math.abs(grid.y - found.y) <= 0.01 && grid.x < found.x - 0.01)
    )
      found = grid;
  }
  if (found) state.gridsTaken.add(found);
  return found;
}

export function positive(value: unknown): number | undefined {
  return typeof value === "number" && value >= 1
    ? Math.floor(value)
    : undefined;
}
