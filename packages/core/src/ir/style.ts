/** How a document looks: the settings most of its parts share. */

/**
 * Settings the document's set and show rules gave, as Typst resolved them.
 * Lengths are in points. A setting is missing when Typst did not show it.
 */
export interface DocumentStyle {
  /** Size and margins of most pages. */
  readonly page?: PageStyle;
  /** Those of the first pages, up to the first break that changes them. */
  readonly firstPage?: PageStyle;
  /** Settings most body paragraphs share. */
  readonly body?: ParagraphStyle;
  /** Settings most headings of each level share, one entry per level seen. */
  readonly headings?: readonly HeadingStyle[];
  /** Settings most code shares, inline and in blocks. */
  readonly code?: CodeStyle;
  /** Settings of figure captions; the body's where missing. */
  readonly captions?: CaptionStyle;
  /** Text in the cells of tables with borders; the body's where missing. */
  readonly tables?: TableTextStyle;
  /**
   * Text of footnotes, which style profiles set; where missing, each says
   * its own size.
   */
  readonly footnotes?: TextStyle;
  /** Where list items stand; up to the writer where missing. */
  readonly lists?: ListStyle;
  /** Entries of the table of contents, by level from the first. */
  readonly outline?: readonly OutlineEntryStyle[];
  /** `true` when links look like the text around them. */
  readonly plainLinks?: true;
}

export interface CodeStyle extends TextStyle {
  /** `true` when blocks of code stand in a frame. */
  readonly frame?: true;
}

export interface CaptionStyle extends TextStyle {
  /** Space between a caption above a figure and the figure. */
  readonly aboveBody?: number;
  /** `true` when a caption stays on the page of its figure. */
  readonly keepWithBody?: true;
}

export interface TableTextStyle extends TextStyle {
  /** What the header rows change of it. */
  readonly header?: TextStyle;
}

/**
 * List items set as paragraphs: the marker stands `indent` from the margin,
 * once more for each level, and the lines after the first start at the
 * margin.
 */
export interface ListStyle {
  readonly indent: number;
}

export interface OutlineEntryStyle extends TextStyle {
  readonly indent?: number;
  /** How much further in the lines after the first start. */
  readonly hanging?: number;
  /** Space on the right that text leaves for the page number. */
  readonly right?: number;
  /** `true` when entries are printed in capitals, unlike their headings. */
  readonly caps?: true;
}

export interface PageStyle {
  readonly width: number;
  readonly height: number;
  readonly margin: {
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
    readonly left: number;
  };
}

export type Alignment = "start" | "end" | "left" | "center" | "right";

export interface TextStyle {
  /** Font families in order of preference, as Typst names them. */
  readonly fonts?: readonly string[];
  readonly size?: number;
  /** Font weight, 100–900; 400 is regular, 700 bold. */
  readonly weight?: number;
  /** Height of a line of text, from Typst's top edge to its bottom edge. */
  readonly lineHeight?: number;
  /**
   * Distance between lines as a multiple of the font's own line, as word
   * processors count it (1.5 for "1.5 lines"). Style profiles set it, in
   * place of `lineHeight` and `leading`, which say what Typst laid out.
   */
  readonly lineSpacing?: number;
  readonly align?: Alignment;
  /** Whether Typst breaks words at the end of a line, with a hyphen. */
  readonly hyphenate?: boolean;
  /** Space added between letters; negative when they are set closer. */
  readonly tracking?: number;
}

export interface ParagraphStyle extends TextStyle {
  /** Language code, such as `ru`. */
  readonly lang?: string;
  readonly justify?: boolean;
  /** Space between the lines of a paragraph. */
  readonly leading?: number;
  /** Space between paragraphs. */
  readonly spacing?: number;
  readonly firstLineIndent?: number;
  /**
   * `true` when every paragraph is indented, `false` when only paragraphs
   * right after another paragraph are, as Typst does by default.
   */
  readonly indentAll?: boolean;
}

export interface HeadingStyle extends TextStyle {
  readonly level: number;
  /** Distance from the left margin, such as padding a template adds. */
  readonly indent?: number;
  readonly above?: number;
  readonly below?: number;
  /** `true` when headings of the level start a new page. */
  readonly startsPage?: boolean;
  /**
   * `true` when headings of the level are printed in capitals, as `upper`
   * in a show rule sets them. Their text keeps the case it is written in,
   * as the outline lists it.
   */
  readonly caps?: boolean;
  /** Colour of the level's headings, as `rrggbb`, where not the body's. */
  readonly color?: string;
}
