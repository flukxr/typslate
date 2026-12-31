/** What each context block printed, from the layout. */
import type { PrintedText } from "../raw.js";

/**
 * The runs of a layout with the records of vertical spacing the probes
 * made, each put before the first run laid out below where it was recorded
 * on its page: the layout holds no record of spacing itself.
 */
export function laidOutTexts(
  laid: readonly PrintedText[],
  evaluated: readonly PrintedText[],
): PrintedText[] {
  const out: PrintedText[] = [];
  let at = 0;
  for (const record of evaluated) {
    if (record.k !== "v") continue;
    while (at < laid.length) {
      const piece = laid[at]!;
      const below =
        piece.k === "t" &&
        piece.art === undefined &&
        (piece.page > record.page ||
          (piece.page === record.page &&
            piece.y > record.y + 0.01 &&
            piece.x >= record.x - 1));
      if (below) break;
      out.push(piece);
      at++;
    }
    out.push(record);
  }
  out.push(...laid.slice(at));
  return out;
}
