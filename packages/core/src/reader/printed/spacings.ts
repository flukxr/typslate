/** Heights of vertical spacing. */
import type { DocumentStyle } from "../../ir/types.js";
import type { PrintedText, RawNode } from "../raw.js";

/**
 * Share of the laid out space kept for `v(1fr)`: Word sets text a little
 * differently, and space that overflows a page pushes what follows onto the
 * next one.
 */
export const FILL_SHARE = 0.9;

/**
 * Height of each `v`. A fixed length is known from Typst; a fraction is the
 * gap it left between the text before and after it, less the paragraph
 * spacing and the height of the line before, which would be there anyway.
 */
export function spacingsOf(
  spacings: ReadonlyMap<RawNode, number>,
  stream: readonly PrintedText[],
  style: DocumentStyle | undefined,
): Map<RawNode, number> {
  const out = new Map<RawNode, number>();
  const body = style?.body;
  for (const [node, index] of spacings) {
    const record = stream[index]!;
    let size = typeof record.pt === "number" ? record.pt : undefined;
    if (size === undefined) {
      // The record sits where the content after the spacing starts
      let before: PrintedText | undefined;
      for (let back = index - 1; back >= 0; back--) {
        const piece = stream[back]!;
        if (piece.page !== record.page) break;
        if (piece.k === "t" || piece.k === "v") {
          before = piece;
          break;
        }
      }
      const top = style?.page?.margin.top ?? 0;
      const line =
        before?.k === "t" && body?.lineHeight !== undefined
          ? body.lineHeight * ((before.z ?? body.size ?? 1) / (body.size ?? 1))
          : 0;
      const gap = before
        ? record.y -
          before.y -
          (before.k === "t" ? line + (body?.spacing ?? 0) : 0)
        : record.y - top;
      size = gap * FILL_SHARE;
    }
    if (size >= 1) out.set(node, Math.round(size * 100) / 100);
  }
  return out;
}

/** Index of the last record `k` in `stream` from `start` up to `end`, or -1. */
export function lastIndexOf(
  stream: readonly PrintedText[],
  k: string,
  start: number,
  end: number,
): number {
  for (let index = end - 1; index >= start; index--)
    if (stream[index]!.k === k) return index;
  return -1;
}

/** Pieces from `start` up to `end`, stopping before the next heading. */
export function until(
  stream: readonly PrintedText[],
  start: number,
  end: number,
) {
  const out: PrintedText[] = [];
  for (let index = start; index < end; index++) {
    const piece = stream[index]!;
    if (piece.k === "heading") break;
    if (piece.k === "t") out.push(piece);
  }
  return out;
}

/**
 * The least distance between two lines `pieces` are on, one below another.
 * The first piece says where the text starts, not where its line stands.
 */
export function pitchOf(pieces: readonly PrintedText[]): number | undefined {
  let least = Infinity;
  for (let index = 2; index < pieces.length; index++) {
    const before = pieces[index - 1]!;
    const piece = pieces[index]!;
    const down = before.page === piece.page ? piece.y - before.y : 0;
    // Letters of another font may start a little higher in the same line
    if (down > (piece.z ?? 0) / 2) least = Math.min(least, down);
  }
  return Number.isFinite(least) ? Math.round(least * 100) / 100 : undefined;
}
