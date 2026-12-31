/** Headers and footers. */
import type {
  Furniture,
  FurnitureLine,
  Inline,
  PageNumber,
} from "../../ir/types.js";
import type { PrintedText } from "../raw.js";
import { roman } from "../roman.js";
import { ALIGNMENTS } from "../style.js";
import {
  marksIn,
  runningLevels,
  withRunning,
  type PageHeading,
} from "./running-headings.js";
import { joinPieces } from "./text.js";

/** The headers or the footers of a document. */
export interface PrintedFurniture {
  readonly furniture?: Furniture;
  /** What pages after the first print that `furniture` does not have. */
  readonly others: readonly string[];
  /** Whether a page's number in it is not that of its place in the document. */
  readonly recounted: boolean;
}

/** A header or footer as one page prints it. */
interface Line {
  readonly page: number;
  /** Its text, with a mark in place of the heading the page is under. */
  readonly text: string;
  /** Its text as printed. */
  readonly printed: string;
  /** Value of the page counter. */
  readonly n: number | undefined;
  readonly align: FurnitureLine["align"];
  readonly counts: readonly Count[];
  /** The text with its numbers left out: lines written alike share it. */
  readonly shape: string;
}

/** A number in a line, in digits or as a Roman numeral. */
interface Count {
  readonly text: string;
  readonly at: number;
  /** Whether Typst printed it on its own, as it does a counter. */
  readonly alone: boolean;
}

/** What a number of a line is: the page's, or how many pages there are. */
type Fields = ReadonlyMap<number, "page" | "total">;

const COUNT =
  /\d+|(?<![\p{L}\p{N}])(?:[ivxlcdm]+|[IVXLCDM]+)(?![\p{L}\p{N}])/gu;

/** What stands between a page's number and how many there are. */
const BETWEEN = /^(?:[^\p{L}\p{N}]+| \p{Ll}{1,3} )$/u;

/** The numbers in `text`, in digits or as Roman numerals. */
export function countsIn(text: string): string[] {
  return text.match(COUNT) ?? [];
}

/**
 * A header or footer: what most pages but the first print, and the first
 * page's own when it differs. The page number, the number of pages and the
 * heading the page is under become fields, so Word finds them itself.
 */
export function furnitureOf(
  pages: ReadonlyMap<number, readonly PrintedText[]>,
  headings: readonly PageHeading[] = [],
): PrintedFurniture {
  if (pages.size === 0) return { others: [], recounted: false };
  const pieced = [...pages].map(([page, pieces]) => ({
    page,
    pieces: pieces.map(asPrinted),
  }));
  const levels = runningLevels(
    pieced.map(({ page, pieces }) => ({ page, text: joinPieces(pieces) })),
    headings,
  );
  const printed = pieced.map(({ page, pieces }) =>
    lineOf(page, pieces, headings, levels),
  );
  const last = printed.reduce((a, b) => (b.page > a.page ? b : a));
  const alike = new Map<string, Line[]>();
  for (const line of printed)
    alike.set(line.shape, [...(alike.get(line.shape) ?? []), line]);
  const lines = new Map<number, FurnitureLine>();
  let recounted = false;
  for (const group of alike.values()) {
    const fields = fieldsOf(group, last.n);
    for (const line of group) {
      const content = contentOf(line, fields);
      lines.set(line.page, {
        content,
        ...(line.align ? { align: line.align } : {}),
      });
      recounted ||=
        line.n !== line.page &&
        content.some((inline) => inline.type === "page-number");
    }
  }

  const empty: FurnitureLine = { content: [] };
  const counts = new Map<string, { line: FurnitureLine; count: number }>();
  for (let page = 2; page <= last.page; page++) {
    const line = lines.get(page) ?? empty;
    const key = JSON.stringify(line);
    const entry = counts.get(key);
    if (entry) entry.count++;
    else counts.set(key, { line, count: 1 });
  }
  let rest: FurnitureLine | undefined;
  for (const { line, count } of counts.values())
    if (!rest || count > (counts.get(JSON.stringify(rest))?.count ?? 0))
      rest = line;
  const isRest = (line: FurnitureLine) =>
    rest !== undefined && JSON.stringify(line) === JSON.stringify(rest);
  const first = lines.get(1) ?? empty;
  return {
    furniture: {
      ...(rest && rest.content.length > 0 ? { rest } : {}),
      ...(!isRest(first) ? { first } : {}),
    },
    others: printed.flatMap(({ page, printed }) =>
      page === 1 || printed === "" || isRest(lines.get(page)!) ? [] : [printed],
    ),
    recounted,
  };
}

/** A text in the letters it is printed in. */
function asPrinted(piece: PrintedText): PrintedText {
  const { s = "", up, lo } = piece;
  if (up) return { ...piece, s: s.toLocaleUpperCase() };
  return lo ? { ...piece, s: s.toLocaleLowerCase() } : piece;
}

function lineOf(
  page: number,
  pieces: readonly PrintedText[],
  headings: readonly PageHeading[],
  levels: readonly number[],
): Line {
  const printed = joinPieces(pieces);
  const { text, placeOf } = withRunning(page, printed, headings, levels);
  const alone = new Set<number>();
  pieces.forEach(({ s = "" }, index) => {
    const own = s.trim();
    if (own !== "" && countsIn(own)[0] === own)
      alone.add(
        placeOf(joinPieces(pieces.slice(0, index + 1)).length - own.length),
      );
  });
  return {
    page,
    text,
    printed,
    n: pieces[0]?.n,
    align: ALIGNMENTS.find((item) => item === pieces[0]?.al),
    counts: [...text.matchAll(COUNT)].map((match) => ({
      text: match[0],
      at: match.index,
      alone: alone.has(match.index),
    })),
    shape: text.replace(COUNT, (count) =>
      /\d/.test(count) ? "\u0000" : "\u0001",
    ),
  };
}

/** The page number `text` is where the page counter is `n`. */
function pageNumberOf(
  text: string,
  n: number | undefined,
): PageNumber | undefined {
  if (n === undefined) return undefined;
  if (text === String(n)) return { type: "page-number" };
  const numeral = roman(n);
  if (text === numeral) return { type: "page-number", numerals: "i" };
  if (text === numeral.toUpperCase())
    return { type: "page-number", numerals: "I" };
  return undefined;
}

/**
 * Which numbers of lines written alike follow the page counter from page to
 * page. A number of a line no other page has is the page's where it was
 * printed alone or nothing else is written, as in `— 1 —`. The number after
 * the page's is how many there are where it is that of the last page.
 */
function fieldsOf(lines: readonly Line[], last: number | undefined): Fields {
  const fields = new Map<number, "page" | "total">();
  const { counts, shape } = lines[0]!;
  const isTotal = (index: number) =>
    fields.get(index - 1) === "page" &&
    lines.every(({ text, counts }) => {
      const [before, count] = [counts[index - 1]!, counts[index]!];
      const between = text.slice(before.at + before.text.length, count.at);
      return count.text === String(last) && BETWEEN.test(between);
    });
  const isPage = (index: number) => {
    const follow = lines.filter(({ counts, n }) =>
      pageNumberOf(counts[index]!.text, n),
    );
    if (new Set(follow.map(({ n }) => n)).size > 1)
      return follow.length * 2 > lines.length;
    return (
      follow.length === lines.length &&
      (!/\p{L}/u.test(shape) ||
        follow.every(({ counts }) => counts[index]!.alone))
    );
  };
  for (const index of counts.keys())
    if (isTotal(index)) fields.set(index, "total");
    else if (isPage(index)) fields.set(index, "page");
  return fields;
}

function contentOf({ text, counts, n }: Line, fields: Fields): Inline[] {
  const content: Inline[] = [];
  let from = 0;
  counts.forEach((count, index) => {
    const field =
      fields.get(index) === "total"
        ? ({ type: "page-number", total: true } as const)
        : fields.has(index) && pageNumberOf(count.text, n);
    if (!field) return;
    if (count.at > from) content.push(...marksIn(text.slice(from, count.at)));
    content.push(field);
    from = count.at + count.text.length;
  });
  if (from < text.length) content.push(...marksIn(text.slice(from)));
  return content;
}
