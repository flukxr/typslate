/** The model of Word against what Word did: `conformance/word-line-breaking`. */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { strFromU8, unzipSync } from "fflate";

const folder = new URL("../conformance/word-line-breaking/", import.meta.url);
const read = (name) => JSON.parse(readFileSync(new URL(name, folder), "utf8"));
const { breakLines } =
  await import("../packages/word-layout/dist/model/lines.js");
const { fromPt } = await import("../packages/word-layout/dist/model/units.js");

const NAMES = [
  "wide",
  "narrow",
  "threshold",
  "english-times",
  "english-calibri",
  "english-georgia",
  "english-arial",
];

const differences = read("known-differences.json").differences;

/** Where the model ends the first line of a case, in the terms of `chosen`. */
function modelChoice(set, { before, word, lineWidth, parts }) {
  const run = { lang: set.language, eastLang: "en-US" };
  const pieces = [...(before + word + set.after)].map((ch) => ({
    kind: ch === " " ? "space" : "char",
    ch,
    width: fromPt(set.advances[ch]),
    run,
  }));
  const width = fromPt(lineWidth);
  const [line] = breakLines(pieces, {
    first: width,
    rest: width,
    firstStart: 0,
    restStart: 0,
    justified: true,
    squeezes: true,
    kinsoku: true,
    wordWrap: true,
    tabs: [],
    defaultTab: 720,
    tabLimit: width,
    toParts: (twips) => fromPt(twips / 20),
    markStays: false,
    hyphens: {
      points: (text) => (text === word ? parts.map((p) => p.letters) : []),
      limit: 0,
      caps: true,
      zone: 0,
    },
    hyphenWidth: () => fromPt(set.hyphenWidth),
  });
  const letters = line.pieces.length - before.length;
  return letters > 0 && letters < word.length
    ? { letters, hyphen: line.hyphen }
    : { letters: Math.min(Math.max(letters, 0), word.length), hyphen: false };
}

for (const name of NAMES) {
  const set = read(`${name}.json`);

  test(`the model ends the lines of ${name}.json where Word does`, () => {
    const found = {};
    for (const one of set.cases) {
      const model = modelChoice(set, one);
      if (
        model.letters !== one.chosen.letters ||
        model.hyphen !== one.chosen.hyphen
      )
        found[one.id] = { word: one.chosen, model };
    }
    const known = Object.fromEntries(
      differences
        .filter(({ id }) => id.startsWith(`${name}-`))
        .map(({ id, word, model }) => [id, { word, model }]),
    );
    assert.deepEqual(found, known);
  });

  test(`${name}.json holds what its documents do`, () => {
    const paragraphs = set.documents.flatMap(({ file, startsAt }) => {
      assert.ok(existsSync(new URL(file.replace(/docx$/, "pdf"), folder)));
      const parts = unzipSync(readFileSync(new URL(file, folder)));
      const xml = strFromU8(parts["word/document.xml"]);
      return [...xml.matchAll(/<w:p>(.*?)<\/w:p>/g)].map(([, inside], at) => ({
        text: [...inside.matchAll(/<w:t[^>]*>([^<]*)/g)]
          .map((found) => found[1])
          .join(""),
        width: (9906 - Number(/w:right="(-?\d+)"/.exec(inside)[1])) / 20,
        startsAt: at === 0 ? startsAt : undefined,
      }));
    });
    assert.equal(paragraphs.length, set.cases.length);
    const advance = (text) =>
      [...text].reduce((sum, ch) => sum + set.advances[ch], 0);
    const near = (a, b, id) => assert.ok(Math.abs(a - b) < 1e-9, id);
    set.cases.forEach((one, at) => {
      const { text, width, startsAt } = paragraphs[at];
      assert.equal(one.before + one.word + set.after, text, one.id);
      assert.equal(one.lineWidth, width, one.id);
      if (startsAt) assert.equal(one.id, startsAt);
      assert.equal(one.spaces, one.before.split(" ").length - 1, one.id);
      near(one.remaining, one.lineWidth - advance(one.before), one.id);
      near(one.wordWidth, advance(one.word), one.id);
      for (const { letters, width: part } of one.parts)
        near(
          part,
          advance(one.word.slice(0, letters)) + set.hyphenWidth,
          one.id,
        );
    });
  });
}
