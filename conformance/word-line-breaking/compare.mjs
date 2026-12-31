/**
 * How rules for the end of a justified line agree with what Word chose.
 * Run: node conformance/word-line-breaking/compare.mjs
 */
import { readFileSync } from "node:fs";

const HYPHEN_COST = 10420;

const NAMES = [
  "wide",
  "narrow",
  "threshold",
  "english-times",
  "english-calibri",
  "english-georgia",
  "english-arial",
];

/** The letters of the longest part that `fits`, by how far it runs past the edge. */
const longest = (one, fits) =>
  [
    ...one.parts.map(({ letters, width }) => [letters, width]),
    [one.word.length, one.wordWidth],
  ].reduce(
    (taken, [letters, width]) =>
      fits(width - one.remaining) ? letters : taken,
    0,
  );

/** The rule of docs/reference/word-line-breaking.md. */
function cheapest(one, space) {
  if (one.wordWidth <= one.remaining) return one.word.length;
  const blank = one.spaces * space;
  const cost = (rest, blank, hyphen) => {
    if (-rest > blank / 4) return undefined; // shrinks no further
    const ratio =
      rest === 0
        ? 0
        : blank <= 0
          ? Infinity
          : rest > 0
            ? rest / (blank / 2)
            : -rest / (blank / 4);
    return (10 + 100 * ratio ** 3) ** 2 + (hyphen ? HYPHEN_COST : 0);
  };
  const last = one.spaces > 0 ? space : 0; // hangs past the end of the line
  const choices = [
    [0, cost(one.remaining + last, blank - last, false) ?? Infinity],
    [one.word.length, cost(one.remaining - one.wordWidth, blank, false)],
    ...one.parts.map(({ letters, width }) => [
      letters,
      cost(one.remaining - width, blank, true),
    ]),
  ].filter(([, price]) => price !== undefined);
  return choices.reduce((best, next) => (next[1] <= best[1] ? next : best))[0];
}

const rules = {
  "no shrinking, longest part": (one) => longest(one, (over) => over <= 0),
  "shrink ≤ 20 %, longest part": (one, space) =>
    longest(one, (over) => over <= 0.2 * one.spaces * space),
  "shrink ≤ 25 %, longest part": (one, space) =>
    longest(one, (over) => over <= 0.25 * one.spaces * space),
  "shrink ≤ 25 % and ≤ 0.3337 + 0.215/n of the word": (one, space) =>
    longest(
      one,
      (over) =>
        over <= 0 ||
        (one.spaces > 0 &&
          over <=
            Math.min(
              0.25 * one.spaces * space,
              (0.3337 + 0.215 / one.spaces) * (over + one.remaining + space),
            )),
    ),
  "cost of the line": cheapest,
};

for (const name of NAMES) {
  const { spaceWidth, cases } = JSON.parse(
    readFileSync(new URL(`${name}.json`, import.meta.url), "utf8"),
  );
  console.log(`\n${name}.json, ${cases.length} lines`);
  for (const [rule, letters] of Object.entries(rules)) {
    const same = cases.filter(
      (one) => letters(one, spaceWidth) === one.chosen.letters,
    ).length;
    const share = ((100 * same) / cases.length).toFixed(2);
    console.log(`  ${rule.padEnd(50)} ${String(same).padStart(5)}  ${share} %`);
  }
}
