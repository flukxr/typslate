/** Headings of the parts, chapters and appendices. */
import type { Heading, Inline } from "@typslate/core";
import { textOf, unmarked, withoutStop } from "./inlines.js";
import { boldWidth } from "./metrics.js";
import { partOf, upper } from "./names.js";
import { Thesis } from "./state.js";
import { WORDS } from "./words.js";

export function formatHeading(
  thesis: Thesis,
  block: Heading,
  part = partOf(thesis, block),
) {
  const { level } = block;
  const text = withoutStop(unmarked(block.content));
  if (level === 1) {
    const sameSheet = thesis.part === part ? part?.sharesSheet : undefined;
    thesis.part = part;
    if (part?.name === "sources") thesis.sourcesDone = true;
    // Parts of a user manual, such as its introduction, leave the numbers
    // of the appendix they are in alone
    if (thesis.appendices === 0) {
      thesis.startSection(
        !part && thesis.isHeadingNumbered(block)
          ? String(++thesis.chapter)
          : undefined,
      );
    }
    const number = part || thesis.appendices > 0 ? undefined : thesis.prefix;
    const { capitals, chapter } = thesis.guide.headings;
    const title = part?.title
      ? [{ type: "text" as const, text: part.title }]
      : capitals === "all" ||
          (capitals === "unnumbered" && number === undefined)
        ? upper(text)
        : text;
    if (sameSheet) thesis.out.push(sameSheet);
    thesis.push(block, title, number, {
      listed: thesis.appendices === 0 && (part?.listed ?? true),
      style: {
        ...(number === undefined ? {} : chapter),
        ...(sameSheet ? { startsPage: false } : {}),
      },
    });
    return;
  }
  const numbered = thesis.isHeadingNumbered(block);
  thesis.sections.length = level - 1;
  for (let index = 0; index < level - 1; index++) thesis.sections[index] ??= 0;
  // As in Typst, a heading without a number takes none from the next
  if (numbered) thesis.sections[level - 2]!++;
  const number =
    thesis.prefix !== undefined &&
    level <= thesis.guide.headings.numberedLevels &&
    numbered
      ? [thesis.prefix, ...thesis.sections].join(".")
      : undefined;
  thesis.push(block, text, number, { listed: thesis.appendices === 0 });
}

/** `ПРИЛОЖЕНИЕ А`, its name below, listed as one entry. */
export function formatAppendix(
  thesis: Thesis,
  name: readonly Inline[],
  heading: Heading | undefined,
  listed?: string,
) {
  const { letters, separator, align, title: word } = thesis.guide.appendices;
  const letter =
    letters[thesis.appendices] ??
    String(thesis.appendices - letters.length + 1);
  thesis.appendices++;
  thesis.part = undefined;
  thesis.sourcesDone = true;
  thesis.startSection(letter);
  const mark = `${word} ${letter}`;
  const title = withoutStop(unmarked(name));
  const text = textOf(title).trim();
  const label = heading?.label;
  thesis.target(label, { word: WORDS.appendix, number: letter });
  const shared = {
    type: "heading" as const,
    level: 1,
    ...(label !== undefined ? { label } : {}),
  };
  if (text === "") {
    thesis.out.push({
      ...shared,
      content: [{ type: "text", text: mark }],
      ...(listed ? { listedAs: `${mark}${separator}${listed}` } : {}),
      style: { align },
    });
    return;
  }
  thesis.out.push(
    { type: "page-break" },
    {
      type: "paragraph",
      align,
      firstLineIndent: 0,
      content: [{ type: "strong", content: [{ type: "text", text: mark }] }],
    },
    {
      ...shared,
      content: title,
      listedAs: `${mark}${separator}${text}`,
      ...headingStyle(thesis, text, title, { startsPage: false }),
    },
  );
}

/** What a heading changes of its level: `own`, and the spacing of several lines. */
export function headingStyle(
  thesis: Thesis,
  text: string,
  content: readonly Inline[],
  own: Heading["style"] = {},
) {
  const several =
    boldWidth(text, thesis.textSize) > thesis.textWidth ||
    content.some((inline) => inline.type === "line-break");
  const style = {
    ...(several && thesis.guide.headings.solid ? { lineSpacing: 1 } : {}),
    ...own,
  };
  return Object.keys(style).length > 0 ? { style } : {};
}
