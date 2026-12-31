/** Paragraph properties the docx library does not write, and empty lines. */
import { ImportedXmlComponent, LineRuleType, Paragraph } from "docx";
import type { Spacing } from "@typslate/core";
import { halfPoints, multipleOf } from "../style.js";

/** Paragraph properties that come before `w:keepNext` in `w:pPr`. */
const BEFORE_KEEP_NEXT = new Set(["w:pStyle"]);

/** Paragraph properties that come before `w:pageBreakBefore` in `w:pPr`. */
const BEFORE_PAGE_BREAK = new Set(["w:pStyle", "w:keepNext", "w:keepLines"]);

/** Those that come before `w:suppressAutoHyphens`. */
const BEFORE_HYPHENS = new Set([
  ...BEFORE_PAGE_BREAK,
  "w:pageBreakBefore",
  "w:framePr",
  "w:widowControl",
  "w:numPr",
  "w:suppressLineNumbers",
  "w:pBdr",
  "w:shd",
  "w:tabs",
]);

/**
 * Puts a setting the docx library does not write among the properties of a
 * paragraph, after those the schema has come `before` it.
 */
function withProperty(
  paragraph: Paragraph,
  markup: string,
  before: ReadonlySet<string>,
): Paragraph {
  const { root } = (paragraph as unknown as { properties: { root: unknown[] } })
    .properties;
  const at = root.findIndex(
    (child) => !before.has((child as { rootKey?: string }).rootKey ?? ""),
  );
  root.splice(
    at === -1 ? root.length : at,
    0,
    ImportedXmlComponent.fromXmlString(markup),
  );
  return paragraph;
}

/** Tells Word to keep the paragraph's words whole. */
export const unhyphenated = (paragraph: Paragraph) =>
  withProperty(paragraph, "<w:suppressAutoHyphens/>", BEFORE_HYPHENS);

/** Tells Word to keep the paragraph on the page of the next one. */
export function keptWithNext(paragraph: Paragraph): void {
  const { root } = (
    paragraph as unknown as { properties: { root: { rootKey?: string }[] } }
  ).properties;
  if (!root.some((child) => child.rootKey === "w:keepNext"))
    withProperty(paragraph, "<w:keepNext/>", BEFORE_KEEP_NEXT);
}

/**
 * Turns off the page break its style puts before `heading`: a heading the
 * template let run on below text. The docx library writes the setting only
 * when it is on, so it is set in the paragraph's properties here.
 */
export function runningOn(heading: Paragraph): Paragraph {
  return withProperty(
    heading,
    '<w:pageBreakBefore w:val="0"/>',
    BEFORE_PAGE_BREAK,
  );
}

/** An empty line exactly `height` twips high, with no space around it. */
export const emptyLine = (height: number) =>
  new Paragraph({
    spacing: {
      before: 0,
      after: 0,
      line: height,
      lineRule: LineRuleType.EXACT,
    },
  });

/** An empty line of text, which Word shows with its size and line spacing. */
export const emptyTextLine = ({
  size,
  lineSpacing,
}: NonNullable<Spacing["line"]>) =>
  new Paragraph({
    spacing: { before: 0, after: 0, ...multipleOf(lineSpacing) },
    run: { size: halfPoints(size) },
  });
