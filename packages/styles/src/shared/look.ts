/** What the guides set alike. */
import type { FurnitureLine, PageStyle, ParagraphStyle } from "@typslate/core";

export const mm = (value: number) => (value * 72) / 25.4;

/** A page of A4 with these margins, in millimetres. */
export const a4 = (
  top: number,
  right: number,
  bottom: number,
  left: number,
): PageStyle => ({
  width: mm(210),
  height: mm(297),
  margin: {
    top: mm(top),
    right: mm(right),
    bottom: mm(bottom),
    left: mm(left),
  },
});

/** First-line indent of paragraphs and list items. */
export const INDENT = mm(12.5);

const FONT = { fonts: ["Times New Roman"] };

export const TEXT = { ...FONT, size: 14, lineSpacing: 1.5 };

/** Text of tables and footnotes, at single spacing. */
export const SMALL = { ...FONT, size: 12, lineSpacing: 1 };

export const BODY: ParagraphStyle & { readonly size: number } = {
  ...TEXT,
  weight: 400,
  lang: "ru",
  justify: true,
  hyphenate: true,
  firstLineIndent: INDENT,
  indentAll: true,
};

export const CODE = {
  fonts: ["Courier New"],
  size: 12,
  lineSpacing: 1,
  frame: true,
} as const;

/**
 * The number of the page, in the middle. At the size of the text its line is
 * too tall for a margin of 20 mm, and Word moves the text away from it.
 */
export const PAGE_NUMBER: FurnitureLine = {
  content: [
    {
      type: "styled",
      style: { size: SMALL.size },
      content: [{ type: "page-number" }],
    },
  ],
  align: "center",
};
