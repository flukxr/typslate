/** Headings. */
import { HeadingLevel, LineRuleType, Paragraph, TextRun } from "docx";
import type { Heading } from "@typslate/core";
import { headingParagraphOf, headingRunOf } from "../heading-style.js";
import { tallLineOf, twips } from "../style.js";
import { headingLine, headingPitch } from "./gaps.js";
import { ENTRY_LIST, entryOf, writeInlines } from "./inlines.js";
import { isTall } from "./line-height.js";
import { runningOn } from "./paragraph-parts.js";
import { DocxState, type DocxBlock, type RunStyle } from "./state.js";

export const HEADINGS = [
  HeadingLevel.HEADING_1,
  HeadingLevel.HEADING_2,
  HeadingLevel.HEADING_3,
  HeadingLevel.HEADING_4,
  HeadingLevel.HEADING_5,
  HeadingLevel.HEADING_6,
] as const;

/**
 * Headings left out of the table of contents. Word's TOC field collects the
 * built-in heading styles, so these look like headings but are styles of
 * their own.
 */
export const unlistedHeadingStyle = (level: number) =>
  `TypslateUnlistedHeading${level}`;

export const UNLISTED_HEADING_STYLES = HEADINGS.map((_, index) => ({
  id: unlistedHeadingStyle(index + 1),
  name: `Unlisted Heading ${index + 1}`,
  basedOn: `Heading${index + 1}`,
  next: "Normal",
  quickFormat: true,
  // Body text to a table of contents, which otherwise takes the level of the
  // heading style it is based on when Word updates it
  paragraph: { outlineLevel: 9 },
}));

/** A heading, in the style of its level where it can be. */
export function writeHeading(
  state: DocxState,
  block: Heading,
  before: number | undefined,
  lowered: number,
  after: number | undefined,
): DocxBlock[] {
  const spaced = before === undefined ? {} : { before };
  const level = Math.min(Math.max(block.level, 1), 6);
  // Where the heading differs from the style of its level
  const own = block.style ?? {};
  const run: RunStyle = {
    ...headingRunOf(own),
    ...(lowered > 0.1
      ? { position: `${-Math.round(lowered * 2) / 2}pt` as const }
      : {}),
  };
  const numberStyle = state.running.styleOf(block.level, true);
  const ownChildren = state.marked(block.label, [
    ...(block.number && numberStyle
      ? [
          new TextRun({ text: block.number, ...run, ...numberStyle }),
          new TextRun({ text: " ", ...run }),
        ]
      : block.number
        ? [new TextRun({ text: `${block.number} `, ...run })]
        : []),
    ...writeInlines(state, block.content, {
      ...run,
      ...state.running.styleOf(block.level),
    }),
  ]);
  const children = [...state.contents.markOf(block), ...ownChildren];
  // Word lists it under its entry's text rather than its own
  if (block.listedAs !== undefined && block.outlined !== false)
    children.push(
      ...entryOf({
        list: ENTRY_LIST,
        text: block.listedAs,
        level: block.level,
      }),
    );
  for (const entry of block.listedIn ?? []) children.push(...entryOf(entry));
  const levelStyle = state.style?.headings?.find(
    (heading) => heading.level === block.level,
  );
  const size = own.size ?? levelStyle?.size;
  const ownParagraph = headingParagraphOf(own, state.style?.body);
  const line = headingLine(state, block) ?? headingPitch(state, block);
  const spacing = {
    ...ownParagraph.spacing,
    ...(isTall(block.content, size)
      ? tallLineOf({ ...levelStyle, ...own }, state.style?.body)
      : {}),
    ...(line !== undefined
      ? { line: twips(line), lineRule: LineRuleType.EXACT }
      : {}),
    ...spaced,
    ...(after !== undefined ? { after } : {}),
  };
  const paragraph = {
    ...ownParagraph,
    ...(Object.keys(spacing).length > 0 ? { spacing } : {}),
    children,
  };
  const heading =
    block.outlined === false || block.listedAs !== undefined
      ? new Paragraph({
          style: unlistedHeadingStyle(level),
          ...paragraph,
        })
      : new Paragraph({ heading: HEADINGS[level - 1]!, ...paragraph });
  return [own.startsPage === false ? runningOn(heading) : heading];
}
