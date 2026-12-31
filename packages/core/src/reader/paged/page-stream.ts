/** The text of the pages in the order the text probes record it. */
import type { TypstLayoutStart } from "@flukxr/typst-api";
import type { PrintedText } from "../raw.js";
import { endsBroken, rightOf, sameLine } from "./lines.js";
import type { Building, Open, PagedRun } from "./tree.js";
import { countsIn } from "../printed/furniture.js";
import { romanValue } from "../roman.js";

/** Elements that repeat text of the document, which is read from them whole. */
export const REPEATS = new Set(["outline", "bibliography"]);

/**
 * Elements whose text the probes leave out of the stream, between `skip`
 * and `/skip`: what they print repeats or formats text of its own.
 */
const SKIPPED = new Set(["outline", "bibliography", "ref", "cite"]);

/** Elements whose text the content tree does not hold as text. */
export const UNPRINTED = new Set(["equation"]);

/**
 * The printed text of one page as the probes record it (`PrintedText`):
 * runs as `t`, each line of text in the flow as `ln`, and marks where
 * headings, captions and skipped elements begin.
 */
export class PageStream {
  private readonly out: PrintedText[] = [];
  /** The last run in the flow, to tell where a line starts. */
  private lastRun: PagedRun | undefined;
  /** The record of the line being laid out, and its largest type. */
  private line: { index: number; size: number } | undefined;
  /** The table or grid cell the last run is in. */
  private cell: Building | undefined;
  /** Where the marks of footnotes stand in `out`, with their text. */
  private readonly marks: {
    readonly at: number;
    readonly text: string;
    readonly id: string;
  }[] = [];
  /** Which records of `out` hold each footnote's text at the page's foot. */
  private readonly notes = new Map<Building, number[]>();
  /** Where each element at the top of the flow starts: a column's edge. */
  private readonly edges: number[] = [];

  constructor(
    private readonly page: number,
    private readonly width: number,
  ) {}

  start(item: TypstLayoutStart, stack: readonly Open[]): void {
    if (stack.some((open) => open.artifact)) return;
    if (stack.length === 0 && item.elem !== "artifact") this.edges.push(item.x);
    if (item.elem === "heading") this.mark("heading", item);
    else if (SKIPPED.has(item.elem)) this.mark("skip", item);
    else if (item.elem === "caption") this.mark("caption", item);
  }

  end(open: Open): void {
    if (open.artifact) return;
    const mark = SKIPPED.has(open.elem) ? "skip" : open.elem;
    if (mark === "skip" || mark === "caption")
      this.out.push({ k: `/${mark}`, page: this.page, x: 0, y: 0 });
  }

  text(
    item: {
      readonly text: string;
      readonly x: number;
      readonly y: number;
      readonly w: number;
      readonly size: number;
      readonly weight: number;
      readonly style: string;
      readonly fill: string;
    },
    stack: readonly Open[],
  ): void {
    const furniture = stack.find((open) => open.artifact)?.furniture;
    if (stack.some((open) => open.artifact) && furniture === undefined) return;
    if (stack.some((open) => UNPRINTED.has(open.elem))) return;
    const piece: PrintedText = {
      k: "t",
      s: item.text,
      w: item.w,
      wt: item.weight,
      it: item.style !== "normal",
      z: item.size,
      fill: item.fill.startsWith("#") ? item.fill.toLowerCase() : null,
      page: this.page,
      x: item.x,
      y: item.y,
      ...(furniture !== undefined ? { art: furniture } : {}),
    };
    if (furniture === undefined) {
      const run: PagedRun = {
        text: item.text,
        page: this.page,
        x: item.x,
        y: item.y,
        width: item.w,
        size: item.size,
      };
      const last = this.lastRun;
      // Text of one cell set half a line off that of the next, as where one
      // is on two lines and centred, is not on its line
      const cell = [...stack].reverse().find((open) => open.elem === "cell");
      const level = last && Math.abs(last.y - run.y) < 0.5;
      if (
        !last ||
        !sameLine(last, run) ||
        run.x < last.x ||
        (cell?.into !== this.cell && !level)
      ) {
        this.line = { index: this.out.length, size: run.size };
        this.out.push({
          k: "ln",
          page: this.page,
          x: item.x,
          y: item.y,
          l: item.x,
          r: item.x + item.w,
          ...(endsBroken(item.text) ? { br: true } : {}),
        });
      } else if (this.line) {
        const record = this.out[this.line.index]!;
        const r = Math.max(record.r ?? 0, item.x + item.w);
        // The line's baseline is its body text's, not that of smaller type
        // beside it or raised above it
        const larger = run.size > this.line.size;
        this.out[this.line.index] = {
          ...record,
          r,
          ...(larger ? { y: item.y } : {}),
          ...(endsBroken(item.text) ? { br: true } : {}),
        };
        if (larger) this.line.size = run.size;
      }
      this.lastRun = run;
      this.cell = cell?.into;
      const note = stack.find((open) => open.element?.role === "Note")?.element;
      if (note)
        this.notes.set(note, [
          ...(this.notes.get(note) ?? []),
          this.out.length,
        ]);
      const mark = stack.find((open) => open.elem === "footnote");
      if (mark && !note)
        this.marks.push({
          at: this.out.length,
          text: item.text.trim(),
          id: mark.id,
        });
    }
    this.out.push(piece);
  }

  /**
   * The page's records. A line's `x` is the edge of its column, where the
   * probes' line numbers would stand, rather than where its text starts.
   */
  finish(): PrintedText[] {
    const furniture = new Map<string, PrintedText[]>();
    for (const piece of this.out)
      if (piece.art !== undefined)
        furniture.set(piece.art, [...(furniture.get(piece.art) ?? []), piece]);
    const aligns = new Map(
      [...furniture].map(([kind, line]) => [kind, alignOf(line, this.width)]),
    );
    // Elements a little right of a column's edge are inset in that column,
    // as in a block with inset; a column is a quarter of the page or more
    const columns: number[] = [];
    for (const x of [...this.edges].sort((a, b) => a - b))
      if (columns.length === 0 || x - columns.at(-1)! > this.width / 4)
        columns.push(x);
    return this.withNotesInPlace().map((piece) => {
      if (piece.k === "ln") {
        let edge = columns[0];
        for (const x of columns) if (x <= piece.x + 0.5) edge = x;
        return edge === undefined ? piece : { ...piece, x: edge };
      }
      const al = piece.art !== undefined && aligns.get(piece.art);
      return al ? { ...piece, al } : piece;
    });
  }

  /**
   * The records with the text of each footnote in place of its mark, where
   * the content tree holds it and the probes record it, rather than at the
   * foot of the page, and without its number. A note whose mark is on
   * another page stays there.
   */
  private withNotesInPlace(): PrintedText[] {
    const moved = new Map<number, number[]>();
    const marks = [...this.marks];
    const away: number[] = [];
    for (const records of this.notes.values()) {
      const text = this.out[records[0]!]!.s?.trim();
      const found = marks.findIndex((mark) => mark.text === text);
      if (found < 0) continue;
      const [mark] = marks.splice(found, 1);
      away.push(...records);
      moved.set(mark!.at, records.slice(1));
    }
    // A show rule may print the text of the note in place of its mark
    const words = new Set(
      marks
        .filter(({ text }) => /\p{L}{2}(?!.*\d)/u.test(text))
        .map(({ id }) => id),
    );
    const left = new Set([
      ...away,
      ...this.marks.filter(({ id }) => !words.has(id)).map(({ at }) => at),
    ]);
    return this.out.flatMap((piece, index) => [
      ...(moved.get(index) ?? []).map((record) => this.out[record]!),
      ...(left.has(index) ? [] : [piece]),
    ]);
  }

  private mark(k: string, item: TypstLayoutStart): void {
    const { position, kind } = item.fields;
    this.out.push({
      k,
      page: this.page,
      x: item.x,
      y: item.y,
      ...(typeof position === "string" ? { a: position } : {}),
      ...(typeof kind === "string" ? { of: kind } : {}),
    });
  }
}

/** How a header or footer is aligned on a page `width` wide. */
function alignOf(pieces: readonly PrintedText[], width: number): string {
  const left = Math.min(...pieces.map((piece) => piece.x));
  const right = Math.max(
    ...pieces.map((piece) =>
      rightOf({
        text: piece.s ?? "",
        page: piece.page,
        x: piece.x,
        y: piece.y,
        width: piece.w ?? 0,
        size: piece.z ?? 0,
      }),
    ),
  );
  // A line across the page, as one `h(1fr)` spreads, is set from the start
  if (left > width / 2) return "right";
  if (left > width / 4 && Math.abs((left + right) / 2 - width / 2) < 3)
    return "center";
  return "start";
}

/**
 * The page counter's value on each page, as `n` of its records: the page's
 * place offset by what the numbers in most headers and footers agree on. One
 * page alone tells it only by a line that is nothing but a number.
 */
export function numberPages(texts: PrintedText[]): void {
  const lines = new Map<string, { page: number; text: string }>();
  for (const { art, page, s = "" } of texts) {
    if (art !== "header" && art !== "footer") continue;
    const key = `${art} ${page}`;
    const text = `${lines.get(key)?.text ?? ""} ${s.replace(/\u2060/g, "")}`;
    lines.set(key, { page, text });
  }
  const offsets = new Map<number, { pages: Set<number>; alone: boolean }>();
  for (const { page, text } of lines.values())
    for (const count of countsIn(text)) {
      const value = /\d/.test(count)
        ? Number(count)
        : romanValue(count.toLowerCase());
      if (value === undefined) continue;
      const alone = text.replace(/\s/g, "") === count;
      const entry = offsets.get(value - page);
      if (entry) {
        entry.pages.add(page);
        entry.alone ||= alone;
      } else offsets.set(value - page, { pages: new Set([page]), alone });
    }
  const [best] = [...offsets]
    .filter(([, { pages, alone }]) => pages.size > 1 || alone)
    .sort(
      ([a, one], [b, other]) =>
        other.pages.size - one.pages.size ||
        Number(other.alone) - Number(one.alone) ||
        Math.abs(a) - Math.abs(b),
    );
  const offset = best?.[0] ?? 0;
  texts.forEach((piece, index) => {
    texts[index] = { ...piece, n: piece.page + offset };
  });
}
