/**
 * The rules of ГОСТ 7.32-2017 «Отчет о научно-исследовательской работе.
 * Структура и правила оформления», as data. Clause numbers in the comments
 * are the standard's; «silent» marks what it leaves open.
 */
import type { Guide } from "../shared/guide.js";
import {
  a4,
  BODY,
  CODE,
  INDENT,
  PAGE_NUMBER,
  SMALL,
  TEXT,
} from "../shared/look.js";
import { PATTERNS } from "../shared/parts.js";
import { WORDS } from "../shared/words.js";

/** Letters of appendices (6.17.4) and, in lower case, of list items (6.4.6). */
const LETTERS = [..."АБВГДЕЖИКЛМНПРСТУФХЦШЩЭЮЯ"];

const OUTLINE_TITLE = "СОДЕРЖАНИЕ";
const SOURCES_TITLE = "СПИСОК ИСПОЛЬЗОВАННЫХ ИСТОЧНИКОВ";

/** Average width of a character, by which 5.4.1 measures indents. */
const CHARACTER = TEXT.size / 2;

const ENTRY = { ...TEXT, align: "left" as const, hyphenate: false };

export const GOST_7_32: Guide = {
  style: {
    // 6.1.1
    page: a4(20, 15, 20, 30),
    // 6.1.1: Times New Roman of at least 12 pt, of which 14 is common, one and
    // a half lines apart, indented by 1.25 cm. Silent on justifying
    body: BODY,
    // Level 1 is set as the names of parts are, in the middle (6.2.1): the
    // headings of sections differ, see below. Bold 6.1.1, whole words 6.2.4.
    // Silent on space: half a line, so that two in a row stand a line apart
    headings: [1, 2, 3, 4, 5, 6].map((level) => ({
      ...TEXT,
      level,
      weight: 700,
      hyphenate: false,
      below: 12,
      // 6.2.1 and 6.2.3
      ...(level === 1
        ? { align: "center" as const, indent: 0, above: 0, startsPage: true }
        : { align: "left" as const, indent: INDENT, above: 12 }),
    })),
    // Silent on listings but for 6.1.1: no text under 12 pt
    code: CODE,
    // Single spacing and whole words: 6.5.8, 6.6.3
    captions: {
      ...TEXT,
      lineSpacing: 1,
      hyphenate: false,
      aboveBody: 6,
      keepWithBody: true,
    },
    // Smaller than the text by 6.6.7, columns named in the middle by 6.6.6
    tables: { ...SMALL, header: { align: "center", hyphenate: false } },
    // Silent on their size but for 6.1.1
    footnotes: SMALL,
    // 6.4.6
    lists: { indent: INDENT },
    // 5.4.1: two and four characters in, further lines below the first word
    // of the heading, after a number of one digit for each level
    outline: [
      { ...ENTRY, indent: 0, hanging: 1.5 * CHARACTER },
      { ...ENTRY, indent: 2 * CHARACTER, hanging: 3 * CHARACTER },
      { ...ENTRY, indent: 4 * CHARACTER, hanging: 4.5 * CHARACTER },
    ],
    plainLinks: true,
  },
  // 6.3.1
  furniture: { footer: { rest: PAGE_NUMBER } },

  // 6.8.1 asks for one around formulas; silent on figures and tables
  blankLine: {
    type: "spacing",
    size: 24.15,
    line: { size: TEXT.size, lineSpacing: TEXT.lineSpacing },
  },
  // 6.3.2
  titlePage: { size: TEXT.size, numbersFollow: true },

  // 6.2.1 has their names. The contents list those after them (5.4.1)
  parts: [
    {
      name: "performers",
      pattern: /^(список|перечень)\s+исполнителей$/i,
      title: "СПИСОК ИСПОЛНИТЕЛЕЙ",
      listed: false,
    },
    {
      name: "abstract",
      pattern: /^(реферат|аннотация|abstract)$/i,
      listed: false,
      // The key words, in capitals with commas between them (6.12.2)
      flush: /^[^\p{Ll}]*,[^\p{Ll}]*$/u,
    },
    {
      name: "outline",
      pattern: PATTERNS.outline,
      title: OUTLINE_TITLE,
      listed: false,
    },
    {
      name: "terms",
      pattern: PATTERNS.terms,
      title: "ТЕРМИНЫ И ОПРЕДЕЛЕНИЯ",
      listed: true,
      // 6.14
      termSeparator: " – ",
    },
    {
      name: "terms",
      pattern: PATTERNS.abbreviations,
      title: "ПЕРЕЧЕНЬ СОКРАЩЕНИЙ И ОБОЗНАЧЕНИЙ",
      listed: true,
      // 6.15
      termSeparator: " – ",
    },
    { name: "introduction", pattern: PATTERNS.introduction, listed: true },
    { name: "conclusion", pattern: PATTERNS.conclusion, listed: true },
    {
      name: "sources",
      pattern: PATTERNS.sources,
      title: SOURCES_TITLE,
      listed: true,
    },
  ],
  headings: {
    // 6.2.1
    capitals: "unnumbered",
    // 6.2.3
    chapter: { align: "left", indent: INDENT },
    // `4.2.1.1` (6.4.5)
    numberedLevels: 4,
    // Silent: as far apart as the text
    solid: false,
  },
  // Sections, subsections and those of their points that have names (5.4.1)
  outline: { title: OUTLINE_TITLE, depth: 3 },
  sources: SOURCES_TITLE,
  // 6.17.3; silent on what stands before the name in the contents
  appendices: {
    title: "ПРИЛОЖЕНИЕ",
    letters: LETTERS,
    align: "center",
    separator: " ",
  },

  // Through the work: 6.5.4, 6.6.4 and 6.8.3, which allow for sections too
  numberedByChapter: false,
  // The only one is number 1, by the same clauses
  soleUnnumbered: [],
  // 6.8.2
  flushExplanations: false,
  kinds: {
    // 6.5.7
    image: {
      caption: "Рисунок",
      reference: WORDS.image,
      captionPosition: "bottom",
      captionAlign: "center",
    },
    // 6.6.3
    table: {
      caption: "Таблица",
      reference: WORDS.table,
      captionPosition: "top",
      captionAlign: "left",
    },
    // Silent: named as a table is
    raw: {
      caption: "Листинг",
      reference: WORDS.raw,
      captionPosition: "top",
      captionAlign: "left",
    },
  },
  captionSeparator: " – ",
  // Their names stand at the left margin (6.6.3), so they start there too;
  // headings of rows at the left: 6.6.6. Silent on empty cells
  tables: { wide: true, rowHeadings: "left", emptyCell: "" },
  // 6.4.6
  marker: "–",
  itemLetters: LETTERS.map((letter) => letter.toLowerCase()),
};
