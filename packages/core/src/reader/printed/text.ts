/** Printed text put together and compared. */
import type { PrintedText } from "../raw.js";

/** Case is ignored: `upper` styles text without changing it in the tree. */
export function normalized(text: string): string {
  return text.replace(/\s+/g, " ").trim().toLocaleLowerCase();
}

/**
 * Text of printed pieces. Typst does not record the spaces between them, so
 * a space goes between two pieces unless punctuation holds them together.
 */
export function joinPieces(pieces: readonly PrintedText[]): string {
  let out = "";
  for (const piece of pieces) {
    const text = (piece.s ?? "").trim();
    if (text === "") continue;
    const glued =
      out === "" || /[(\[«„"/]$/.test(out) || /^[)\].,:;!?»"%/]/.test(text);
    out += glued ? text : ` ${text}`;
  }
  return out;
}

/** How the text of the document is set, as far as it tells of its spaces. */
export interface Setting {
  readonly justified: boolean;
  /** Where the lines of the page start and end, in points from its left. */
  readonly left: number | undefined;
  readonly right: number | undefined;
}

/** What stands right after the text before it, and right before that after. */
const CLOSING = /^[)\]}.,:;!?…»”’%]/;

const OPENING = /[([{«„‘/\-–—]$/;

/** Units, and Russian words, as they stand after a number. */
const UNIT =
  /^(?:[мгтслчВАНК]|кг|мг|мм|см|км|мс|мл|шт|кА|мА|кВ|мВ|кН|Вт|кВт|МВт|Ом|кОм|Гц|кГц|МГц|ГГц|Па|кПа|МПа|Дж|кДж|КБ|МБ|ГБ|кБ|[VWKN]|kg|mg|mm|cm|km|ms|ml|kV|kW|kN|Hz|kHz|MHz|GHz|kB|MB|GB|[а-яё]{3,})(?![\p{L}\p{N}])/u;

/**
 * Whether a space was printed between two pieces that follow one another, as
 * far as where they stand tells: a line that breaks between them hides it,
 * and in justified text the spaces inside the first are wider or narrower
 * than its width says.
 */
export function isApart(
  before: PrintedText | undefined,
  next: PrintedText | undefined,
  { justified, left, right }: Setting,
): boolean {
  if (before?.k !== "t" || next?.k !== "t") return false;
  const [text, after] = [before.s ?? "", next.s ?? ""];
  if (/\s$/.test(text) || /^\s/.test(after)) return true;
  if (OPENING.test(text) || CLOSING.test(after)) return false;
  const size = next.z ?? 11;
  // Pieces of a line are told at its top or at its baseline
  const sameLine =
    before.page === next.page &&
    next.x >= before.x &&
    Math.abs(next.y - before.y) <= size * 0.9;
  // Where that is not known: `100 kg` and `text (note)` are written apart,
  // but `2nd` and `5a` are not
  const likely = /^[([]/.test(after) || (/\d$/.test(text) && UNIT.test(after));
  const at = (edge: number | undefined) =>
    edge !== undefined && Math.abs(next.x - edge) < 1;
  if (!sameLine) return likely || at(left);
  // The line breaks before the text of `next`
  if (justified && at(right)) return true;
  if (justified && /\S\s+\S/.test(text)) return likely;
  return next.x - before.x - (before.w ?? 0) > size * 0.1;
}

/** Text of printed pieces, with a space where one is seen between two. */
export function joinPlaced(pieces: readonly PrintedText[]): string {
  let out = "";
  let last: PrintedText | undefined;
  for (const piece of pieces) {
    const text = (piece.s ?? "").trim();
    if (text === "") continue;
    const gap =
      last && piece.x >= last.x
        ? piece.x - last.x - (last.w ?? 0)
        : Number.POSITIVE_INFINITY;
    out += last && gap > (piece.z ?? 0) * 0.1 ? ` ${text}` : text;
    last = piece;
  }
  return out;
}
