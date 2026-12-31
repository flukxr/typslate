import { AlignmentType, LevelFormat, LevelSuffix } from "docx";
import type { ListStyle } from "@typslate/core";
import { twips } from "./style.js";

/** A numbering format of Word that counts as Typst printed a list. */
export interface WordNumbering {
  readonly format: (typeof LevelFormat)[keyof typeof LevelFormat];
  /** Text around the number, such as `(` and `)`. */
  readonly prefix: string;
  readonly suffix: string;
  readonly start: number;
}

/**
 * The numbering of Word that prints exactly `markers`, the markers Typst
 * printed for a list's items, if there is one: digits, letters or Roman
 * numerals, counted up from the first, with the same text around them.
 * Anything else, such as Cyrillic letters in another order than Word's, or
 * `1.1.` of a nested list numbered in full, has none, and the markers are
 * written as text.
 */
export function wordNumberingOf(
  markers: readonly string[],
): WordNumbering | undefined {
  if (markers.length === 0) return undefined;
  const prefix = common(
    markers,
    (marker) => marker.match(/^[^\p{L}\p{N}]*/u)![0],
  );
  const suffix = common(
    markers,
    (marker) => marker.match(/[^\p{L}\p{N}]*$/u)![0],
  );
  if (`${prefix}${suffix}`.includes("%")) return undefined;
  const counts = markers.map((marker) =>
    marker.slice(prefix.length, marker.length - suffix.length),
  );
  // A single letter counts as a letter, except `i`, which starts Roman
  // numerals; the counts that follow tell the two apart
  const counters = /^[iI]$/.test(counts[0]!)
    ? COUNTERS
    : [...COUNTERS].sort((a, b) => Number(isRoman(a)) - Number(isRoman(b)));
  for (const counter of counters) {
    const start = counter.parse(counts[0]!);
    if (start === undefined || start < 1) continue;
    if (counts.every((count, index) => counter.print(start + index) === count))
      return { format: counter.format, prefix, suffix, start };
  }
  return undefined;
}

/** The numbering of Word that puts `marker` before each item of a list. */
export function bulletNumberingOf(marker: string): WordNumbering | undefined {
  if (!marker.trim() || marker.includes("%")) return undefined;
  return { format: LevelFormat.BULLET, prefix: marker, suffix: "", start: 1 };
}

/** What `part` takes from every marker, when it takes the same. */
function common(
  markers: readonly string[],
  part: (marker: string) => string,
): string {
  const first = part(markers[0]!);
  return markers.every((marker) => part(marker) === first) ? first : "";
}

interface Counter {
  readonly format: WordNumbering["format"];
  /** The number a count stands for, if it is one of this counter's. */
  parse(count: string): number | undefined;
  /** How Word prints a number. */
  print(number: number): string;
}

const LETTERS = "abcdefghijklmnopqrstuvwxyz";

/** Word's Russian letters, as it prints them: without ё, й, ъ and ь. */
const RUSSIAN = "абвгдежзиклмнопрстуфхцчшщыэюя";

/** Word's letters: a to z, then aa, bb, ... */
function letter(number: number): string {
  const repeat = Math.ceil(number / LETTERS.length);
  return LETTERS[(number - 1) % LETTERS.length]!.repeat(repeat);
}

const ROMAN: readonly [number, string][] = [
  [1000, "m"],
  [900, "cm"],
  [500, "d"],
  [400, "cd"],
  [100, "c"],
  [90, "xc"],
  [50, "l"],
  [40, "xl"],
  [10, "x"],
  [9, "ix"],
  [5, "v"],
  [4, "iv"],
  [1, "i"],
];

function roman(number: number): string {
  let out = "";
  for (const [value, digits] of ROMAN)
    while (number >= value) {
      out += digits;
      number -= value;
    }
  return out;
}

/** The number up to 3999 a lower-case Roman numeral stands for. */
function fromRoman(count: string): number | undefined {
  for (let number = 1; number < 4000; number++)
    if (roman(number) === count) return number;
  return undefined;
}

/** The number a Russian letter stands for, if Word counts by it. */
const russianOf = (count: string) =>
  count.length === 1 && RUSSIAN.includes(count)
    ? RUSSIAN.indexOf(count) + 1
    : undefined;

const isRoman = (counter: Counter) =>
  counter.format === LevelFormat.LOWER_ROMAN ||
  counter.format === LevelFormat.UPPER_ROMAN;

const COUNTERS: readonly Counter[] = [
  {
    format: LevelFormat.DECIMAL,
    parse: (count) => (/^\d+$/.test(count) ? Number(count) : undefined),
    print: String,
  },
  {
    format: LevelFormat.LOWER_ROMAN,
    parse: (count) =>
      /^[ivxlcdm]+$/.test(count) ? fromRoman(count) : undefined,
    print: roman,
  },
  {
    format: LevelFormat.UPPER_ROMAN,
    parse: (count) =>
      /^[IVXLCDM]+$/.test(count) ? fromRoman(count.toLowerCase()) : undefined,
    print: (number) => roman(number).toUpperCase(),
  },
  {
    format: LevelFormat.LOWER_LETTER,
    parse: (count) =>
      /^[a-z]$/.test(count) ? LETTERS.indexOf(count) + 1 : undefined,
    print: letter,
  },
  {
    format: LevelFormat.UPPER_LETTER,
    parse: (count) =>
      /^[A-Z]$/.test(count)
        ? LETTERS.indexOf(count.toLowerCase()) + 1
        : undefined,
    print: (number) => letter(number).toUpperCase(),
  },
  {
    format: LevelFormat.RUSSIAN_LOWER,
    parse: (count) => russianOf(count),
    print: (number) => RUSSIAN[number - 1] ?? "",
  },
  {
    format: LevelFormat.RUSSIAN_UPPER,
    parse: (count) =>
      count === count.toLocaleUpperCase("ru")
        ? russianOf(count.toLocaleLowerCase("ru"))
        : undefined,
    print: (number) => (RUSSIAN[number - 1] ?? "").toLocaleUpperCase("ru"),
  },
];

/**
 * How Word sets the items of a list nested `level` deep: hanging after their
 * marker, or as the document's list style has them.
 */
export function levelStyleOf(style: ListStyle | undefined, level: number) {
  return style
    ? {
        suffix: LevelSuffix.SPACE,
        style: {
          paragraph: {
            indent: { left: 0, firstLine: twips(style.indent * (level + 1)) },
          },
        },
      }
    : {
        style: {
          paragraph: { indent: { left: 720 * (level + 1), hanging: 360 } },
        },
      };
}

/** Where the markers and the text of a list's items start, in points. */
export interface ListPlace {
  readonly marker: number;
  readonly text: number;
}

/** The indents of a list's items: at `place`, or as `levelStyleOf` has them. */
export function indentOf(
  style: ListStyle | undefined,
  level: number,
  place: ListPlace | undefined,
) {
  return place
    ? {
        left: twips(place.text),
        hanging: twips(Math.max(place.text - place.marker, 0)),
      }
    : levelStyleOf(style, level).style.paragraph.indent;
}

/**
 * The numbering definitions the lists of a document use, one per format and
 * place, each of nine levels, with the indents of a list nested that deep.
 */
export class Numberings {
  readonly #references = new Map<
    string,
    { numbering: WordNumbering; place: ListPlace | undefined }
  >();

  constructor(private readonly style?: ListStyle) {}

  /** The reference of the definition that numbers as `numbering`. */
  referenceOf(numbering: WordNumbering, place?: ListPlace): string {
    const key = JSON.stringify([numbering, place]);
    const known = [...this.#references.keys()].indexOf(key);
    if (known >= 0) return `typslate-numbered-${known + 1}`;
    this.#references.set(key, { numbering, place });
    return `typslate-numbered-${this.#references.size}`;
  }

  get config() {
    return [...this.#references.values()].map(
      ({ numbering, place }, index) => ({
        reference: `typslate-numbered-${index + 1}`,
        levels: Array.from({ length: 9 }, (_, level) => ({
          level,
          format: numbering.format,
          text:
            numbering.format === LevelFormat.BULLET
              ? numbering.prefix
              : `${numbering.prefix}%${level + 1}${numbering.suffix}`,
          start: numbering.start,
          alignment: AlignmentType.LEFT,
          ...levelStyleOf(this.style, level),
          ...(place
            ? {
                style: {
                  paragraph: { indent: indentOf(this.style, level, place) },
                },
              }
            : {}),
        })),
      }),
    );
  }
}
