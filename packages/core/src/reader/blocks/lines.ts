/** The lines blocks were printed on. */
import type { Alignment, Block, Inline } from "../../ir/types.js";
import type { PrintedText, RawNode } from "../raw.js";
import type { Positioned } from "../printed.js";
import type { PagedLine } from "../paged/lines.js";
import { lineAlign } from "../heading-layout.js";
import { isNode } from "../nodes.js";
import { ALIGNMENTS, colorOf } from "../style.js";
import type { ReadState, Extent, PrintedLine } from "../state.js";
import { pageAt } from "./pages.js";

/** Where the text of `nodes` starts, and where its last piece starts. */
export function extentOf(
  state: ReadState,
  nodes: readonly RawNode[],
): Extent | undefined {
  // First and last in the order Typst laid the text out, which follows
  // columns, rather than by height on the page
  const pieces = piecesOf(state, nodes);
  const first = pieces[0] && lineOf(state, pieces[0]);
  const end = pieces.at(-1);
  const last = end && lineOf(state, end.end ? { ...end, ...end.end } : end);
  const size = pieces[0]?.z;
  return first && last ? { first, last, ...(size ? { size } : {}) } : undefined;
}

/**
 * How a paragraph's text is aligned where that is not the body's way, as the
 * probe of its first piece tells: `set align(center)`, unlike
 * `align(center)[..]`, leaves no element. That of a list's items is the
 * list's, and the cells of a table in a figure, centred with it, keep the
 * alignment of a table.
 */
export function printedAlign(
  state: ReadState,
  nodes: readonly RawNode[],
): Alignment | undefined {
  if (state.inItem || (state.inCell && state.inFigure)) return undefined;
  const found = piecesOf(state, nodes)[0]?.al;
  const align = ALIGNMENTS.find((item) => item === found);
  return align && sideOf(align) !== sideOf(state.body?.align)
    ? sideOf(align)
    : undefined;
}

/** An alignment, the left one being where lines start. */
export const sideOf = (align: Alignment | undefined): Alignment =>
  align === undefined || align === "left" ? "start" : align;

/**
 * The line a printed piece of text starts on. A piece records where it
 * starts: at the line's baseline within a paragraph, at the top of the
 * line where it starts one. The line is the first whose baseline is there
 * or a little below. Undefined where no line was recorded, as when a
 * template numbers lines itself.
 */
function lineOf(state: ReadState, piece: Positioned): PrintedLine | undefined {
  // Larger type elsewhere on the line sets its top higher; the next line
  // is at least a capital and a pitch below
  const reach = (state.capHeight ?? 0.75) * piece.z! * 2.5;
  const near = (state.lines.get(piece.page) ?? []).filter(
    (line) =>
      line.baseline >= piece.y - 0.01 && line.baseline <= piece.y + reach,
  );
  // A line whose text holds the piece, rather than one beside it in another
  // column or cell, where the layout tells where lines' text runs
  const holding = near.filter(
    (line) =>
      line.left !== undefined &&
      line.right !== undefined &&
      piece.x >= line.left - 0.5 &&
      piece.x <= line.right + 0.5,
  );
  let found: PrintedLine | undefined;
  for (const line of holding.length > 0 ? holding : near)
    if (!found || line.baseline < found.baseline) found = line;
  return found;
}

/**
 * The line of a picture whose top is set at `at`: its baseline at the
 * picture's foot, in the column of the text around it.
 */
export function pictureLine(
  state: ReadState,
  at: { readonly page: number; readonly y: number },
  height: number,
): PrintedLine | undefined {
  const lines = state.lines.get(at.page) ?? [];
  let column: PrintedLine | undefined;
  for (const line of lines)
    if (line.baseline < at.y && (!column || line.baseline > column.baseline))
      column = line;
  column ??= lines.find((line) => line.baseline > at.y + height);
  return column
    ? { page: at.page, x: column.x, baseline: at.y + height }
    : undefined;
}

/** The line set at `at`, where one was recorded. */
export function lineAt(
  state: ReadState,
  at: { readonly page: number; readonly y: number },
): PrintedLine | undefined {
  return (state.lines.get(at.page) ?? []).find(
    (line) => Math.abs(line.baseline - at.y) < 0.5,
  );
}

export function linesByPage(
  lines: readonly PrintedText[],
): Map<number, PrintedLine[]> {
  const out = new Map<number, PrintedLine[]>();
  for (const { page, x, y, l, r, br } of lines)
    out.set(page, [
      ...(out.get(page) ?? []),
      {
        page,
        x,
        baseline: y,
        ...(l !== undefined && r !== undefined ? { left: l, right: r } : {}),
        ...(br ? { broken: true as const } : {}),
      },
    ]);
  return out;
}

/** The printed pieces of the text of `nodes`, in the order Typst laid them out. */
export function piecesOf(
  state: ReadState,
  nodes: readonly RawNode[],
): Positioned[] {
  const pieces: Positioned[] = [];
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const item of value) visit(item);
      return;
    }
    // A footnote's text is printed at the foot of the page, not in the line
    if (!isNode(value) || value.kind === "footnote") return;
    const piece = state.positions.get(value);
    if (piece?.z !== undefined) pieces.push(piece);
    for (const child of Object.values(value.fields)) visit(child);
  };
  visit(nodes);
  return pieces.sort((a, b) => a.order - b.order);
}

/** What a heading printed in front of its first matched `text` node. */
export function prefixOf(state: ReadState, node: RawNode): string | undefined {
  const visit = (value: unknown): string | undefined => {
    if (Array.isArray(value)) {
      for (const item of value) {
        const found = visit(item);
        if (found !== undefined) return found;
      }
      return undefined;
    }
    if (!isNode(value)) return undefined;
    if (value.kind === "text" && state.positions.has(value))
      return state.prefixes.get(value) ?? "";
    return visit(Object.values(value.fields));
  };
  return visit(node.fields.body);
}

/**
 * A heading's number as it was printed. A show rule may print the counter
 * in a numbering of its own (IEEE's `I.` for a heading numbered `I)`, `A.`
 * for `I.A)`): the printed text in front of the heading wins when its
 * letters and digits are the number's own, or the last of them.
 */
export function asPrinted(
  number: string | undefined,
  prefix: string | undefined,
): string | undefined {
  if (!number || !prefix) return number;
  const core = (text: string) => text.replace(/[^\p{L}\p{N}]/gu, "");
  const printed = prefix.trim();
  // Only letters, digits and punctuation: no ornament printed alongside
  return /^[\p{L}\p{N}\p{P}\s]+$/u.test(printed) &&
    core(printed) !== "" &&
    core(number).endsWith(core(printed))
    ? printed
    : number;
}

/** Distance between the baselines of two lines of the body. */
export function pitchOfBody({ body }: ReadState): number | undefined {
  return body?.lineHeight !== undefined && body.leading !== undefined
    ? body.lineHeight + body.leading
    : undefined;
}

/** A line the layout tells of and the tree does not hold, as a paragraph. */
export function printedLine(
  state: ReadState,
  line: PagedLine,
  keepWithNext: boolean,
): Block {
  const { body } = state;
  const page = pageAt(state, line.page);
  const at = lineAt(state, line);
  const align =
    page && lineAlign([line], page.margin.left, page.width - page.margin.right);
  const bold = (line.weight ?? 400) >= 600 && (body?.weight ?? 400) < 600;
  const size =
    body?.size !== undefined && Math.abs(line.size - body.size) >= 0.5
      ? Math.round(line.size * 100) / 100
      : undefined;
  const found = colorOf(line.fill);
  const color = found === "000000" ? undefined : found;
  const text: Inline = { type: "text", text: line.text };
  const block: Block = {
    type: "paragraph",
    content:
      bold || size !== undefined || color !== undefined
        ? [
            {
              type: "styled",
              style: {
                ...(bold ? { bold: true } : {}),
                ...(size !== undefined ? { size } : {}),
                ...(color !== undefined ? { color } : {}),
              },
              content: [text],
            },
          ]
        : [text],
    ...(align ? { align } : {}),
    firstLineIndent: 0,
    ...(keepWithNext ? { keepWithNext: true } : {}),
  };
  if (at) state.extents.set(block, { first: at, last: at, size: line.size });
  return block;
}
