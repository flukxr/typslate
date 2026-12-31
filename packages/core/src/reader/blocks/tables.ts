/** Tables and grids. */
import type {
  Alignment,
  Block,
  TableCell,
  TableRule,
  TrackSize,
} from "../../ir/types.js";
import type { RawNode } from "../raw.js";
import { alignOf, lengthOf, sidesOf, trackOf, type Align } from "../layout.js";
import { isNode, field } from "../nodes.js";
import type { ReadState } from "../state.js";
import { blocksOf } from "./blocks.js";
import { aligned } from "./containers.js";
import { firstPrinted, framed, rowsPlaced } from "./frames.js";
import {
  laidOutGrid,
  positive,
  bareCellAt,
  cellAt,
  measuredTracks,
  type CellAnchor,
} from "./grids.js";
import { piecesOf } from "./lines.js";
import { BlockStream } from "./stream.js";

/** A table or a grid. */
export function readTable(out: BlockStream, node: RawNode): void {
  const { state, blocks } = out;
  // A table's first text sits below its rules and insets; only where it
  // ends places the block after it
  const read = tableOf(state, node);
  if (read.length === 1) out.add(read[0]!, [node], "last-only");
  else blocks.push(...read);
}

/**
 * A table or grid. Cells are placed as Typst places them: left to right,
 * skipping slots taken by cells spanning rows from above.
 */
function tableOf(state: ReadState, node: RawNode): Block[] {
  const grid = node.kind === "grid";
  // Columns a set rule gives are not in the content tree; the probe each
  // table and grid passes through records them. Each takes its own, so
  // that none is left over for another
  const laidOut = laidOutGrid(state, node);
  const columnsField = node.fields.columns ?? laidOut?.columns;
  const tracks = Array.isArray(columnsField)
    ? columnsField
    : typeof columnsField === "number"
      ? undefined
      : columnsField === undefined
        ? undefined
        : [columnsField];
  const columns = Math.max(
    tracks?.length ??
      (typeof columnsField === "number" ? Math.floor(columnsField) : 1),
    1,
  );
  const widths = tracks?.map(trackOf);
  const cellInset = sidesOf(node.fields.inset ?? laidOut?.inset, grid ? 0 : 5);
  // Typst draws lines around table cells unless told not to; a grid draws none
  const borders =
    !grid &&
    node.fields.stroke !== null &&
    (node.fields.stroke !== undefined || !laidOut?.bare);
  const columnAlign = (x: number): Align => {
    const value = node.fields.align;
    return alignOf(Array.isArray(value) ? value[x % value.length] : value);
  };

  const rows: { cell: TableCell; x: number }[][] = [];
  const rules: TableRule[] = [];
  const taken: boolean[][] = [];
  let x = 0;
  let y = 0;
  let lastRow: number | undefined;
  const isTaken = (col: number, row: number) => taken[row]?.[col] === true;
  const anchors: CellAnchor[] = [];

  const place = (item: RawNode, body: RawNode | undefined) => {
    const colspan = Math.min(positive(item.fields.colspan) ?? 1, columns);
    const rowspan = positive(item.fields.rowspan) ?? 1;
    // Next free slot the cell fits in
    for (;;) {
      if (x + colspan > columns) {
        x = 0;
        y++;
      }
      let free = true;
      for (let col = x; col < x + colspan; col++)
        if (isTaken(col, y)) free = false;
      if (free) break;
      x++;
    }
    for (let row = y; row < y + rowspan; row++)
      for (let col = x; col < x + colspan; col++)
        (taken[row] ??= [])[col] = true;
    const printed = firstPrinted(state, body);
    if (printed) {
      const ends =
        body && !framed(body)
          ? piecesOf(state, [body]).map((piece) => piece.x + (piece.w ?? 0))
          : [];
      anchors.push({
        column: x,
        row: y,
        colspan,
        printed,
        ...(ends.length > 0 ? { end: Math.max(...ends) } : {}),
      });
    }

    const own = alignOf(item.fields.align);
    const column = columnAlign(x);
    // Padding around the table moves the table, not the text in its cells
    const { inset, within, inCell, cellLeft, cellTop, cellLeading } = state;
    const slot = printed && cellAt(state, x, y, printed, laidOut);
    // What a set rule or a function gives is known only of the cell laid out
    const align =
      own.x ??
      column.x ??
      slot?.set?.x ??
      state.align ??
      setAside(slot?.around);
    const valign = own.y ?? column.y ?? slot?.set?.y;
    state.inset = undefined;
    state.within = undefined;
    state.inCell = true;
    state.cellLeft = slot && slot.x + (cellInset?.left ?? 0);
    state.cellTop = slot && slot.y - 0.5;
    state.cellLeading = slot?.leading;
    const fill = (
      slot ?? (printed ? undefined : bareCellAt(state, x, y, laidOut))
    )?.fill;
    let content: Block[];
    try {
      content = aligned(state, align, () => blocksOf(state, body));
    } finally {
      state.inset = inset;
      state.within = within;
      state.inCell = inCell;
      state.cellLeft = cellLeft;
      state.cellTop = cellTop;
      state.cellLeading = cellLeading;
    }
    (rows[y] ??= []).push({
      x,
      cell: {
        content,
        ...(colspan > 1 ? { colspan } : {}),
        ...(rowspan > 1 ? { rowspan } : {}),
        ...(align ? { align } : {}),
        ...(valign ? { valign } : {}),
        ...(fill ? { fill } : {}),
      },
    });
    lastRow = y;
    x += colspan;
  };

  let headerRows = 0;
  const collect = (items: unknown) => {
    if (!Array.isArray(items)) return;
    for (const item of items) {
      if (!isNode(item)) continue;
      if (item.kind === "header" || item.kind === "footer") {
        // Only a header at the top repeats as the table's first rows
        const top = lastRow === undefined;
        collect(item.fields.children);
        if (item.kind === "header" && top && item.fields.repeat !== false)
          headerRows = lastRow === undefined ? 0 : lastRow + 1;
      } else if (item.kind === "cell") {
        place(item, field(item, "body"));
      } else if (item.kind === "hline") {
        // Without a row of its own, a line goes below the cells before it
        const row =
          typeof item.fields.y === "number"
            ? item.fields.y
            : lastRow === undefined
              ? 0
              : lastRow + 1;
        const start =
          typeof item.fields.start === "number" ? item.fields.start : 0;
        const end = item.fields.end;
        rules.push({
          y: row,
          start,
          ...(typeof end === "number" ? { end } : {}),
        });
      } else if (item.kind !== "vline") {
        place(item, item);
      }
    }
  };
  collect(node.fields.children);

  const cells = rows.map((row) =>
    row.sort((a, b) => a.x - b.x).map((entry) => entry.cell),
  );
  // Fill rows no cell starts in, so row indices stay as Typst counts them
  for (let row = 0; row < cells.length; row++) cells[row] ??= [];

  const inset = cellInset;
  const gutterField = node.fields["column-gutter"] ?? node.fields.gutter;
  const gutter = lengthOf(
    Array.isArray(gutterField) ? gutterField[0] : gutterField,
  );
  // The gutter in points, where it is one length
  const gutterPt =
    gutterField === undefined || gutterField === null
      ? 0
      : gutter?.ratio === 0
        ? gutter.pt
        : undefined;
  const measured =
    widths && widths.every((width) => width !== undefined)
      ? measuredTracks(
          state,
          widths as TrackSize[],
          anchors,
          gutterPt,
          inset?.right ?? 0,
          state.inCell ? undefined : laidOut,
        )
      : undefined;
  // `set align(center)` leaves no element; a figure is centred as a whole
  const align =
    state.align ?? (state.inFigure ? undefined : setAside(laidOut?.align));
  return [
    {
      type: "table",
      columns,
      rows: inset ? rowsPlaced(state, cells, inset) : cells,
      ...(headerRows > 0 ? { headerRows } : {}),
      ...(measured ? { widths: measured } : {}),
      ...(align && !state.inCell ? { align } : {}),
      ...(borders ? {} : { borders: false as const }),
      ...(rules.length > 0 ? { rules } : {}),
      ...(inset ? { inset } : {}),
      ...(gutter && (gutter.pt !== 0 || gutter.ratio !== 0) ? { gutter } : {}),
    },
  ];
}

/** An alignment a set rule gives, unless it is the usual one. */
function setAside(align: Alignment | undefined): Alignment | undefined {
  return align === "left" || align === "start" ? undefined : align;
}
