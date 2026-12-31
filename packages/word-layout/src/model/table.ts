/** Tables: heights of rows, breaking over pages, repeated headers (rules `table-*`). */
import type { Block, Cell, Paragraph, Row, Table } from "./document.ts";
import { flatten, pieceOf, total, type FlatLine } from "./flat.ts";
import type { Context } from "./paragraph.ts";
import type { Pages } from "./pages.ts";
import { AFTER_TABLE } from "./spacing.ts";
import { fromTwips } from "./units.ts";

interface SetCell { lines: FlatLine[]; merged: boolean; align: string }
interface SetRow {
  cells: SetCell[];
  /** The top line, the common margins, and the bottom line of the table if the page ends with this row. */
  rule: number; above: number; below: number; foot: number;
  height: number; least: number; exact: boolean; cantSplit: boolean; keepNext: boolean; pageBefore: boolean;
  notes: string[];
}

/**
 * Rule `table-percent`: the width of a table that the shares of its columns are taken from, twips. From mode 15 half of the
 * outer lines is taken off the room, before that the outer margins are added; a nested table takes a share of its cell.
 */
export function tableWidth(table: Table, room: number, mode: number, nested: boolean): number {
  const cells = table.rows[0]?.cells ?? [], first = cells[0], last = cells[cells.length - 1];
  if (!table.percent || !first || !last) return room;
  const edge = nested ? 0 : mode >= 15 ? -(first.borders.left + last.borders.right) / 2 : first.margins.left + last.margins.right;
  return table.percent * (room + edge);
}

/** Rule `table-width`: the width of the text in a cell, twips. */
export const cellWidth = (c: Cell, table = 0): number => (c.share !== undefined ? Math.round(c.share * table) : c.width) - Math.max(c.margins.left + c.margins.right, (c.borders.left + c.borders.right) / 2);

/** Rule `table-row-height`: the height of a row by its contents, margins and lines. */
export function rowHeight(kind: Row["heightRule"], given: number, rule: number, above: number, below: number, content: number): number {
  if (kind === "exact") return given + below;
  const auto = rule + above + content + below;
  return kind === "atLeast" ? Math.max(auto, rule + given + above + below) : auto;
}

/**
 * An empty paragraph that ends a cell takes no room when w:hideMark is set (rule `table-hidemark`, ECMA-376, 17.4.21)
 * or when it comes right after a nested table (rule `nested-table-empty`).
 */
function filled(c: Cell): Block[] {
  const last = c.blocks[c.blocks.length - 1];
  const spare = c.hideMark || c.blocks[c.blocks.length - 2]?.type === "table";
  return spare && last?.type === "paragraph" && last.pieces.length === 0 && !last.label ? c.blocks.slice(0, -1) : c.blocks;
}

/**
 * Rule `cell-contextual`: for contextualSpacing the neighbours of a cell's outer paragraphs are the outer paragraphs
 * of the cells next to it in the row, and at the ends of the row the end-of-row mark with the default paragraph style.
 */
export function cellEdges(row: Row, normal: string | undefined): void {
  const edge = (cell: Cell | undefined, at: 0 | -1): Paragraph | undefined => { const b = cell?.blocks.at(at); return b?.type === "paragraph" ? b : undefined; };
  const styles = row.cells.map((c) => ({ first: edge(c, 0)?.props.style, last: edge(c, -1)?.props.style }));
  row.cells.forEach((cell, i) => {
    const first = edge(cell, 0), last = edge(cell, -1);
    if (first?.props.contextual && first.props.style === (i ? styles[i - 1]!.last : normal)) first.props = { ...first.props, before: 0, beforeAuto: false };
    if (last?.props.contextual && last.props.style === (i < styles.length - 1 ? styles[i + 1]!.first : normal)) last.props = { ...last.props, after: 0, afterAuto: false };
  });
}

function setTable(table: Table, context: Context, room: number, nested = false): SetRow[] {
  const width = tableWidth(table, room, context.settings.mode, nested);
  // The shares of columns fill the whole table even when their sum is not 100 %
  const whole = (row: Row): number => (table.percent ? width / (row.cells.reduce((sum, c) => sum + (c.share ?? 0), 0) || 1) : width);
  const out: SetRow[] = [];
  const merges = new Map<number, { row: number; need: number }>();
  const most = (row: Row, of: (c: Cell) => number): number => fromTwips(Math.max(0, ...row.cells.map(of)));
  table.rows.forEach((row, r) => {
    const upper = table.rows[r - 1];
    const rule = Math.max(most(row, (c) => c.borders.top), upper ? most(upper, (c) => c.borders.bottom) : 0);
    const above = most(row, (c) => c.margins.top), below = most(row, (c) => c.margins.bottom);
    const cells = row.cells.map((c) => ({ lines: c.vMerge === "continue" ? [] : flatten(filled(c), cellWidth(c, whole(row)), context, context.settings.mode >= 15), merged: c.vMerge !== undefined, align: c.align }));
    const content = Math.max(0, ...cells.filter((c) => !c.merged).map((c) => total(c.lines)));
    const height = rowHeight(row.heightRule, fromTwips(row.height), rule, above, below, content);
    const first = row.cells[0]?.blocks[0];
    const lead = first?.type === "paragraph" ? first.props : undefined;
    out.push({
      cells, rule, above, below, foot: most(row, (c) => c.foot), height, exact: row.heightRule === "exact",
      least: row.heightRule === "atLeast" ? rule + fromTwips(row.height) + above + below : 0,
      cantSplit: row.cantSplit, keepNext: lead?.keepNext ?? false, pageBefore: lead?.pageBreakBefore ?? false,
      notes: cells.flatMap((c) => c.lines.flatMap((l) => l.line?.notes ?? [])),
    });
    // Rule `table-merge`: the height that is missing goes to the last row of the merged cells
    let column = 0;
    row.cells.forEach((cell, i) => {
      if (cell.vMerge === "restart") merges.set(column, { row: r, need: rule + above + total(cells[i]!.lines) + below });
      const merge = merges.get(column);
      if (merge && cell.vMerge && !continues(table.rows[r + 1], column)) {
        const have = out.slice(merge.row).reduce((s, x) => s + x.height, 0);
        if (row.heightRule !== "exact") out[r]!.height += Math.max(0, merge.need - have);
        merges.delete(column);
      }
      column += cell.span;
    });
  });
  return out;
}

function continues(row: Row | undefined, column: number): boolean {
  let at = 0;
  for (const cell of row?.cells ?? []) { if (at === column) return cell.vMerge === "continue"; at += cell.span; }
  return false;
}

/** The heights of the rows of a nested table: inside a cell it is not split further than rows. */
export function rowHeights(table: Table, context: Context, width: number): number[] {
  const rows = setTable(table, context, width, true);
  return rows.map((r, i) => r.height + (i === rows.length - 1 ? r.foot : 0));
}

const headerCount = (table: Table): number => {
  const n = table.rows.findIndex((r) => !r.header);
  return n < 0 ? 0 : n; // a table of nothing but headers repeats none
};

/** The smallest piece of a row that can stay on a page, without the bottom line. */
function smallest(row: SetRow): number {
  if (row.cantSplit || row.exact) return row.height;
  const least = Math.max(0, ...row.cells.filter((c) => !c.merged).map((c) => {
    const at = c.lines.findIndex((l, i) => i > 0 && l.breakable);
    return total(at < 0 ? c.lines : c.lines.slice(0, at));
  }));
  return Math.min(row.height, Math.max(row.least, row.rule + row.above + least + row.below));
}

/** How much room a table needs to start on a page: the header and the start of the row of data after it. */
export function tableStart(pages: Pages, table: Table): number {
  const rows = pages.tableRows(table, () => setTable(table, pages.context, pages.width));
  const heads = headerCount(table);
  const row = rows[heads];
  return row ? sum(rows.slice(0, heads)) + smallest(row) + row.foot : 0;
}
const sum = (rows: readonly SetRow[]): number => rows.reduce((s, r) => s + r.height, 0);

export function layTable(pages: Pages, table: Table, index: number, next: Block | undefined): void {
  const rows: SetRow[] = pages.tableRows(table, () => setTable(table, pages.context, pages.width));
  const heads = headerCount(table);
  let bare = pages.empty; // the page holds nothing but the repeated header
  const turn = (rule: "table-row" | "keep-next" | "page-break-before"): void => {
    pages.nextPage(rule);
    bare = true;
  };
  const repeat = (r: number): void => {
    if (r < heads || heads === 0) return;
    for (const head of rows.slice(0, heads)) putRow(pages, head, head.cells.map(() => 0), head.cells.map((c) => c.lines.length), index, head.height);
  };
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r]!;
    if (row.pageBefore && !bare) { turn("page-break-before"); repeat(r); }
    if (r === 0 && heads > 0 && !bare && pages.y + tableStart(pages, table) > pages.bottom) turn("keep-next");
    const held = row.keepNext && !(r > 0 && rows[r - 1]!.keepNext);
    if (held && !bare && !chainFits(pages, rows, r, next)) { turn("keep-next"); repeat(r); }
    let from = row.cells.map(() => 0);
    for (;;) {
      const rest = row.cells.map((c, i) => c.lines.slice(from[i]!));
      const started = from.some((f) => f > 0);
      const content = Math.max(0, ...rest.filter((_, i) => !row.cells[i]!.merged).map(total));
      const height = started ? Math.max(row.rule + row.above + content + row.below, row.least) : row.height;
      const bottom = pages.bottom - pages.notes.extra(row.notes);
      const done = row.cells.map((c) => c.lines.length);
      if (pages.y + height + row.foot <= bottom || (bare && row.exact)) {
        putRow(pages, row, from, done, index, height);
        pages.notes.addWhole(row.notes);
        bare = false;
        break;
      }
      const splits = !row.exact && (bare || (!row.cantSplit && !row.keepNext)) && (bare || pages.y + Math.max(row.least, row.rule) + row.foot <= bottom);
      const room = bottom - row.foot - row.below - pages.y - row.rule - row.above;
      let stops = rest.map((lines) => pieceOf(lines, room));
      if (bare && stops.some((s, i) => s === 0 && rest[i]!.length > 0)) stops = rest.map((lines, i) => stops[i]! || Math.min(1, lines.length));
      const goes = stops.every((s, i) => s > 0 || rest[i]!.length === 0) && stops.some((s, i) => s < rest[i]!.length);
      if (splits && goes) {
        const to = from.map((f, i) => f + stops[i]!);
        putRow(pages, row, from, to, index, bottom - pages.y);
        from = to;
      } else if (bare) {
        putRow(pages, row, from, done, index, height);
        bare = false;
        break;
      }
      turn("table-row");
      repeat(r);
    }
  }
  pages.y += rows[rows.length - 1]?.foot ?? 0;
  pages.lowest = Math.max(pages.lowest, pages.y);
  pages.empty = false;
  pages.previous = AFTER_TABLE;
}

/** Rule `table-keep-next`: keepNext rows hold together with the start of what follows them. */
export function tableHolds(pages: Pages, table: Table, y: number, next: Block | undefined): boolean {
  const rows = pages.tableRows(table, () => setTable(table, pages.context, pages.width));
  return y + tableStart(pages, table) <= pages.bottom && (!rows[0]?.keepNext || chainFits(pages, rows, 0, next, y));
}
function chainFits(pages: Pages, rows: readonly SetRow[], r: number, next: Block | undefined, start = pages.y): boolean {
  let y = start, i = r;
  while (i < rows.length && rows[i]!.keepNext) y += rows[i++]!.height;
  const row = rows[i];
  if (row) return y + smallest(row) + row.foot <= pages.bottom || y - start > pages.height;
  return next === undefined || pages.startsAt(next, y + rows[rows.length - 1]!.foot) || y - start > pages.height;
}

function putRow(pages: Pages, row: SetRow, from: readonly number[], to: readonly number[], index: number, height: number): void {
  row.cells.forEach((cell, i) => {
    // Rule `table-align`: the free room of a whole row is shared above and below
    const whole = from[i] === 0 && to[i] === cell.lines.length && !cell.merged;
    const free = whole ? Math.max(0, height - (row.exact ? 0 : row.rule + row.above + row.below) - total(cell.lines)) : 0;
    let y = pages.y + row.rule + row.above + (cell.align === "center" ? Math.trunc(free / 2) : cell.align === "bottom" ? free : 0);
    for (const flat of cell.lines.slice(from[i], to[i])) {
      if (flat.line) pages.put(flat.line, y + flat.above, index);
      y += flat.height;
    }
  });
  pages.y += height;
  pages.empty = false;
}
