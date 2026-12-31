/**
 * The rules of the guide, as data: a university's guide of 2023 to bachelor
 * theses in Software Engineering. Section numbers in the comments are the
 * guide's.
 */
import type { Guide } from "../shared/guide.js";
import { a4, BODY, CODE, INDENT, mm, SMALL, TEXT } from "../shared/look.js";
import { PATTERNS } from "../shared/parts.js";
import { WORDS } from "../shared/words.js";

/** Long entries wrap further in, their page number on the last line. */
const ENTRY = {
  ...TEXT,
  hanging: INDENT / 2,
  right: mm(10),
  hyphenate: false,
};

/** Letters of appendices, in order (§3.5). */
const LETTERS = [..."АБВГДЕЖИКЛМНПРСТУФХЦШЭЮЯ"];

const OUTLINE_TITLE = "ОГЛАВЛЕНИЕ";
const SOURCES_TITLE = "СПИСОК ИСТОЧНИКОВ";

export const VKR: Guide = {
  // Table 3.1 and §3.1–3.3
  style: {
    page: a4(20, 10, 20, 30),
    body: BODY,
    headings: [1, 2, 3, 4, 5, 6].map((level) => ({
      ...TEXT,
      level,
      weight: 700,
      align: "center" as const,
      hyphenate: false,
      indent: 0,
      ...(level === 1
        ? { above: 0, below: 20, startsPage: true }
        : { above: 12, below: 8 }),
    })),
    code: CODE,
    footnotes: SMALL,
    captions: {
      ...SMALL,
      align: "center",
      hyphenate: false,
      aboveBody: 6,
      keepWithBody: true,
    },
    tables: { ...SMALL, header: { align: "center", hyphenate: false } },
    lists: { indent: INDENT },
    outline: [
      { ...ENTRY, indent: 0 },
      { ...ENTRY, indent: INDENT },
    ],
    plainLinks: true,
  },
  // At the bottom on the right, from the page after the assignment on
  furniture: {
    footer: { rest: { content: [{ type: "page-number" }], align: "right" } },
  },

  // 12 pt at single spacing
  blankLine: {
    type: "spacing",
    size: 13.8,
    line: { size: SMALL.size, lineSpacing: 1 },
  },
  // App. А
  titlePage: { size: 12, numbersFollow: false },

  // Which of them the table of contents lists: app. Г
  parts: [
    { name: "assignment", pattern: /^задание(\s|$)/i, listed: false },
    {
      name: "abstract",
      pattern: /^(аннотация|abstract)$/i,
      listed: false,
      // An empty line of the text, between «АННОТАЦИЯ» and «ABSTRACT»
      sharesSheet: {
        type: "spacing",
        size: 24.15,
        line: { size: TEXT.size, lineSpacing: 1.5 },
      },
    },
    {
      name: "outline",
      pattern: PATTERNS.outline,
      title: OUTLINE_TITLE,
      listed: false,
    },
    { name: "introduction", pattern: PATTERNS.introduction, listed: true },
    { name: "conclusion", pattern: PATTERNS.conclusion, listed: true },
    {
      name: "terms",
      pattern:
        /^(перечень|список)\s+(условных|сокращений|обозначений|принятых|терминов)/i,
      title: "ПЕРЕЧЕНЬ УСЛОВНЫХ ОБОЗНАЧЕНИЙ, СИМВОЛОВ, ЕДИНИЦ И ТЕРМИНОВ",
      listed: true,
      keepsFlush: true,
    },
    {
      name: "sources",
      pattern: PATTERNS.sources,
      title: SOURCES_TITLE,
      listed: true,
    },
  ],
  // Numbered to `1.1.1` (§3.1)
  headings: { capitals: "all", numberedLevels: 3, solid: true },
  // Chapters and their sections (app. Г)
  outline: { title: OUTLINE_TITLE, depth: 2 },
  sources: SOURCES_TITLE,
  appendices: {
    title: "ПРИЛОЖЕНИЕ",
    letters: LETTERS,
    align: "right",
    separator: " – ",
  },

  numberedByChapter: true,
  // §3.2
  soleUnnumbered: ["image", "table", "formula"],
  flushExplanations: true,
  kinds: {
    image: {
      caption: "Рисунок",
      reference: WORDS.image,
      captionPosition: "bottom",
      captionAlign: "center",
    },
    table: {
      caption: "Таблица",
      reference: WORDS.table,
      captionPosition: "top",
      captionAlign: "center",
    },
    raw: {
      caption: "Листинг",
      reference: WORDS.raw,
      captionPosition: "bottom",
      captionAlign: "center",
    },
  },
  captionSeparator: " – ",
  tables: { wide: false, emptyCell: "–" },
  marker: "-",
  itemLetters: LETTERS.map((letter) => letter.toLowerCase()),
  // Half a page (§3.3)
  listingLines: 26,
};
