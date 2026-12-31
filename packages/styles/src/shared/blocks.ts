/** Blocks, each by its kind. */
import type { Block, Inline, List, Paragraph } from "@typslate/core";
import { plainLook, textOf, unmarked, withoutStart } from "./inlines.js";
import { picked } from "./designed.js";
import { formatFigure } from "./figures.js";
import { fitted, unplaced } from "./heights.js";
import { isSpace, type Of } from "./kinds.js";
import { lastNumber, optional, TERM, upper } from "./names.js";
import { renumbered } from "./references.js";
import { Thesis } from "./state.js";
import { formatCells, formatTable } from "./tables.js";
import { WORDS } from "./words.js";

// --------------------------------------------------------------- Blocks

/** A block of the text, with the space the guide sets around it. */
export function formatBlock(thesis: Thesis, block: Block): Block[] {
  const { guide } = thesis;
  const { blankLine } = guide;
  const titled = (title: readonly Inline[] | undefined) =>
    title
      ? {
          title:
            guide.headings.capitals === "none" ? unmarked(title) : upper(title),
        }
      : {};
  switch (block.type) {
    case "paragraph":
      return [
        formatParagraph(
          thesis,
          thesis.part?.name === "sources" ? sourceOf(block) : block,
        ),
      ];
    case "list":
      return [
        thesis.part?.name === "sources"
          ? formatSources(thesis, block)
          : formatList(thesis, block, 0),
      ];
    case "figure":
      return [blankLine, formatFigure(thesis, block), blankLine];
    case "math-block":
      return [blankLine, formatFormula(thesis, block), blankLine];
    case "code-block":
      return [blankLine, formatCode(thesis, block), blankLine];
    case "table":
      return block.borders === false
        ? [formatCells(thesis, block, (cell) => formatInner(thesis, cell))]
        : [blankLine, formatTable(thesis, block), blankLine];
    case "image":
      return [blankLine, fitted(thesis, block), blankLine];
    case "outline":
      // The contents of one appendix, under a title of its own
      if (block.list !== undefined)
        return [
          { type: "spacing", size: guide.style.headings[0]!.below },
          { ...block, ...titled(block.title) },
        ];
      return [
        block.figures
          ? { ...block, ...titled(block.title) }
          : {
              type: "outline",
              title: [{ type: "text", text: guide.outline.title }],
              ...(thesis.appendices > 0 ? titled(block.title) : {}),
              depth: guide.outline.depth,
            },
      ];
    case "bibliography":
      thesis.startSection(undefined);
      thesis.sourcesDone = true;
      return [
        {
          type: "bibliography",
          title: [{ type: "text", text: guide.sources }],
          entries: block.entries.map((entry, index) => ({
            prefix: `${index + 1}.`,
            content: plainLook(entry.content),
          })),
        },
      ];
    case "spacing":
      return [];
    default:
      return [unplaced(block)];
  }
}

/** Blocks inside a cell or a list item: no empty lines around them. */
export function formatInner(thesis: Thesis, block: Block): Block[] {
  return formatBlock(thesis, block).filter(
    (item) => item !== thesis.guide.blankLine,
  );
}

function formatParagraph(thesis: Thesis, block: Paragraph): Paragraph {
  const { keepsFlush, flush: atMargin, termSeparator } = thesis.part ?? {};
  const content =
    termSeparator === undefined
      ? plainLook(block.content)
      : separated(plainLook(block.content), termSeparator);
  const { align } = block;
  const aligned = align === "center" || align === "right" || align === "end";
  const previous = [...thesis.out].reverse().find((item) => !isSpace(item));
  // «где» below a formula may start at the margin, as may terms in their list
  thesis.explaining =
    previous?.type === "math-block"
      ? /^где[\s\u00a0:]/i.test(textOf(content))
      : previous?.type === "paragraph" &&
        thesis.explaining &&
        block.firstLineIndent === 0;
  const flush =
    aligned ||
    (thesis.explaining && thesis.guide.flushExplanations) ||
    (keepsFlush && block.firstLineIndent === 0) ||
    atMargin?.test(textOf(content)) ||
    (termSeparator !== undefined && TERM.test(textOf(content)));
  return {
    type: "paragraph",
    content,
    ...(aligned ? { align } : {}),
    ...(flush ? { firstLineIndent: 0 } : {}),
    ...picked(block, ["indentLeft", "keepLines", "keepWithNext"]),
    ...(block.quote ? picked(block, ["quote", "indentRight"]) : {}),
  };
}

/** An item of a list of terms, which Typst prints in bold with no mark after. */
function separated(content: Inline[], separator: string): Inline[] {
  const [term, ...meaning] = content;
  const text = textOf(meaning);
  if (term?.type !== "strong" || !/^[\s\u00a0]+[^\s–—:-]/.test(text))
    return content;
  return [
    ...term.content,
    { type: "text", text: separator },
    ...withoutStart(meaning, text.length - text.trimStart().length),
  ];
}

/** Hyphens; letters, and digits in lists inside those, where counted. */
function formatList(thesis: Thesis, list: List, counted: number): List {
  const { ordered, items } = list;
  const { itemLetters, marker } = thesis.guide;
  const letters = counted % 2 === 0 && items.length <= itemLetters.length;
  return {
    type: "list",
    ordered,
    ...(ordered
      ? {
          markers: items.map(
            (_, index) =>
              `${letters ? itemLetters[index]! : String(index + 1)})`,
          ),
        }
      : { marker }),
    items: items.map((item) =>
      item.flatMap((block): Block[] =>
        block.type === "list"
          ? [formatList(thesis, block, counted + (ordered ? 1 : 0))]
          : formatInner(thesis, block),
      ),
    ),
  };
}

/** A list of sources written by hand: `1.`, `2.`, in the order given. */
function formatSources(thesis: Thesis, list: List): List {
  return {
    type: "list",
    ordered: true,
    items: formatList(thesis, list, 0).items,
    markers: list.items.map((_, index) => `${index + 1}.`),
  };
}

export function formatCode(thesis: Thesis, block: Of<"code-block">): Block {
  const { listingLines = Infinity } = thesis.guide;
  const long = block.text.split("\n").length > listingLines;
  const inAppendix = thesis.appendices > 0;
  if (long && !inAppendix)
    thesis.journal?.note(
      "long-listing",
      "a listing longer than half a page belongs in an appendix",
      { sample: block.text },
    );
  return {
    type: "code-block",
    text: block.text,
    ...(block.lang !== undefined ? { lang: block.lang } : {}),
    ...(long && inAppendix ? { frame: false as const } : {}),
  };
}

function formatFormula(thesis: Thesis, block: Of<"math-block">): Block {
  const { math, label } = block;
  const numbered = thesis.isFormulaNumbered(block);
  const count = numbered ? thesis.count("formula") : undefined;
  const number = count === undefined ? undefined : `(${count})`;
  if (numbered)
    renumbered(
      thesis,
      "equation",
      lastNumber(block.number ?? ""),
      count,
      math.text,
    );
  thesis.target(label, { word: WORDS.formula, ...optional(number) });
  return {
    type: "math-block",
    math,
    ...optional(number),
    ...(label !== undefined ? { label } : {}),
  };
}

/** A source typed with a number of its own, `(4).` or `[4]`, as `4.`. */
function sourceOf(block: Paragraph): Paragraph {
  const typed = /^\s*[([]?(\d+)(?:[)\]]\.?|\.)[\s\u00a0]+/.exec(
    textOf(block.content),
  );
  if (!typed) return block;
  return {
    ...block,
    content: [
      { type: "text", text: `${typed[1]}. ` },
      ...withoutStart(block.content, typed[0].length),
    ],
  };
}
