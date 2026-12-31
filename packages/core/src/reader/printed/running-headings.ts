/** The heading a page is under, in its header or footer. */
import type { Inline, RunningHeading } from "../../ir/types.js";

/** A heading, by the page it starts on. */
export interface PageHeading {
  readonly page: number;
  readonly level: number;
  readonly text: string;
  readonly number?: string;
}

/**
 * A mark for each kind of `RunningHeading`: characters that no text has, and
 * so few that they tell the level of a heading up to the eighth.
 */
const FIRST_MARK = 0xfdd0;
const DEEPEST = 8;
const NUMBER = 8;
const UPPER = 16;
const MARK = /([\uFDD0-\uFDEF])/u;

/** Quotation marks printed in place of those a heading is written with. */
const plain = (text: string): string =>
  text.replace(/[“”„«»]/gu, '"').replace(/[‘’‚]/gu, "'");

const isWord = (char: string | undefined): boolean =>
  char !== undefined && /[\p{L}\p{N}]/u.test(char);

interface Found {
  readonly heading: PageHeading;
  readonly at: number;
  readonly length: number;
  readonly upper: boolean;
}

/** The heading of `level` a page is under, where a line on it holds one. */
function headingIn(
  page: number,
  text: string,
  headings: readonly PageHeading[],
  level: number,
): Found | undefined {
  const own = headings.filter((heading) => heading.level === level);
  const on = own.filter((heading) => heading.page === page);
  // A header is laid out before the headings below it: it may tell the last
  // one before the page
  const before = own.filter((heading) => heading.page < page).at(-1);
  const line = plain(text);
  for (const heading of [on[0], on.at(-1), before]) {
    if (!heading || heading.text.length < 2) continue;
    const written = plain(heading.text);
    for (const upper of [false, true]) {
      const wanted = upper ? written.toLocaleUpperCase() : written;
      const at = line.indexOf(wanted);
      if (at >= 0 && !isWord(line[at - 1]) && !isWord(line[at + wanted.length]))
        return { heading, at, length: wanted.length, upper };
    }
  }
  return undefined;
}

/** Share of the lines that hold a heading of a level for it to be running. */
const SHARE = 1 / 3;

/**
 * The levels whose headings the lines change with: the pages under two of
 * them or more each print their own.
 */
export function runningLevels(
  lines: readonly { readonly page: number; readonly text: string }[],
  headings: readonly PageHeading[],
): number[] {
  const written = lines.filter(({ page, text }) => page > 1 && text !== "");
  const levels = [...new Set(headings.map(({ level }) => level))]
    .sort((a, b) => a - b)
    .filter((level) => {
      if (level > DEEPEST) return false;
      const found = written.flatMap(
        ({ page, text }) =>
          headingIn(page, text, headings, level)?.heading.text ?? [],
      );
      return new Set(found).size >= 2 && found.length >= written.length * SHARE;
    });
  // How many lines there are with these replaced, but for the numbers in them
  const kindsOf = (levels: readonly number[]): number =>
    new Set(
      written.map(({ page, text }) =>
        withRunning(page, text, headings, levels).text.replace(/\d+/g, "0"),
      ),
    ).size;
  // One that names some headings on every page stays as many lines
  return levels.reduce((left, level) => {
    const others = left.filter((other) => other !== level);
    return kindsOf(left) < kindsOf(others) ? left : others;
  }, levels);
}

/**
 * The text of a line with a mark in place of each running heading and its
 * number, and where a place in the text is then.
 */
export function withRunning(
  page: number,
  text: string,
  headings: readonly PageHeading[],
  levels: readonly number[],
): { readonly text: string; readonly placeOf: (at: number) => number } {
  const spans: { from: number; to: number; mark: string }[] = [];
  const add = (from: number, to: number, code: number): void => {
    if (spans.every((span) => to <= span.from || from >= span.to))
      spans.push({ from, to, mark: String.fromCharCode(FIRST_MARK + code) });
  };
  for (const level of levels) {
    const found = headingIn(page, text, headings, level);
    if (!found) continue;
    const { heading, at, length, upper } = found;
    add(at, at + length, level - 1 + (upper ? UPPER : 0));
    const number = heading.number?.replace(/[^\p{L}\p{N}]+$/u, "");
    if (!number) continue;
    const before = text.slice(0, at).replace(/[^\p{L}\p{N}]+$/u, "");
    const from = before.length - number.length;
    if (!before.endsWith(number) || isWord(before[from - 1])) continue;
    // What stands after the number is a part of it where it is written so
    const whole = text.startsWith(heading.number!, from);
    const end = from + (whole ? heading.number! : number).length;
    add(from, end, level - 1 + NUMBER);
  }
  spans.sort((a, b) => a.from - b.from);
  let out = "";
  let end = 0;
  for (const { from, to, mark } of spans) {
    out += text.slice(end, from) + mark;
    end = to;
  }
  return {
    text: out + text.slice(end),
    placeOf: (at) =>
      spans.some(({ from, to }) => at >= from && at < to)
        ? -1
        : spans
            .filter(({ to }) => to <= at)
            .reduce((place, { from, to }) => place - (to - from - 1), at),
  };
}

/** Text with the marks in it as what they stand for. */
export function marksIn(text: string): Inline[] {
  return text
    .split(MARK)
    .filter((part) => part !== "")
    .map((part): Inline => {
      if (!MARK.test(part)) return { type: "text", text: part };
      const code = part.charCodeAt(0) - FIRST_MARK;
      const running: RunningHeading = {
        type: "running-heading",
        level: (code % NUMBER) + 1,
        ...(code & NUMBER ? { number: true } : {}),
        ...(code & UPPER ? { upper: true } : {}),
      };
      return running;
    });
}
