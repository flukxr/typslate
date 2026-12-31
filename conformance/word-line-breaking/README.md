# Where Word ends a line: recorded choices

27,414 lines of justified text with the place where Word for Windows ended
them, for testing a layout engine. The rule they agree with is described in
[How Word ends a line](../../docs/reference/word-line-breaking.md).

| File                     |  Lines | Contents                                                                                          |
| ------------------------ | -----: | ------------------------------------------------------------------------------------------------- |
| `wide.json`              |  7,500 | random words and widths, 5–20 spaces before the word                                              |
| `narrow.json`            |  4,000 | the same in narrow columns, 0–4 spaces                                                            |
| `threshold.json`         |  5,914 | eight words, widths a tenth of a point apart around the point where a hyphen pays off             |
| `english-*.json`         | 10,000 | the same in English, 2,500 lines each in Times New Roman, Calibri, Georgia and Arial, 0–18 spaces |
| `known-differences.json` |      6 | lines where the model of typslate differs from Word                                               |
| `documents/`             |        | the DOCX files, and the PDF Word made of each                                                     |
| `compare.mjs`            |        | a reference implementation of the rule and of simpler ones                                        |

Conditions: Word 2024, 16.0.20625; compatibility mode 15; automatic
hyphenation; justified; no kerning. The first three sets were recorded on 24
December 2026, in Russian, in Times New Roman 14 pt. The cost of a hyphen in
the rule was fitted partly on them. The English ones were recorded on 31
December 2026, after the rule was settled, and nothing was fitted on them.

## Format

Lengths are in points. Every paragraph holds the text `before + word + after`,
and a case is about its opening line.

```ts
interface Recording {
  format: 1;
  unit: "pt";
  word: {
    product: string;
    version: string;
    /** When Word laid the documents out. */
    date: string;
    compatibilityMode: 15;
  };
  alignment: "justified";
  hyphenation: "automatic";
  language: string;
  font: string;
  size: number;
  spaceWidth: number;
  hyphenWidth: number;
  /** What follows the word in every paragraph. */
  after: string;
  /** The width of each character used, from the font, without hinting. */
  advances: Record<string, number>;
  /**
   * Where `parts` comes from: recorded from Word, or worked out with the
   * hyphenation patterns of this repository.
   */
  partsFrom: "word" | "patterns";
  /** The documents, each with the id of the case it starts at. */
  documents: { file: string; startsAt: string }[];
  cases: Case[];
}

interface Case {
  id: string;
  /** The text in front of the word, with the space that ends it. */
  before: string;
  word: string;
  lineWidth: number;
  /** Spaces in `before`. */
  spaces: number;
  /**
   * From the end of `before` to the edge of the line. Negative when the space
   * that ends `before` already hangs past the edge.
   */
  remaining: number;
  wordWidth: number;
  /** The parts of the word that can end the line, with their hyphen. */
  parts: { letters: number; width: number }[];
  /** What Word did. */
  chosen: {
    /**
     * Letters of the word on the line: 0 when it moved on whole, all of them
     * when it stayed whole.
     */
    letters: number;
    /** Whether the line ends with a hyphen. */
    hyphen: boolean;
  };
}
```

`letters` between 0 and the length of the word with `hyphen: false` is a word
wider than its line, broken between letters.

## Testing an engine

Either lay out the documents and compare the opening line of each paragraph, or
feed the widths of a case to the code that ends lines. The documents name the
font and do not hold it; a font with the same widths, such as Liberation Serif,
does as well.

```sh
node conformance/word-line-breaking/compare.mjs
```

prints how several rules agree with the recordings. In this repository
`test/conformance.test.mjs` runs the layout model itself over every case. It
fails when a line differs that `known-differences.json` does not list, and when
a listed one no longer differs.

## Licence

[MIT](LICENSE), unlike the rest of typslate: use the recordings and
`compare.mjs` in any engine.
