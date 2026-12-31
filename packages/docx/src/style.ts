import {
  AlignmentType,
  LineRuleType,
  PageOrientation,
  type IParagraphStyleOptions,
  type ISectionPropertiesOptions,
  type ICharacterStyleOptions,
  type IStylesOptions,
} from "docx";
import type {
  Alignment,
  DocumentStyle,
  Outline,
  OutlineEntryStyle,
  PageStyle,
  ParagraphStyle,
  TextStyle,
} from "@typslate/core";
import { headingStyleOf } from "./heading-style.js";

/** Style of body paragraphs; Normal stays plain for tables, lists and notes. */
export const BODY_STYLE = "BodyText";

/** Styles of text in the cells of tables, where the document's style has one. */
export const TABLE_STYLE = "TypslateTableText";

export const TABLE_HEADER_STYLE = "TypslateTableHeader";

/** Twentieths of a point, the unit of Word's lengths. */
export const twips = (points: number) => Math.round(points * 20);

/** Word's font size unit. */
export const halfPoints = (points: number) => Math.round(points * 2);

/**
 * Typst names fonts in lower case ("times new roman"). Word matches names
 * regardless of case but shows them as written, so words are capitalised.
 */
export function fontName(
  fonts: readonly string[] | undefined,
): string | undefined {
  const font = fonts?.[0];
  return font?.replace(
    /(^|\s)(\p{L})/gu,
    (_, space: string, letter: string) => space + letter.toUpperCase(),
  );
}

/**
 * Typst's own font for code, which few computers that run Word have:
 * Consolas stands in for it there. A font the document sets is kept.
 */
const TYPST_CODE_FONT = "dejavu sans mono";

const WORD_CODE_FONT = "Consolas";

/** Font and size of code, as Typst set most of it. */
export function codeRunOf(style: DocumentStyle | undefined): {
  font: string;
  size?: number;
} {
  const code = style?.code;
  const named = code?.fonts?.[0];
  const font =
    named === undefined || named.toLowerCase() === TYPST_CODE_FONT
      ? WORD_CODE_FONT
      : fontName(code?.fonts)!;
  return {
    font,
    ...(code?.size !== undefined ? { size: halfPoints(code.size) } : {}),
  };
}

export function alignmentOf(
  align: Alignment | undefined,
  justify?: boolean,
): (typeof AlignmentType)[keyof typeof AlignmentType] | undefined {
  if (justify) return AlignmentType.BOTH;
  switch (align) {
    case "start":
    case "left":
      return AlignmentType.LEFT;
    case "center":
      return AlignmentType.CENTER;
    case "end":
    case "right":
      return AlignmentType.RIGHT;
    default:
      return undefined;
  }
}

/**
 * Typst's language code as Word writes it, with the region most of its
 * speakers live in: `ru-RU` for `ru`.
 */
export function languageOf(
  lang: string | undefined,
): { value: string } | undefined {
  if (lang === undefined) return undefined;
  try {
    const { language, region } = new Intl.Locale(lang).maximize();
    return { value: region ? `${language}-${region}` : language };
  } catch {
    return undefined;
  }
}

export const isBold = (weight: number | undefined) =>
  weight === undefined ? undefined : weight >= 600;

/**
 * Space Word adds after a body paragraph. Typst leaves `spacing` between
 * the last line of a paragraph and the next, where Word puts its own line
 * pitch, which already holds `leading`.
 */
export function bodyAfter(body: ParagraphStyle | undefined): number {
  if (body?.spacing === undefined) return 0;
  return Math.max(body.spacing - (body.leading ?? 0), 0);
}

/**
 * Where Word sets the baseline of a line at an exact pitch: this share of
 * the pitch down from the line's top, as measured in Word's own output.
 */
export const WORD_BASELINE = 0.8;

/**
 * Distance between the baselines of two lines of `text` in Typst: the
 * height of a line plus `leading`.
 */
export function pitchOf(
  text: TextStyle | undefined,
  body: ParagraphStyle | undefined,
): number | undefined {
  return text?.lineHeight !== undefined && body?.leading !== undefined
    ? text.lineHeight + body.leading
    : undefined;
}

/** Line spacing Word counts itself, as a multiple of the font's own line. */
export const multipleOf = (lines: number) => ({
  line: Math.round(lines * 240),
  lineRule: LineRuleType.AUTO,
});

/**
 * Line spacing of a paragraph that may hold content taller than its text,
 * such as a formula or larger type: "at least" the pitch, so Word grows the
 * line as Typst does instead of cutting the content off.
 */
export function tallLineOf(
  text: TextStyle | undefined,
  body: ParagraphStyle | undefined,
) {
  // Word grows such a line to its content as it is
  if (text?.lineSpacing !== undefined) return multipleOf(text.lineSpacing);
  const pitch = pitchOf(text, body);
  return pitch === undefined
    ? { line: 240, lineRule: LineRuleType.AUTO }
    : { line: twips(pitch), lineRule: LineRuleType.AT_LEAST };
}

/**
 * Line spacing of a paragraph that is only a picture or a formula. A
 * multiple would stretch the content's own height, so where the style counts
 * in lines it stands in a single one.
 */
export const contentLineOf = (body: ParagraphStyle | undefined) =>
  body?.lineSpacing !== undefined ? multipleOf(1) : tallLineOf(body, body);

/**
 * Word styles from the settings Typst laid the document out with.
 *
 * Line spacing is exactly the distance between baselines in Typst. "At
 * least" would let Word take the font's own line height wherever that is
 * larger, as it is for New Computer Modern or TeX Gyre at Typst's default
 * `leading`, and every line would drift. Paragraphs with taller content set
 * "at least" themselves (`tallLineOf`).
 */
export function stylesOf(
  style: DocumentStyle | undefined,
  extra: readonly IParagraphStyleOptions[],
  contents?: Outline,
  characterStyles: ICharacterStyleOptions[] = [],
): IStylesOptions {
  const body = style?.body;
  if (!body) return { paragraphStyles: [...extra], characterStyles };
  const font = fontName(body.fonts);
  const pitch = pitchOf(body, body);
  const headings = Object.fromEntries(
    (style.headings ?? [])
      .filter((heading) => heading.level >= 1 && heading.level <= 6)
      .map((heading) => [
        `heading${heading.level}`,
        headingStyleOf(heading, body),
      ]),
  );
  return {
    default: {
      document: {
        run: {
          ...(font ? { font } : {}),
          ...(body.size !== undefined ? { size: halfPoints(body.size) } : {}),
          // Typst kerns text by default; Word kerns only from this size up
          kern: 2,
          // Word hyphenates by the text's language, or by its own without one
          ...optional("language", languageOf(body.lang)),
          ...(body.tracking ? { characterSpacing: twips(body.tracking) } : {}),
        },
        paragraph: {
          ...(body.lineSpacing !== undefined
            ? { spacing: multipleOf(body.lineSpacing) }
            : pitch !== undefined
              ? {
                  spacing: {
                    line: twips(pitch),
                    lineRule: LineRuleType.EXACT,
                  },
                }
              : {}),
        },
      },
      ...headings,
      // Typst prints captions as body text: no italics, colour or small size
      caption: {
        run: body.size !== undefined ? { size: halfPoints(body.size) } : {},
        ...(style.captions ? textStyleOf(style.captions) : {}),
      },
      ...(style.footnotes
        ? { footnoteText: textStyleOf(style.footnotes) }
        : {}),
    },
    characterStyles,
    paragraphStyles: [
      ...extra,
      ...tableStylesOf(style),
      ...outlineStylesOf(style, contents),
      {
        id: BODY_STYLE,
        name: "Body Text",
        basedOn: "Normal",
        next: BODY_STYLE,
        quickFormat: true,
        paragraph: {
          ...optional("alignment", alignmentOf(body.align, body.justify)),
          ...(body.firstLineIndent
            ? { indent: { firstLine: twips(body.firstLineIndent) } }
            : {}),
          spacing: { before: 0, after: twips(bodyAfter(body)) },
        },
      },
    ],
  };
}

/** A style's own font, size, weight, alignment and line spacing. */
function textStyleOf(text: TextStyle) {
  const font = fontName(text.fonts);
  return {
    run: {
      ...(font ? { font } : {}),
      ...(text.size !== undefined ? { size: halfPoints(text.size) } : {}),
      ...optional("bold", isBold(text.weight)),
    },
    paragraph: {
      ...optional("alignment", alignmentOf(text.align)),
      ...(text.lineSpacing !== undefined
        ? { spacing: multipleOf(text.lineSpacing) }
        : {}),
    },
  };
}

/** Word's own style of footnotes. */
export const FOOTNOTE_STYLE = "FootnoteText";

/** Styles of the text in tables: of their cells, and of their header rows. */
function tableStylesOf(style: DocumentStyle): IParagraphStyleOptions[] {
  if (!style.tables) return [];
  return [
    {
      id: TABLE_STYLE,
      name: "Table Text",
      basedOn: "Normal",
      quickFormat: true,
      ...textStyleOf(style.tables),
    },
    {
      id: TABLE_HEADER_STYLE,
      name: "Table Header",
      basedOn: TABLE_STYLE,
      quickFormat: true,
      ...textStyleOf(style.tables.header ?? {}),
    },
  ];
}

/** How many levels Word has styles of entries for. */
const CONTENTS_LEVELS = 9;

/**
 * Word's own styles of the entries of tables of contents. Where the document
 * does not tell how they look, they are set as Typst does by itself: each
 * level further in by the width of a number, with no space between entries
 * but that between lines, where Word's own styles add some.
 */
function outlineStylesOf(
  style: DocumentStyle,
  contents: Outline | undefined,
): IParagraphStyleOptions[] {
  const { body } = style;
  const entries: readonly OutlineEntryStyle[] =
    style.outline ??
    (contents
      ? Array.from({ length: CONTENTS_LEVELS }, (_, index) => ({
          indent: index * (body?.size ?? 11),
        }))
      : []);
  const pitch =
    contents?.leading !== undefined && body?.lineHeight !== undefined
      ? {
          line: twips(body.lineHeight + contents.leading),
          lineRule: LineRuleType.EXACT,
        }
      : {};
  return entries.map((entry, index) => {
    const { run, paragraph } = textStyleOf(entry);
    const hanging = entry.hanging ?? 0;
    return {
      id: `TOC${index + 1}`,
      name: `toc ${index + 1}`,
      basedOn: "Normal",
      next: "Normal",
      run: { ...run, ...(entry.caps ? { allCaps: true } : {}) },
      paragraph: {
        ...paragraph,
        spacing: { before: 0, after: 0, ...pitch, ...paragraph.spacing },
        indent: {
          left: twips((entry.indent ?? 0) + hanging),
          hanging: twips(hanging),
          ...(entry.right ? { right: twips(entry.right) } : {}),
        },
      },
    };
  });
}

/**
 * How much higher than Typst's the text area starts in Word, in points: a
 * line at an exact pitch has its baseline four fifths of the way down it,
 * all of it inside the margins, where Typst sets only the capitals inside.
 */
export function raisedBy(body: ParagraphStyle | undefined): number {
  const pitch = pitchOf(body, body);
  return pitch !== undefined && body?.lineHeight !== undefined
    ? Math.max(pitch * WORD_BASELINE - body.lineHeight, 0)
    : 0;
}

/** Size and margins of a section whose pages are set up as `page`. */
export function pageOf(
  style: DocumentStyle | undefined,
  page = style?.page,
): ISectionPropertiesOptions["page"] | undefined {
  if (!page) return undefined;
  const landscape = page.width > page.height;
  // Typst's text area runs from the top of the first line's capitals to the
  // last line's baseline. Word sets a line at an exact pitch with its
  // baseline four fifths of the way down, all of the line inside the margins:
  // the margins give up what lies above the capitals and below the baseline
  const body = style?.body;
  const pitch = pitchOf(body, body);
  const above = raisedBy(body);
  const below = pitch !== undefined ? pitch * (1 - WORD_BASELINE) : 0;
  return {
    // Word stores a landscape page by its portrait size
    size: {
      width: twips(Math.min(page.width, page.height)),
      height: twips(Math.max(page.width, page.height)),
      orientation: landscape
        ? PageOrientation.LANDSCAPE
        : PageOrientation.PORTRAIT,
    },
    margin: {
      top: twips(Math.max(page.margin.top - above, 0)),
      right: twips(page.margin.right),
      bottom: twips(Math.max(page.margin.bottom - below, 0)),
      left: twips(page.margin.left),
    },
  };
}

/** Width between the margins, in points. */
export function textWidth(page: PageStyle | undefined): number | undefined {
  return page && page.width - page.margin.left - page.margin.right;
}

/** Height between the margins, in points. */
export function textHeight(page: PageStyle | undefined): number | undefined {
  return page && page.height - page.margin.top - page.margin.bottom;
}

/** Type this large, as a chapter's number behind its name, is seen when pale. */
const LARGE = 48;

/**
 * The colour of a text `size` points large, unless it is close to white:
 * such text stood on a colour of its own, which the DOCX does not have, and
 * would not be seen.
 */
export function visible(
  color: string | undefined,
  size = 0,
): string | undefined {
  if (color === undefined) return undefined;
  const [red, green, blue] = [0, 2, 4].map((at) =>
    parseInt(color.slice(at, at + 2), 16),
  ) as [number, number, number];
  const lightness = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  return lightness < (size >= LARGE ? 248 : 224) ? color : undefined;
}

export function optional<K extends string, V>(
  key: K,
  value: V | undefined,
): { [P in K]?: V } {
  return (value === undefined ? {} : { [key]: value }) as { [P in K]?: V };
}
