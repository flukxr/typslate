/** The document as Word would lay it out, line by line next to Typst's. */
import type { DocumentLayout } from "@typslate/core";
import { strToU8, zipSync } from "fflate";
import { bodyBlocks, type BodyBlock } from "../body.js";
import { readDocx, type Block } from "../model/document.ts";
import type { Library, OutLine } from "../model/index.ts";
import { paginate } from "../model/pages.ts";
import {
  commonWords,
  normal,
  PICTURE,
  printedWords,
  type Columns,
  type PrintedWord,
} from "./words.js";

const DOCUMENT = "word/document.xml";

export interface View {
  readonly xml: string;
  /** The blocks of the body: their places in the XML, and as laid out. */
  readonly spans: readonly BodyBlock[];
  readonly blocks: readonly Block[];
  readonly lines: readonly OutLine[];
  readonly twoColumns: boolean;
  /** The lines of each block, by their numbers. */
  readonly linesOf: ReadonlyMap<number, readonly number[]>;
  /** For each line, the words of Typst's that are on it. */
  readonly words: readonly (readonly PrintedWord[])[];
  /** The word of Typst's each line starts with, where that is known. */
  readonly firstWords: ReadonlyMap<number, PrintedWord>;
  /** For each line, a word that stands where the line should. */
  readonly goals: readonly (PrintedWord | undefined)[];
  /** How alike the pages are, up to 1: each word counts by its distance. */
  readonly likeness: number;
  /** The share of Typst's words the document has. */
  readonly matched: number;
}

/** A part of the document the text runs through: a page, or a column of it. */
export const areaOf = (
  place: { readonly page: number; readonly column: number },
  { twoColumns }: Pick<View, "twoColumns">,
) => place.page * 2 + (twoColumns ? place.column : 0);

export const pageOfArea = (area: number) => area >> 1;

export const hasPicture = (xml: string) => /<w:drawing\b|<w:pict\b/.test(xml);

/** Farther away, in points, a word counts as out of place. */
const REACH = 30;

export class Viewer {
  #printed: readonly PrintedWord[] | undefined;
  #matches: { key: string; pairs: [number, number][] } | undefined;

  /** `parts` are the XML files of the document; the model reads no others. */
  constructor(
    readonly parts: Readonly<Record<string, string>>,
    readonly pages: DocumentLayout["pages"],
    readonly fonts: Library,
    readonly hyphenate: (word: string, language: string) => number[],
    readonly columns: Columns | undefined,
  ) {}

  /** Typst's words, in the columns the document was last seen in. */
  get printed(): readonly PrintedWord[] {
    if (!this.#printed) throw new Error("the document was not laid out yet");
    return this.#printed;
  }

  /** To be called when the document is set in other columns than before. */
  forget(): void {
    this.#printed = undefined;
    this.#matches = undefined;
  }

  look(xml: string): View {
    const files = Object.fromEntries(
      Object.entries({ ...this.parts, [DOCUMENT]: xml }).map(([name, part]) => [
        name,
        strToU8(part),
      ]),
    );
    const doc = readDocx(zipSync(files, { level: 0 }), this.fonts);
    const lines = paginate(doc, {
      fonts: this.fonts,
      settings: doc.settings,
      hyphenate: this.hyphenate,
    });
    const twoColumns =
      doc.section.columns.length === 2 || /<w:cols\b[^>]*w:num="2"/.test(xml);
    this.#printed ??= printedWords(
      this.pages,
      twoColumns ? (this.columns ?? { gap: 0, titleEnd: 0 }) : undefined,
    );
    const spans = bodyBlocks(xml);
    const linesOf = new Map<number, number[]>();
    lines.forEach(({ block }, line) => {
      const own = linesOf.get(block);
      if (own) own.push(line);
      else linesOf.set(block, [line]);
    });
    return {
      xml,
      spans,
      blocks: doc.blocks,
      lines,
      twoColumns,
      linesOf,
      ...this.#compare(wordsOf(xml, spans, lines, linesOf), lines, twoColumns),
    };
  }

  #compare(
    own: readonly { text: string; line: number }[],
    lines: readonly OutLine[],
    twoColumns: boolean,
  ) {
    const printed = this.printed;
    const texts = own.map(({ text }) => text);
    const key = texts.join(" ");
    if (this.#matches?.key !== key)
      this.#matches = {
        key,
        pairs: commonWords(
          texts,
          printed.map(({ text }) => text),
        ),
      };
    const { pairs } = this.#matches;
    const words: PrintedWord[][] = lines.map(() => []);
    const firstWords = new Map<number, PrintedWord>();
    let likeness = 0;
    for (const [a, b] of pairs) {
      const { line } = own[a]!;
      const word = printed[b]!;
      words[line]!.push(word);
      if (own[a - 1]?.line !== line) firstWords.set(line, word);
      const at = lines[line]!;
      if (areaOf(at, { twoColumns }) !== areaOf(word, { twoColumns })) continue;
      const away = Math.abs(at.baseline - word.baseline);
      if (away < REACH) likeness += 1 - away / (2 * REACH);
    }
    const total = Math.max(printed.length, 1);
    return {
      words,
      firstWords,
      goals: words.map(goalOf),
      likeness: likeness / total,
      matched: pairs.length / total,
    };
  }
}

/** The words of the lines; a paragraph with a picture alone is one. */
function wordsOf(
  xml: string,
  spans: readonly BodyBlock[],
  lines: readonly OutLine[],
  linesOf: ReadonlyMap<number, readonly number[]>,
) {
  return lines.flatMap(({ block, text }, line) => {
    const span = spans[block];
    if (
      span?.kind === "p" &&
      linesOf.get(block)![0] === line &&
      !normal(text) &&
      hasPicture(xml.slice(span.start, span.end))
    )
      return [{ text: PICTURE, line }];
    return text.split(/\s+/).flatMap((word) => {
      const own = normal(word);
      return own ? [{ text: own, line }] : [];
    });
  });
}

/** The first of a line's words that most of its first three stand beside. */
function goalOf(words: readonly PrintedWord[]): PrintedWord | undefined {
  const first = words.slice(0, 3);
  const beside = first.map(
    (a) =>
      first.filter(
        (b) => b.page === a.page && Math.abs(b.baseline - a.baseline) < 0.6,
      ).length,
  );
  return first[beside.indexOf(Math.max(...beside))];
}

/** The document with some blocks changed, each by its own function. */
export function withBlocks(
  { xml, spans }: Pick<View, "xml" | "spans">,
  changes: ReadonlyMap<number, (block: string) => string>,
): string {
  let out = "";
  let at = 0;
  for (const [index, change] of [...changes].sort(([a], [b]) => a - b)) {
    const { start, end } = spans[index]!;
    out += xml.slice(at, start) + change(xml.slice(start, end));
    at = end;
  }
  return out + xml.slice(at);
}
