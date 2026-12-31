/** The markers of enums where no layout tells them. */
import { roman } from "../roman.js";
import type { PrintedEnum } from "../state.js";

const COUNTERS: Readonly<Record<string, (number: number) => string>> = {
  "1": String,
  a: letters,
  A: (number) => letters(number).toUpperCase(),
  i: roman,
  I: (number) => roman(number).toUpperCase(),
};

/** The symbols Typst counts by besides `COUNTERS`. */
const OTHERS = /[①⓵αΑաԱא一壹あいアイㄱ가١أ۱१༡১ক*]/gu;

/**
 * Whether the markers of an enum inside items numbered `parents` are known:
 * a function that is given all the numbers, or a pattern with a symbol of
 * another script, is told only as for a list that is not nested.
 */
export function knowsMarkers(
  { pattern, full }: PrintedEnum,
  parents: readonly number[],
): boolean {
  if (parents.length === 0) return true;
  if (pattern === undefined) return !full;
  const others = pattern.match(OTHERS)?.length ?? 0;
  return others === 0 || (others === 1 && !full && !/[1aAiI]/.test(pattern));
}

/**
 * The markers Typst prints for the items of an enum inside items numbered
 * `parents`. A pattern numbers a nested list by its next symbol, or, in
 * full, by the numbers of all the items around it: Typst keeps these to
 * itself, so a probe cannot ask for them.
 */
export function markersOf(
  { markers, pattern, numbers = [], full }: PrintedEnum,
  parents: readonly number[],
): readonly string[] {
  if (pattern === undefined || pattern.search(OTHERS) >= 0) return markers;
  const parts = pattern.split(/([1aAiI])/);
  // Text and symbols take turns, with text at both ends
  const suffix = parts.pop();
  const pieces = Array.from({ length: parts.length / 2 }, (_, index) => ({
    before: parts[index * 2]!,
    symbol: parts[index * 2 + 1]!,
  }));
  const last = pieces.at(-1);
  if (!last || suffix === undefined || numbers.some((number) => number < 1))
    return markers;
  const count = (level: number, number: number) =>
    COUNTERS[(pieces[level] ?? last).symbol]!(number);
  return numbers.map((number) =>
    full
      ? [...parents, number]
          .map((each, level) => {
            const before = pieces[level]?.before ?? (last.before || suffix);
            return before + count(level, each);
          })
          .join("") + suffix
      : pieces[0]!.before + count(parents.length, number) + suffix,
  );
}

/** a to z, then aa, ab, ... */
function letters(number: number): string {
  let out = "";
  for (let rest = number; rest > 0; rest = Math.floor((rest - 1) / 26))
    out = String.fromCharCode(97 + ((rest - 1) % 26)) + out;
  return out;
}
