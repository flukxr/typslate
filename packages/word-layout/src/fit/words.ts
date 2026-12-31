/** The words of the pages Typst printed, and those of a text they match. */
import type { DocumentLayout } from "@typslate/core";

/** A picture stands among the words as one of its own. */
export const PICTURE = "\u0001picture";

/** Smaller pictures, in points, are marks in the text. */
const LEAST_PICTURE = 12;

export interface PrintedWord {
  /** Without punctuation and in small letters; see `normal`. */
  readonly text: string;
  readonly index: number;
  readonly page: number;
  readonly column: number;
  /** In points from the top left corner of the page. */
  readonly x: number;
  readonly baseline: number;
  readonly size: number;
  /** Whether it is the first word on its line. */
  readonly startsLine: boolean;
  /** Whether it ends in a hyphen, its own or one Typst added. */
  readonly hyphenated: boolean;
}

/** Two columns of text on a page. */
export interface Columns {
  /** Between them, in points. */
  readonly gap: number;
  /** Where the lines over both end on the first page; 0 where none are. */
  readonly titleEnd: number;
}

/** A word in the form two texts are compared in. */
export const normal = (text: string) =>
  text
    .normalize("NFKC")
    .replace(/[^\p{L}\p{N}]+/gu, "")
    .toLowerCase();

/** The words of the pages in the order Typst laid them out. */
export function printedWords(
  pages: DocumentLayout["pages"],
  columns: Columns | undefined,
): PrintedWord[] {
  const out: PrintedWord[] = [];
  pages.forEach(({ width, items }, index) => {
    const page = index + 1;
    const columnOf = (x: number, y: number) =>
      columns && x > width / 2 - 8 && !(page === 1 && y <= columns.titleEnd + 1)
        ? 1
        : 0;
    const add = (
      word: Pick<PrintedWord, "text" | "x" | "baseline" | "size">,
      column: number,
      ends: boolean,
    ) => {
      const last = out.at(-1);
      out.push({
        ...word,
        index: out.length,
        page,
        column,
        hyphenated: ends,
        startsLine:
          !last ||
          last.page !== page ||
          last.column !== column ||
          word.baseline - last.baseline > word.size * 0.6 ||
          word.x < last.x - 20,
      });
    };
    let open:
      { text: string; x: number; baseline: number; size: number } | undefined;
    let end: { x: number; y: number } | undefined;
    const close = () => {
      const text = open && normal(open.text);
      if (open && text)
        add(
          { ...open, text },
          columnOf(open.x, open.baseline),
          /[-\u00ad\u2010]$/.test(open.text),
        );
      open = undefined;
    };
    for (const item of items) {
      if (item.t === "image") {
        close();
        end = undefined;
        if (item.w <= LEAST_PICTURE || item.h <= LEAST_PICTURE) continue;
        add(
          {
            text: PICTURE,
            x: item.x,
            baseline: item.y + item.h,
            size: item.h,
          },
          columns && item.x > width / 2 - 8 ? 1 : 0,
          false,
        );
        continue;
      }
      if (item.t !== "text") continue;
      // A word may be set in several pieces, each where the last one ended
      const joined =
        end &&
        Math.abs(end.y - item.y) <= item.size * 0.5 &&
        Math.abs(end.x - item.x) <= item.size * 0.12;
      if (!joined) close();
      const letter = item.w / Math.max(item.text.length, 1);
      let at = 0;
      for (const part of item.text.split(/(\s+)/)) {
        if (part === "") continue;
        if (/^\s/.test(part)) close();
        else {
          open ??= {
            text: "",
            x: item.x + at * letter,
            baseline: item.y,
            size: item.size,
          };
          open.text += part;
        }
        at += part.length;
      }
      end = { x: item.x + item.w, y: item.y };
    }
    close();
  });
  return out;
}

/**
 * The longest sequence of words two texts have in common, as pairs of
 * places in them (the algorithm of Myers).
 */
export function commonWords(
  a: readonly string[],
  b: readonly string[],
): [number, number][] {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start])
    start += 1;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA -= 1;
    endB -= 1;
  }
  const pairs: [number, number][] = [];
  for (let at = 0; at < start; at += 1) pairs.push([at, at]);
  for (const [x, y] of differing(
    a.slice(start, endA),
    b.slice(start, endB),
  ).reverse())
    pairs.push([start + x, start + y]);
  for (let at = endA; at < a.length; at += 1)
    pairs.push([at, endB + at - endA]);
  return pairs;
}

/** The pairs from the last to the first. */
function differing(
  a: readonly string[],
  b: readonly string[],
): [number, number][] {
  if (a.length === 0 || b.length === 0) return [];
  const most = a.length + b.length;
  // How far along `a` each diagonal is reached; one array a step, of the
  // diagonals the step can come to
  const reached = new Int32Array(2 * most + 2);
  const steps: Int32Array[] = [];
  search: for (let step = 0; step <= most; step += 1) {
    steps.push(reached.slice(most - step, most + step + 2));
    for (let diagonal = -step; diagonal <= step; diagonal += 2) {
      const at = most + diagonal;
      let x =
        diagonal === -step ||
        (diagonal !== step && reached[at - 1]! < reached[at + 1]!)
          ? reached[at + 1]!
          : reached[at - 1]! + 1;
      while (
        x < a.length &&
        x - diagonal < b.length &&
        a[x] === b[x - diagonal]
      )
        x += 1;
      reached[at] = x;
      if (x >= a.length && x - diagonal >= b.length) break search;
    }
  }
  const pairs: [number, number][] = [];
  let x = a.length;
  let y = b.length;
  for (let step = steps.length - 1; step > 0; step -= 1) {
    const before = (diagonal: number) => steps[step]![diagonal + step] ?? 0;
    const diagonal = x - y;
    const from =
      diagonal === -step ||
      (diagonal !== step && before(diagonal - 1) < before(diagonal + 1))
        ? diagonal + 1
        : diagonal - 1;
    const fromX = before(from);
    while (x > fromX && y > fromX - from && a[x - 1] === b[y - 1])
      pairs.push([--x, --y]);
    x = fromX;
    y = fromX - from;
  }
  while (x > 0 && y > 0 && a[x - 1] === b[y - 1]) pairs.push([--x, --y]);
  return pairs;
}
