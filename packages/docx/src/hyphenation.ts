import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

const STYLES = "word/styles.xml";

/**
 * What follows `w:suppressAutoHyphens` in a paragraph's properties, in the
 * order the schema sets (`CT_PPr`).
 */
const FOLLOWING = new RegExp(
  "<w:(?:" +
    [
      "kinsoku",
      "wordWrap",
      "overflowPunct",
      "topLinePunct",
      "autoSpaceDE",
      "autoSpaceDN",
      "bidi",
      "adjustRightInd",
      "snapToGrid",
      "spacing",
      "ind",
      "contextualSpacing",
      "mirrorIndents",
      "suppressOverlap",
      "jc",
      "textDirection",
      "textAlignment",
      "textboxTightWrap",
      "outlineLvl",
      "divId",
      "cnfStyle",
      "rPr",
      "sectPr",
      "pPrChange",
    ].join("|") +
    ")\\b",
);

const SUPPRESS = "<w:suppressAutoHyphens/>";

/**
 * The document with Word told not to hyphenate the paragraphs of the styles
 * `styleIds`, which the docx library has no setting for.
 */
export function suppressHyphens(
  docx: Uint8Array,
  styleIds: readonly string[],
): Uint8Array {
  if (styleIds.length === 0) return docx;
  const files = unzipSync(docx);
  const styles = files[STYLES];
  if (!styles) return docx;
  let xml = strFromU8(styles);
  for (const id of styleIds) {
    xml = xml.replace(
      new RegExp(`<w:style\\b[^>]*w:styleId="${id}"[^>]*>[\\s\\S]*?</w:style>`),
      suppressed,
    );
  }
  files[STYLES] = strToU8(xml);
  return zipSync(files);
}

/** A style's XML with `w:suppressAutoHyphens` in its paragraph properties. */
function suppressed(style: string): string {
  if (style.includes(SUPPRESS)) return style;
  if (/<w:pPr\s*\/>/.test(style))
    return style.replace(/<w:pPr\s*\/>/, `<w:pPr>${SUPPRESS}</w:pPr>`);
  const properties = /<w:pPr>([\s\S]*?)<\/w:pPr>/.exec(style);
  if (!properties) {
    const at = style.search(/<w:rPr\b|<\/w:style>/);
    return `${style.slice(0, at)}<w:pPr>${SUPPRESS}</w:pPr>${style.slice(at)}`;
  }
  const inner = properties[1]!;
  const following = inner.search(FOLLOWING);
  const patched =
    following < 0
      ? inner + SUPPRESS
      : inner.slice(0, following) + SUPPRESS + inner.slice(following);
  return style.replace(properties[0], () => `<w:pPr>${patched}</w:pPr>`);
}
