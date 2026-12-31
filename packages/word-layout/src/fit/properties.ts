/** Properties of paragraphs and text, put where the format wants them. */

export const twips = (points: number) => Math.round(points * 20);

/** The order of a paragraph's properties (`CT_PPr`). */
const PARAGRAPH_ORDER =
  "pStyle keepNext keepLines pageBreakBefore framePr widowControl numPr suppressLineNumbers pBdr shd tabs suppressAutoHyphens kinsoku wordWrap overflowPunct topLinePunct autoSpaceDE autoSpaceDN bidi adjustRightInd snapToGrid spacing ind contextualSpacing mirrorIndents suppressOverlap jc textDirection textAlignment textboxTightWrap outlineLvl divId cnfStyle rPr sectPr pPrChange".split(
    " ",
  );

/** The order of the properties of text (`CT_RPr`). */
const TEXT_ORDER =
  "rStyle rFonts b bCs i iCs caps smallCaps strike dstrike outline shadow emboss imprint noProof snapToGrid vanish webHidden color spacing w kern position sz szCs highlight u effect bdr shd fitText vertAlign rtl cs em lang eastAsianLayout specVanish oMath".split(
    " ",
  );

/** The order of a section's properties (`CT_SectPr`). */
const SECTION_ORDER =
  "headerReference footerReference footnotePr endnotePr type pgSz pgMar paperSrc pgBorders lnNumType pgNumType cols formProt vAlign noEndnote titlePg textDirection bidi rtlGutter docGrid printerSettings sectPrChange".split(
    " ",
  );

/** `properties` with `element` before the first one that has to follow it. */
function place(
  properties: string,
  order: readonly string[],
  element: string,
): string {
  const name = /^<w:(\w+)/.exec(element)![1]!;
  const later = order.slice(order.indexOf(name) + 1).join("|");
  const found = properties.search(new RegExp(`<w:(?:${later})\\b`));
  const at = found < 0 ? properties.length : found;
  return properties.slice(0, at) + element + properties.slice(at);
}

export const placeInSection = (properties: string, element: string) =>
  place(properties, SECTION_ORDER, element);

/** What the fitting sets in a paragraph; lengths are in twips. */
export interface ParagraphChange {
  before?: number;
  after?: number;
  line?: number;
  lineRule?: "exact";
  pageBreakBefore?: boolean;
}

/** The paragraph with `edit` done to its properties. */
function editProperties(
  paragraph: string,
  edit: (properties: string) => string,
): string {
  const start = /^<w:p(?:\s[^>]*|\/)?>/.exec(paragraph)?.[0];
  if (start === undefined) return paragraph;
  if (start.endsWith("/>"))
    return `${start.slice(0, -2)}><w:pPr>${edit("")}</w:pPr></w:p>`;
  const rest = paragraph.slice(start.length).replace(/^<w:pPr\/>/, "");
  if (!rest.startsWith("<w:pPr>"))
    return `${start}<w:pPr>${edit("")}</w:pPr>${rest}`;
  const end = rest.indexOf("</w:pPr>");
  return `${start}<w:pPr>${edit(rest.slice("<w:pPr>".length, end))}${rest.slice(end)}`;
}

export const withChange = (paragraph: string, change: ParagraphChange) =>
  editProperties(paragraph, (properties) => {
    // The mark of the paragraph and a section's end have spaces of their own
    const cut = properties.search(/<w:rPr>|<w:sectPr\b/);
    const tail = cut < 0 ? "" : properties.slice(cut);
    let own = cut < 0 ? properties : properties.slice(0, cut);
    const { pageBreakBefore, ...spacing } = change;
    if (Object.keys(spacing).length > 0) {
      let tag = /<w:spacing\b[^>]*\/>/.exec(own)?.[0] ?? "<w:spacing/>";
      own = own.replace(tag, "");
      for (const [name, value] of Object.entries(spacing))
        tag = tag
          .replace(new RegExp(` w:${name}="[^"]*"`), "")
          .replace("/>", ` w:${name}="${value}"/>`);
      own = place(own, PARAGRAPH_ORDER, tag);
    }
    if (pageBreakBefore !== undefined)
      own = place(
        own.replace(/<w:pageBreakBefore\b[^>]*\/>/, ""),
        PARAGRAPH_ORDER,
        pageBreakBefore
          ? "<w:pageBreakBefore/>"
          : '<w:pageBreakBefore w:val="0"/>',
      );
    return own + tail;
  });

/** The paragraph, hyphenated by Word no more. */
export const withoutHyphenation = (paragraph: string) =>
  editProperties(paragraph, (properties) =>
    properties.includes("<w:suppressAutoHyphens")
      ? properties
      : place(properties, PARAGRAPH_ORDER, "<w:suppressAutoHyphens/>"),
  );

/** The paragraph as the last one of a section. */
export const withSection = (paragraph: string, section: string) =>
  editProperties(paragraph, (properties) =>
    place(properties, PARAGRAPH_ORDER, section),
  );

export const startsPage = (paragraph: string) =>
  paragraph.includes("<w:pageBreakBefore/>");

/** The paragraph at the start of the next column. */
export const inNextColumn = (paragraph: string) =>
  editProperties(paragraph, (properties) => properties).replace(
    "</w:pPr>",
    '</w:pPr><w:r><w:br w:type="column"/></w:r>',
  );

/** An empty page: Word starts another one after it. */
export const EMPTY_PAGE = "<w:p><w:pPr><w:pageBreakBefore/></w:pPr></w:p>";

/** Empty space at the top of a page, where Word drops that of a paragraph. */
export const spaceOnTop = (height: number) =>
  `<w:p><w:pPr><w:pageBreakBefore/><w:spacing w:before="0" w:after="0" w:line="${Math.max(20, height)}" w:lineRule="exact"/></w:pPr></w:p>`;

/** The properties of text with `value` twips added after each letter. */
export function withLetterSpacing(properties: string, value: number): string {
  const own = properties
    .replace(/^<w:rPr\/?>|<\/w:rPr>$/g, "")
    .replace(/<w:spacing w:val="[^"]*"\/>/, "");
  const set = value
    ? place(own, TEXT_ORDER, `<w:spacing w:val="${value}"/>`)
    : own;
  return set ? `<w:rPr>${set}</w:rPr>` : "";
}
