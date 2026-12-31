/** Tables. */
import type { Alignment, Block, Table, TableCell } from "@typslate/core";
import { textOf } from "./inlines.js";
import { boldWidth } from "./metrics.js";
import { formatInner } from "./blocks.js";
import { sizeOf } from "./designed.js";
import { CAPITALS, FONT_LINE } from "./heights.js";
import type { Of } from "./kinds.js";
import { Thesis } from "./state.js";

export function formatTable(
  thesis: Thesis,
  table: Of<"table"> | (Omit<Table, "borders"> & { borders: undefined }),
): Table {
  // Only a header can be the table's first row, whether it says so or not
  const headerRows =
    table.headerRows ??
    Math.max(1, ...(table.rows[0] ?? []).map((cell) => cell.rowspan ?? 1));
  const { rules: _rules, ...rest } = table;
  const { wide, rowHeadings, emptyCell } = thesis.guide.tables;
  const formatted = formatCells(
    thesis,
    { ...rest, headerRows, ...rowInset(thesis, table.inset) } as Table,
    (block) => formatInner(thesis, block),
    ({ fill: _fill, ...cell }, row) => {
      if (row < headerRows)
        return {
          ...cell,
          align: "center",
          valign: "horizon",
          content: cell.content.map((block) =>
            block.type === "paragraph"
              ? { type: "paragraph", content: block.content }
              : block,
          ),
        };
      return cell.content.length > 0
        ? cell
        : {
            ...cell,
            content: [
              {
                type: "paragraph",
                align: "center",
                content: [{ type: "text", text: emptyCell }],
              },
            ],
          };
    },
  );
  const { widths } = formatted;
  return {
    ...formatted,
    ...(wide && widths && thesis.cells === 0
      ? { widths: widened(thesis, widths) }
      : {}),
    ...(rowHeadings ? { rows: withRowHeadings(formatted, rowHeadings) } : {}),
  };
}

/** The rows with the cells of the first of several columns aligned. */
function withRowHeadings(table: Table, align: Alignment): Table["rows"] {
  let next = table.headerRows ?? 0;
  return table.rows.map((row, y) => {
    const [first, ...others] = row;
    // Where a cell from a row above holds the column, the first is another
    if (y !== next || !first || table.columns < 2) return row;
    next = y + (first.rowspan ?? 1);
    const content = first.content.map((block) =>
      block.type === "paragraph" ? { ...block, align } : block,
    );
    return [{ ...first, align, content }, ...others];
  });
}

/** The table with its cells' blocks and then the cells themselves changed. */
export function formatCells(
  thesis: Thesis,
  table: Table,
  block: (block: Block) => Block[],
  finish: (cell: TableCell, row: number) => TableCell = (cell) => cell,
): Table {
  const { borders, gapBefore: _gap, ...rest } = table as Of<"table">;
  thesis.cells++;
  const rows = table.rows.map((row, y) =>
    row.map((cell) =>
      finish(
        {
          ...cell,
          content: cell.content
            .flatMap(block)
            .map((item) =>
              item.type === "paragraph" && cell.align && !item.align
                ? { ...item, align: cell.align }
                : item,
            ),
        },
        y,
      ),
    ),
  );
  thesis.cells--;
  return {
    ...rest,
    ...(borders === false ? { borders } : {}),
    ...(table.widths ? { widths: widthsOf(thesis, table) } : {}),
    rows,
  };
}

/** Columns as wide as Typst laid them out, for text of the guide's size. */
function widthsOf(thesis: Thesis, table: Table): NonNullable<Table["widths"]> {
  const size = sizeOf(table.rows.flat().flatMap((cell) => cell.content));
  const { textWidth, textSize } = thesis;
  const scale =
    thesis.guide.style.tables.size / (size ?? thesis.source.size ?? textSize);
  const widths = table.widths!;
  const laidOut = widths.reduce(
    (total, track) =>
      total + (track.kind === "auto" ? (track.laidOut ?? 0) * scale : 0),
    0,
  );
  const fit = laidOut > textWidth ? textWidth / laidOut : 1;
  return roomForWords(
    thesis,
    table,
    widths.map((track) =>
      track.kind === "auto" && track.laidOut !== undefined
        ? { kind: "auto", laidOut: track.laidOut * scale * fit }
        : track,
    ),
  );
}

/** The columns wider in proportion where they leave some of the text's width. */
function widened(
  thesis: Thesis,
  widths: NonNullable<Table["widths"]>,
): NonNullable<Table["widths"]> {
  const points = pointsOf(thesis, widths);
  if (widths.some(({ kind }) => kind === "fr") || points.includes(undefined))
    return widths;
  const known = points as number[];
  const scale = thesis.textWidth / sum(known);
  return scale > 1
    ? known.map((width) => ({ kind: "auto", laidOut: width * scale }))
    : widths;
}

/** The widths of the columns in points, but for shares of what is left. */
const pointsOf = (
  { textWidth }: Thesis,
  widths: NonNullable<Table["widths"]>,
) =>
  widths.map((track) =>
    track.kind === "length"
      ? track.pt + track.ratio * textWidth
      : track.kind === "auto"
        ? track.laidOut
        : 0,
  );

/**
 * The columns wide enough for each word of the header, which the guide does
 * not let break, and for what Word cannot break by syllables, such as
 * numbers and addresses: what they lack comes from the columns with room to
 * spare. The header comes first where there is no room for both.
 */
function roomForWords(
  thesis: Thesis,
  table: Table,
  widths: NonNullable<Table["widths"]>,
): NonNullable<Table["widths"]> {
  const { textWidth } = thesis;
  const headerRows = table.headerRows ?? 0;
  const spanned = table.rows.some((row) =>
    row.some((cell) => cell.colspan || cell.rowspan),
  );
  const points = pointsOf(thesis, widths);
  if (spanned || table.borders === false || points.includes(undefined))
    return widths;
  const known = points as number[];
  const shares = widths.map((track) => (track.kind === "fr" ? track.fr : 0));
  const total = sum(shares);
  const left = Math.max(textWidth - sum(known), 0);
  const resolved = known.map(
    (width, x) => width + (total > 0 ? (left * shares[x]!) / total : 0),
  );
  const pad = (table.inset?.left ?? 0) + (table.inset?.right ?? 0) + 1;
  const widest = (rows: Table["rows"], x: number, words: RegExp) =>
    Math.max(
      0,
      ...rows
        .flatMap((row) => row[x]?.content ?? [])
        .flatMap((block) =>
          block.type === "paragraph" ? textOf(block.content).split(/\s+/) : [],
        )
        .filter((word) => words.test(word))
        .map((word) => boldWidth(word, thesis.guide.style.tables.size) + pad),
    );
  const header = resolved.map((_, x) =>
    widest(table.rows.slice(0, headerRows), x, /./),
  );
  const both = header.map((width, x) =>
    Math.max(width, widest(table.rows.slice(headerRows), x, /\d/)),
  );
  const needed = sum(both) <= textWidth ? both : header;
  const lack = sum(resolved.map((width, x) => Math.max(needed[x]! - width, 0)));
  if (lack === 0) return widths;
  const free = Math.max(textWidth - sum(resolved), 0);
  const spare = resolved.map((width, x) => Math.max(width - needed[x]!, 0));
  const taken = Math.min(Math.max(lack - free, 0) / (sum(spare) || 1), 1);
  return resolved.map((width, x) => ({
    kind: "auto",
    laidOut: Math.max(needed[x]!, width - spare[x]! * taken),
  }));
}

/**
 * Typst sets a cell's text from the top of its capitals to its last baseline;
 * a line of Word is taller. The inset gives that up, half on each side, so a
 * row stays as tall as Typst printed it.
 */
function rowInset(thesis: Thesis, inset: Table["inset"]): Pick<Table, "inset"> {
  if (!inset) return {};
  const extra = (thesis.guide.style.tables.size * (FONT_LINE - CAPITALS)) / 2;
  return {
    inset: {
      ...inset,
      top: Math.max(inset.top - extra, 0),
      bottom: Math.max(inset.bottom - extra, 0),
    },
  };
}

const sum = (values: readonly number[]) =>
  values.reduce((total, value) => total + value, 0);
