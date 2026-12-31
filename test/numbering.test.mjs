import assert from "node:assert/strict";
import test from "node:test";
import {
  bulletNumberingOf,
  wordNumberingOf,
} from "../packages/docx/dist/numbering.js";

const counted = (markers) => {
  const numbering = wordNumberingOf(markers);
  return (
    numbering && [
      numbering.format,
      numbering.prefix,
      numbering.suffix,
      numbering.start,
    ]
  );
};

test("Word counts the lists Typst numbers in digits, letters and Roman", () => {
  assert.deepEqual(counted(["1.", "2.", "3."]), ["decimal", "", ".", 1]);
  assert.deepEqual(counted(["(4)", "(5)"]), ["decimal", "(", ")", 4]);
  assert.deepEqual(counted(["a)", "b)"]), ["lowerLetter", "", ")", 1]);
  assert.deepEqual(counted(["C.", "D."]), ["upperLetter", "", ".", 3]);
  assert.deepEqual(counted(["i.", "ii.", "iii."]), ["lowerRoman", "", ".", 1]);
  assert.deepEqual(counted(["IV", "V"]), ["upperRoman", "", "", 4]);
  // One letter is a letter; `i` starts Roman numerals unless a letter follows
  assert.deepEqual(counted(["c."]), ["lowerLetter", "", ".", 3]);
  assert.deepEqual(counted(["i."]), ["lowerRoman", "", ".", 1]);
  assert.deepEqual(counted(["i.", "j."]), ["lowerLetter", "", ".", 9]);
  assert.deepEqual(counted([..."абвгдеж"].map((letter) => `${letter})`)), [
    "russianLower",
    "",
    ")",
    1,
  ]);
  assert.deepEqual(counted(["Б.", "В."]), ["russianUpper", "", ".", 2]);
});

test("markers Word cannot count as Typst printed them stay text", () => {
  // Word goes on with aa, bb; Typst with aa, ab
  const letters = Array.from({ length: 28 }, (_, index) =>
    index < 26
      ? `${String.fromCharCode(97 + index)}.`
      : `a${String.fromCharCode(97 + index - 26)}.`,
  );
  assert.deepEqual(counted(letters.slice(0, 26)), ["lowerLetter", "", ".", 1]);
  assert.equal(wordNumberingOf(letters), undefined);
  // Cyrillic letters without з, as standards have them: Word counts it
  assert.equal(
    wordNumberingOf([..."абвгдежи"].map((letter) => `${letter})`)),
    undefined,
  );
  // A nested list numbered in full, a gap, a marker of its own
  assert.equal(wordNumberingOf(["1.1.", "1.2."]), undefined);
  assert.equal(wordNumberingOf(["1.", "3."]), undefined);
  assert.equal(wordNumberingOf(["–", "–"]), undefined);
  assert.equal(wordNumberingOf(["1%", "2%"]), undefined);
  assert.equal(wordNumberingOf([]), undefined);
});

test("a bullet list's marker is the text of every level", () => {
  assert.deepEqual(bulletNumberingOf("–"), {
    format: "bullet",
    prefix: "–",
    suffix: "",
    start: 1,
  });
  // No marker, or one Word would read as a number, keeps Word's bullet
  assert.equal(bulletNumberingOf(""), undefined);
  assert.equal(bulletNumberingOf(" "), undefined);
  assert.equal(bulletNumberingOf("%"), undefined);
});
