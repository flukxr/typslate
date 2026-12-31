/** What the author calls things: parts, numbers, words of captions. */
import type { Block, Heading, Inline } from "@typslate/core";
import { mapText, textOf, unmarked } from "./inlines.js";
import type { Part } from "./guide.js";
import type { Thesis } from "./state.js";
import { CASES, type Word } from "./words.js";

export const partOf = (thesis: Thesis, heading: Heading): Part | undefined => {
  const text = headingText(heading);
  return heading.level === 1
    ? thesis.guide.parts.find(({ pattern }) => pattern.test(text))
    : undefined;
};

const headingText = (heading: Heading) =>
  textOf(heading.content).replace(/\s+/g, " ").trim().replace(/\.$/, "");

/** `Приложение А. Название`, with the letter and the name optional. */
export const APPENDIX =
  /^(?:Приложение|ПРИЛОЖЕНИЕ)(?:\s+(?:\p{Lu}|\d+))?(?:\s*[.:–—-]\s*|\s+|$)/u;

export const APPENDIX_ALONE =
  /^(?:Приложение|ПРИЛОЖЕНИЕ)(?:\s+(?:\p{Lu}|\d+))?\.?$/u;

export const APPENDIX_NUMBER = /^(?:приложение\s+)?\p{Lu}\.?$/iu;

/** A number such as `2`, `2.1` or `А.3`. */
const NUMBER = /(?:\p{L}\.)?\d+(?:\.\d+)*/gu;

/** What Typst prints for a reference: a word, if any, and a number. */
export const REFERENCE =
  /^(.*?)[\s\u00a0]*\(?((?:\p{L}\.)?\d+(?:\.\d+)*|\p{Lu})\.?\)?$/u;

/** The words Typst itself, or a template, puts in front of a number. */
export const SUPPLEMENT =
  /^(рис\.?|рисунок|табл\.?|таблица|листинг|раздел|глава|подраздел|уравнение|формула|приложение|fig\.?|figure|table|listing|section|chapter|equation|appendix)$/i;

/** A caption's word and number typed by hand. */
export const TYPED_CAPTION =
  /^(?:рисунок|рис\.|таблица|табл\.|листинг)\s+(?:\p{L}\.)?\d+(?:\.\d+)*\.?\s*(?:[–—-]\s*)?/iu;

export const CONTINUED = /^продолжение\s/i;

/** `ВКР – выпускная квалификационная работа`: a term and its meaning. */
export const TERM = /^[^–—:]{1,80}?(?:[\s\u00a0][–—-]|:)[\s\u00a0]/;

/** The word in the case the text before it asks for. */
export const wordFor = (word: Word | string, before: string) =>
  typeof word === "string"
    ? word
    : word[
        CASES.find(([pattern]) => pattern.test(before))?.[1] ?? "nominative"
      ];

export const optional = (number: string | undefined) =>
  number === undefined ? {} : { number };

export const upper = (inlines: readonly Inline[]) =>
  mapText(unmarked(inlines), (text) => text.toLocaleUpperCase("ru"));

export const lastNumber = (text: string) => text.match(NUMBER)?.at(-1);

/** A centred paragraph, which below «ПРИЛОЖЕНИЕ А» is its name. */
export const titleOf = (block: Block | undefined) =>
  block?.type === "paragraph" && block.align === "center" ? block : undefined;
