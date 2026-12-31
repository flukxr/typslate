import type {
  Block,
  Inline,
  Table,
  TableCell,
  TrackSize,
} from "@typslate/core";

/** A cell with the column it starts in. */
export interface PlacedCell {
  readonly cell: TableCell;
  readonly x: number;
  readonly y: number;
}

/**
 * The column each cell starts in. Rows list only the cells that start in
 * them, so a slot taken by a cell spanning rows from above is skipped.
 */
export function placeCells(table: Table): PlacedCell[][] {
  const taken: boolean[][] = [];
  return table.rows.map((row, y) => {
    let x = 0;
    return row.map((cell) => {
      while (taken[y]?.[x]) x++;
      const colspan = cell.colspan ?? 1;
      for (let dy = 0; dy < (cell.rowspan ?? 1); dy++)
        for (let dx = 0; dx < colspan; dx++)
          (taken[y + dy] ??= [])[x + dx] = true;
      const placed = { cell, x, y };
      x += colspan;
      return placed;
    });
  });
}

/** Narrowest column Word is given, in points, so it does not collapse. */
const MIN_COLUMN = 1;

/**
 * Share added to the width Typst laid an auto column out at: Word sets the
 * same text a little wider, and a line that fit there would break.
 */
const LAID_OUT_SLACK = 0.03;

/** Average width of a character, as a share of the font size. */
const CHAR_WIDTH = 0.6;

/**
 * Column widths in points for a table `width` points wide, as Typst shares
 * the width: lengths and `auto` columns first, then fractions of what is
 * left. Typst sizes an `auto` column to its content; here the content's
 * width is estimated from its longest line at `fontSize`.
 */
export function columnWidths(
  table: Table,
  width: number,
  fontSize: number,
): number[] | undefined {
  const { widths } = table;
  if (!widths || widths.length !== table.columns) return undefined;
  const gutter = gutterOf(table, width);
  const pad = (table.inset?.left ?? 0) + (table.inset?.right ?? 0);
  const needed = (cell: TableCell, longest = longestLine) =>
    cell.content.length === 0
      ? 0
      : Math.min(longest(cell.content, fontSize) + pad, width);

  // An auto column Typst laid out at a known width keeps it, with room for
  // Word's text running a little wider than Typst's
  const fixed = widths.map((track) =>
    track.kind === "length"
      ? track.pt + track.ratio * width
      : track.kind === "auto" && track.laidOut !== undefined
        ? track.laidOut + Math.max(LAID_OUT_SLACK * track.laidOut, 2)
        : 0,
  );
  const placed = placeCells(table).flat();
  // An auto column holding a picture or a table, whose width the text does
  // not tell, takes a share of what is left, as a fraction does
  const shared = new Set<number>();
  for (const { cell, x } of placed) {
    const track = widths[x]!;
    const kind = track.kind;
    if ((cell.colspan ?? 1) !== 1 || kind === "fr") continue;
    if (kind === "auto" && track.laidOut !== undefined) continue;
    if (
      kind === "auto" &&
      cell.content.some((block) => block.type !== "paragraph")
    )
      shared.add(x);
    // Typst lets text run past a narrow column; Word cuts it off or wraps
    // it, so a column is at least as wide as its text. Text wraps in a
    // column of a set width, as in Typst: only a word must fit there
    else
      fixed[x] = Math.max(
        fixed[x]!,
        needed(cell, kind === "length" ? longestWord : longestLine),
      );
  }
  // A cell spanning an auto column widens it by what the others lack
  for (const { cell, x } of placed) {
    const span = cell.colspan ?? 1;
    if (span === 1) continue;
    const columns = range(x, x + span);
    const auto = columns.filter((col) => widths[col]!.kind === "auto");
    if (
      auto.length === 0 ||
      columns.some((col) => widths[col]!.kind === "fr") ||
      auto.every((col) => laidOutOf(widths[col]!) !== undefined)
    )
      continue;
    const lack =
      needed(cell) -
      sum(columns.map((col) => fixed[col]!)) -
      gutter * (span - 1);
    if (lack > 0) fixed[auto.at(-1)!]! += lack;
  }

  // The room added to laid out columns goes only as far as the width allows
  const over = sum(fixed) + gutter * (table.columns - 1) - width;
  const room = sum(
    widths.map((track, x) => {
      const laidOut = laidOutOf(track);
      return laidOut === undefined ? 0 : fixed[x]! - laidOut;
    }),
  );
  if (over > 0 && room > 0)
    widths.forEach((track, x) => {
      const laidOut = laidOutOf(track);
      if (laidOut !== undefined)
        fixed[x] =
          laidOut + (fixed[x]! - laidOut) * Math.max(1 - over / room, 0);
    });

  const left = Math.max(width - gutter * (table.columns - 1) - sum(fixed), 0);
  const shares = widths.map((track, x) =>
    track.kind === "fr" ? track.fr : shared.has(x) ? 1 : 0,
  );
  const total = sum(shares);
  return widths.map((_, x) =>
    Math.max(
      fixed[x]! + (total > 0 ? (left * shares[x]!) / total : 0),
      MIN_COLUMN,
    ),
  );
}

/** Width Typst laid an auto column out at, where known. */
function laidOutOf(track: TrackSize): number | undefined {
  return track.kind === "auto" ? track.laidOut : undefined;
}

/** Width of the longest line of the blocks, in points at `size`. */
function longestLine(blocks: readonly Block[], size: number): number {
  return widest(blocks, size, /\n/);
}

/** Width of the widest word of the blocks, in points at `size`. */
function longestWord(blocks: readonly Block[], size: number): number {
  return widest(blocks, size, /\s/);
}

/**
 * Width of the widest stretch of the blocks' text between breaks, in points:
 * each piece of text counts at its own size, `size` where it sets none.
 */
function widest(
  blocks: readonly Block[],
  size: number,
  breaks: RegExp,
): number {
  let longest = 0;
  for (const block of blocks) {
    if (block.type !== "paragraph") continue;
    let width = 0;
    for (const piece of sizedText(block.content, size))
      for (const char of piece.text) {
        if (breaks.test(char)) width = 0;
        else width += piece.size * CHAR_WIDTH;
        longest = Math.max(longest, width);
      }
  }
  return longest;
}

/** The inlines' text in pieces, each with the size it is set in. */
function sizedText(
  inlines: readonly Inline[],
  size: number,
): { text: string; size: number }[] {
  return inlines.flatMap((inline) => {
    switch (inline.type) {
      case "text":
      case "code":
        return [{ text: inline.text, size }];
      case "styled":
        return sizedText(inline.content, inline.style.size ?? size);
      case "strong":
      case "emph":
      case "link":
        return sizedText(inline.content, size);
      case "ref":
        return [{ text: inline.text ?? inline.target, size }];
      case "math":
        return [{ text: inline.math.text, size }];
      case "line-break":
        return [{ text: "\n", size }];
      case "fill":
        return [{ text: " ", size }];
      case "footnote":
      case "page-number":
      case "running-heading":
        return [];
    }
  });
}

function range(start: number, end: number): number[] {
  return Array.from({ length: end - start }, (_, index) => start + index);
}

/** Space between two columns, in points. */
export function gutterOf(table: Table, width: number): number {
  return table.gutter ? table.gutter.pt + table.gutter.ratio * width : 0;
}

/** Whether a `table.hline` runs along the top of the cell's columns at `y`. */
export function ruledAt(table: Table, y: number, x: number, colspan: number) {
  return (table.rules ?? []).some(
    (rule) =>
      rule.y === y &&
      rule.start < x + colspan &&
      (rule.end ?? table.columns) > x,
  );
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}
