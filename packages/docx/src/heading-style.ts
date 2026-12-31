/** Styles of headings. */
import { LineRuleType } from "docx";
import type {
  DocumentStyle,
  HeadingStyle,
  ParagraphStyle,
} from "@typslate/core";
import {
  alignmentOf,
  bodyAfter,
  fontName,
  halfPoints,
  isBold,
  multipleOf,
  optional,
  pitchOf,
  TABLE_HEADER_STYLE,
  TABLE_STYLE,
  twips,
  visible,
} from "./style.js";

/**
 * Line spacing of a heading: exactly its pitch, or Word's single spacing
 * when the pitch is unknown, since the body's would cut the larger type.
 */
function headingLineOf(
  heading: Partial<HeadingStyle>,
  body: ParagraphStyle | undefined,
) {
  if (heading.lineSpacing !== undefined) return multipleOf(heading.lineSpacing);
  const pitch = pitchOf(heading, body);
  return pitch === undefined
    ? { line: 240, lineRule: LineRuleType.AUTO }
    : { line: twips(pitch), lineRule: LineRuleType.EXACT };
}

/** The styles, by id, whose words stay whole in a document that breaks words. */
export function unhyphenatedStyles(style: DocumentStyle): string[] {
  return [
    ...(style.headings ?? [])
      .filter(
        ({ level, hyphenate }) =>
          hyphenate === false && level >= 1 && level <= 6,
      )
      .map(({ level }) => `Heading${level}`),
    ...(style.captions?.hyphenate === false ? ["Caption"] : []),
    ...(style.tables?.hyphenate === false ? [TABLE_STYLE] : []),
    ...(style.tables?.header?.hyphenate === false ? [TABLE_HEADER_STYLE] : []),
    ...(style.outline ?? []).flatMap((entry, index) =>
      entry.hyphenate === false ? [`TOC${index + 1}`] : [],
    ),
  ];
}

export function headingStyleOf(heading: HeadingStyle, body: ParagraphStyle) {
  const font = fontName(heading.fonts);
  return {
    run: {
      ...(font ? { font } : {}),
      ...(heading.size !== undefined ? { size: halfPoints(heading.size) } : {}),
      ...optional("bold", isBold(heading.weight)),
      ...(heading.caps ? { allCaps: true } : {}),
      color: visible(heading.color, heading.size) ?? "000000",
    },
    paragraph: {
      ...headingParagraphOf(heading, body),
      keepNext: true,
      ...(heading.startsPage ? { pageBreakBefore: true } : {}),
    },
  };
}

/**
 * Paragraph settings of a heading. Typst keeps the larger of the space
 * below a paragraph and the space above a heading; Word adds the two, so
 * the space before is what the paragraph's own space leaves.
 */
export function headingParagraphOf(
  heading: Partial<HeadingStyle>,
  body: ParagraphStyle | undefined,
) {
  const before =
    heading.above === undefined
      ? undefined
      : twips(Math.max(heading.above - bodyAfter(body), 0));
  const after = heading.below === undefined ? undefined : twips(heading.below);
  // A heading's own size changes its pitch; the level's style holds the rest
  const line =
    heading.level !== undefined ||
    heading.lineHeight !== undefined ||
    heading.lineSpacing !== undefined
      ? headingLineOf(heading, body)
      : {};
  return {
    ...optional("alignment", alignmentOf(heading.align)),
    ...(heading.indent !== undefined
      ? { indent: { left: twips(heading.indent) } }
      : {}),
    ...(before !== undefined || after !== undefined || "line" in line
      ? {
          spacing: {
            ...optional("before", before),
            ...optional("after", after),
            ...line,
          },
        }
      : {}),
  };
}

/** Run settings of a heading that differ from its level's style. */
export function headingRunOf(heading: Partial<HeadingStyle>) {
  const font = fontName(heading.fonts);
  return {
    ...(font ? { font } : {}),
    ...(heading.size !== undefined ? { size: halfPoints(heading.size) } : {}),
    ...optional("bold", isBold(heading.weight)),
  };
}
