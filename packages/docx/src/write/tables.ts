/** Tables. */
import {
  AlignmentType,
  BorderStyle,
  Table as DocxTable,
  TableCell as DocxTableCell,
  Paragraph,
  ShadingType,
  TableBorders,
  TableLayoutType,
  TableRow,
  VerticalAlignTable,
  WidthType,
} from "docx";
import type { Block, Table } from "@typslate/core";
import { columnWidths, gutterOf, placeCells, ruledAt } from "../table.js";
import {
  alignmentOf,
  TABLE_HEADER_STYLE,
  TABLE_STYLE,
  twips,
} from "../style.js";
import { writeBlocks } from "./blocks.js";
import { cellMarginsOf } from "./gaps.js";
import { DEFAULT_TEXT_WIDTH, DocxState, type DocxBlock } from "./state.js";

/**
 * What a cell's right margin gives up, in points: Typst makes a column just
 * as wide as its text, and Word, which rounds widths, would break that text.
 */
const CELL_SLACK = 0.75;

/** Font size, in points, when the document's is not known: Typst's default. */
const DEFAULT_FONT_SIZE = 11;

const VALIGN = {
  top: VerticalAlignTable.TOP,
  horizon: VerticalAlignTable.CENTER,
  bottom: VerticalAlignTable.BOTTOM,
} as const;

export async function writeTable(
  state: DocxState,
  table: Table,
): Promise<DocxTable> {
  const width = state.width ?? DEFAULT_TEXT_WIDTH;
  const columns = columnWidths(
    table,
    width,
    (table.borders === false ? undefined : state.style?.tables?.size) ??
      state.style?.body?.size ??
      DEFAULT_FONT_SIZE,
  );
  const gutter = gutterOf(table, width);
  const inset = table.inset;
  // Typst's gutter is space between columns; Word has only cell margins,
  // so each column carries half of the gutter on its inner sides
  const half = (x: number, colspan: number) => ({
    left: x > 0 ? gutter / 2 : 0,
    right: x + colspan < table.columns ? gutter / 2 : 0,
  });
  const grid = columns?.map((column, x) => {
    const { left, right } = half(x, 1);
    return column + left + right;
  });
  const rule = { style: BorderStyle.SINGLE, size: 4, color: "000000" };
  const margins = cellMarginsOf(state, table);
  // The inset the margins leave out, which the gap between rows held
  const trimmed =
    (inset?.top ?? 0) + (inset?.bottom ?? 0) - margins.top - margins.bottom;
  const rows: TableRow[] = [];
  const lines: Paragraph[][] = [];
  const headerRows = table.headerRows ?? 0;
  const styled = state.style?.tables && table.borders !== false;
  for (const [index, row] of placeCells(table).entries()) {
    const cells: DocxTableCell[] = [];
    const inRow: Paragraph[] = [];
    lines.push(inRow);
    for (const { cell, x, y } of row) {
      const colspan = cell.colspan ?? 1;
      const cellWidth = grid
        ? grid.slice(x, x + colspan).reduce((a, b) => a + b, 0)
        : width / table.columns;
      const left = (inset?.left ?? 0) + half(x, colspan).left;
      const right = (inset?.right ?? 0) + half(x, colspan).right;
      const margined = inset !== undefined || gutter > 0;
      const [lead, ...rest] = cell.content;
      const children = await inCellOf(
        state,
        cellWidth - (margined ? left + right : 0),
        lead?.gapBefore !== undefined && y > 0 && trimmed > 0
          ? [{ ...lead, gapBefore: lead.gapBefore + trimmed }, ...rest]
          : cell.content,
        cell.fill !== undefined,
        !styled
          ? undefined
          : index < headerRows
            ? TABLE_HEADER_STYLE
            : TABLE_STYLE,
      );
      inRow.push(...children.filter((child) => child instanceof Paragraph));
      const rowEnd = y + (cell.rowspan ?? 1);
      const top = ruledAt(table, y, x, colspan);
      const bottom = ruledAt(table, rowEnd, x, colspan);
      cells.push(
        new DocxTableCell({
          // Word needs a paragraph at the end of every cell
          children:
            children.at(-1) instanceof Paragraph
              ? (children as (Paragraph | DocxTable)[])
              : [...(children as (Paragraph | DocxTable)[]), new Paragraph({})],
          ...(colspan > 1 ? { columnSpan: colspan } : {}),
          ...((cell.rowspan ?? 1) > 1 ? { rowSpan: cell.rowspan } : {}),
          ...(cell.fill
            ? {
                shading: {
                  type: ShadingType.CLEAR,
                  color: "auto",
                  fill: cell.fill,
                },
              }
            : {}),
          ...(cell.valign ? { verticalAlign: VALIGN[cell.valign] } : {}),
          ...(columns
            ? { width: { size: twips(cellWidth), type: WidthType.DXA } }
            : {}),
          ...(margined
            ? {
                margins: {
                  top: twips(margins.top),
                  bottom: twips(margins.bottom),
                  left: twips(left),
                  right: twips(Math.max(right - CELL_SLACK, 0)),
                },
              }
            : {}),
          ...(top || bottom
            ? {
                borders: {
                  ...(top ? { top: rule } : {}),
                  ...(bottom ? { bottom: rule } : {}),
                },
              }
            : {}),
        }),
      );
    }
    rows.push(
      new TableRow({
        children: cells,
        ...(state.whole ? { cantSplit: true } : {}),
        // A header of the whole table would never repeat
        ...(index < headerRows && headerRows < table.rows.length
          ? { tableHeader: true }
          : {}),
      }),
    );
  }
  const tableAlignment = state.inFigure
    ? AlignmentType.CENTER
    : alignmentOf(table.align);
  const written = new DocxTable({
    rows,
    ...(columns
      ? {
          columnWidths: grid!.map(twips),
          layout: TableLayoutType.FIXED,
          width: {
            size: twips(grid!.reduce((a, b) => a + b, 0)),
            type: WidthType.DXA,
          },
        }
      : { width: { size: 100, type: WidthType.PERCENTAGE } }),
    ...(table.borders === false ? { borders: TableBorders.NONE } : {}),
    ...(tableAlignment ? { alignment: tableAlignment } : {}),
  });
  state.rowLines.set(written, lines);
  return written;
}

/** Blocks of a table cell, laid out in the cell's width. */
async function inCellOf(
  state: DocxState,
  width: number,
  blocks: readonly Block[],
  onFill: boolean,
  style?: string,
): Promise<DocxBlock[]> {
  const outer = {
    cellStyle: state.cellStyle,
    width: state.width,
    inCell: state.inCell,
    inFigure: state.inFigure,
    onFill: state.onFill,
  };
  state.cellStyle = style;
  // A cell without a colour of its own shows that of the cell around it
  state.onFill ||= onFill;
  state.width = width;
  state.inCell = true;
  state.inFigure = false;
  try {
    return await writeBlocks(state, blocks, 0);
  } finally {
    state.cellStyle = outer.cellStyle;
    state.width = outer.width;
    state.inCell = outer.inCell;
    state.inFigure = outer.inFigure;
    state.onFill = outer.onFill;
  }
}
