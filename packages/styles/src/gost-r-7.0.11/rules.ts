/**
 * The rules of ГОСТ Р 7.0.11-2011 «Диссертация и автореферат диссертации.
 * Структура и правила оформления», for a dissertation in the form of a
 * manuscript, as data. Clause numbers in the comments are the standard's, or
 * those of ГОСТ Р 2.105-2019, which it sends to for figures, tables and
 * formulas; «silent» marks what both leave open. The rest is as in ГОСТ 7.32.
 */
import { GOST_7_32 } from "../gost-7.32/rules.js";
import type { Guide } from "../shared/guide.js";
import { a4, PAGE_NUMBER, TEXT } from "../shared/look.js";
import { PATTERNS } from "../shared/parts.js";

const OUTLINE_TITLE = "Оглавление";
const SOURCES_TITLE = "Список литературы";

/** Three intervals (5.3.5), each as high as the letters are. */
const HEADING_SPACE = 3 * TEXT.size;

export const GOST_R_7_0_11: Guide = {
  ...GOST_7_32,
  style: {
    // The text by 5.3.6, of 12 to 14 pt: 14 is common. Its indent of five
    // characters (5.3.7) is that of ГОСТ 7.32. Silent on the font
    ...GOST_7_32.style,
    // 5.3.7
    page: a4(20, 10, 20, 25),
    // 5.3.5; 5.3.4 starts chapters on a new page. Silent on bold
    headings: [1, 2, 3, 4, 5, 6].map((level) => ({
      ...TEXT,
      level,
      weight: 700,
      hyphenate: false,
      align: "center" as const,
      indent: 0,
      above: level === 1 ? 0 : HEADING_SPACE,
      below: HEADING_SPACE,
      ...(level === 1 ? { startsPage: true } : {}),
    })),
  },
  // In the middle of the top margin (5.3.8), from the second page on
  furniture: { header: { rest: PAGE_NUMBER } },

  // Those that section 4 names; the contents list them all (5.2.1)
  parts: [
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
      pattern: PATTERNS.abbreviations,
      title: "Список сокращений и условных обозначений",
      listed: true,
      // 5.4 has the meaning at the right; silent on what parts the two
      termSeparator: " – ",
    },
    {
      name: "terms",
      pattern: PATTERNS.terms,
      title: "Словарь терминов",
      listed: true,
      // 5.5.3
      termSeparator: ": ",
    },
    {
      name: "sources",
      pattern: PATTERNS.sources,
      title: SOURCES_TITLE,
      listed: true,
    },
    {
      // 5.7.1. One list of figures and another of tables keep their names
      name: "illustrations",
      pattern:
        /^(список|перечень)\s+(иллюстративного\s+материала|иллюстраций|рисунков|таблиц)(\s+и\s+(рисунков|таблиц))?$/i,
      listed: true,
    },
  ],
  headings: {
    // Silent: as the author writes them
    capitals: "none",
    // Silent: as many as in ГОСТ 7.32
    numberedLevels: 4,
    solid: false,
    sharedSpace: true,
  },
  // Silent on the depth: as in ГОСТ 7.32
  outline: { title: OUTLINE_TITLE, depth: 3 },
  sources: SOURCES_TITLE,
  // 2.105, 6.3.4 and 6.3.5
  appendices: { ...GOST_7_32.appendices, title: "Приложение" },

  // 5.3.9 to 5.3.11 leave the choice: within chapters is common
  numberedByChapter: true,
  // Silent on the indent of «где» (2.105, 6.10.1): the margin is common
  flushExplanations: true,
  // Captions are those of ГОСТ 7.32 by 6.8.1 and 6.9.4 of 2.105, which asks
  // for a dash where there are no data (6.8.19)
  tables: { ...GOST_7_32.tables, emptyCell: "–" },
};
