/** Blocks: what follows one another down the page. */
import type { Inline } from "./inlines.js";
import type { MathNode } from "./math.js";
import type { Alignment, HeadingStyle, PageStyle } from "./style.js";

export type Block = (
  | Heading
  | Paragraph
  | List
  | CodeBlock
  | MathBlock
  | Table
  | Figure
  | Image
  | PageBreak
  | Spacing
  | Outline
  | Bibliography
  | Unsupported
) &
  Placed;

/** Where Typst set a block relative to the block before it. */
export interface Placed {
  /**
   * Distance in points from the baseline of the last line of the block
   * before to the baseline of this block's first line, as Typst laid them
   * out. It holds every space between them: paragraph spacing, a heading's
   * `above`, `v` and what show rules add, `spacing` blocks between the two
   * included. Absent when unknown: across a page or column break, or where
   * either block prints no text of its own, such as a picture or a formula.
   * A list item's first block is placed after the item before it.
   */
  readonly gapBefore?: number;
  /**
   * For the first block of a page that starts at a page break or with the
   * document: distance in points from the top of the text area to the
   * baseline of its first line, `spacing` blocks above it included.
   */
  readonly fromTop?: number;
}

export interface Heading {
  readonly type: "heading";
  readonly level: number;
  readonly content: readonly Inline[];
  readonly label?: string;
  /** Number Typst shows for the heading, such as `2.1` or `А`, if numbered. */
  readonly number?: string;
  /** `false` when the heading is left out of the table of contents. */
  readonly outlined?: false;
  /** What the table of contents lists it as, when not by its number and text. */
  readonly listedAs?: string;
  /** Its entries in tables of contents of their own (`Outline.list`). */
  readonly listedIn?: readonly ListedIn[];
  /** Number of the page Typst set the heading on, as the page counter shows it. */
  readonly page?: string;
  /** Where this heading differs from the style of its level. */
  readonly style?: Partial<Omit<HeadingStyle, "level">>;
  /** Number of lines Typst set it on, where the layout tells. */
  readonly lines?: number;
  /** Distance between the baselines of its lines, when it has more than one. */
  readonly pitch?: number;
}

export interface ListedIn {
  /** The `Outline.list` it is an entry of. */
  readonly list: string;
  readonly text: string;
  readonly level: number;
}

/**
 * Table of contents. Its entries are the outlined headings of the document;
 * writers build them (DOCX as a field Word fills in, Markdown as a list).
 */
export interface Outline {
  readonly type: "outline";
  /** The title Typst printed above the entries, if any. */
  readonly title?: readonly Inline[];
  /** Deepest heading level listed, when the document sets it on the element. */
  readonly depth?: number;
  /** Space between its lines, in points, where it is not that of the text. */
  readonly leading?: number;
  /**
   * When it lists figures rather than headings, as `outline(target: figure)`
   * does: those of `kind`, or every figure when no kind is given.
   */
  readonly figures?: { readonly kind?: string };
  /**
   * Set when it lists only the headings that name it in `Heading.listedIn`,
   * as a contents of one appendix does: a capital letter from `D` on.
   */
  readonly list?: string;
}

export interface Paragraph {
  readonly type: "paragraph";
  readonly content: readonly Inline[];
  /** Alignment set around the paragraph, by `align` or a table cell. */
  readonly align?: Alignment;
  /**
   * Settings the paragraph gives itself, as `par(first-line-indent: 0pt)[..]`
   * does, where they differ from the body's.
   */
  readonly firstLineIndent?: number;
  readonly indentAll?: boolean;
  readonly justify?: boolean;
  /** `true` for a paragraph of a quote set as a block, and for its source. */
  readonly quote?: true;
  /** Distance of its text from the left margin, as `pad(left: ..)` sets. */
  readonly indentLeft?: number;
  /** Distance of its text from the right margin, as `pad(right: ..)` sets. */
  readonly indentRight?: number;
  /** `false` when its words stay whole in a document that breaks words. */
  readonly hyphenate?: false;
  /** Its own `TextStyle.tracking`, where it differs from the body's. */
  readonly tracking?: number;
  /** `true` when it stays on the page of the block after it. */
  readonly keepWithNext?: true;
  /** `true` when its lines stay on one page, as `block(breakable: false)` sets. */
  readonly keepLines?: true;
  /**
   * Distance between the baselines of its lines as Typst printed them, in
   * points, when it has more than one. A paragraph of one line whose
   * `leading` differs from the body's has the pitch its settings give.
   */
  readonly pitch?: number;
  /** Space between its lines, where it differs from the body's. */
  readonly leading?: number;
  /** Its own `TextStyle.lineSpacing`, where it differs from the body's. */
  readonly lineSpacing?: number;
}

export interface List {
  readonly type: "list";
  readonly ordered: boolean;
  /** Markers Typst printed for the items of an ordered list, such as `а)`. */
  readonly markers?: readonly string[];
  /** Marker Typst printed before each item of a bullet list, such as `–`. */
  readonly marker?: string;
  /**
   * Where Typst set the markers and the text of its items, from the left
   * margin; up to the writer where missing.
   */
  readonly markerAt?: number;
  readonly textAt?: number;
  /** Each item is a sequence of blocks, so items can hold nested lists. */
  readonly items: readonly (readonly Block[])[];
}

export interface CodeBlock {
  readonly type: "code-block";
  readonly text: string;
  readonly lang?: string;
  /**
   * Distance between the baselines of its lines as Typst laid them out, in
   * points, when it has more than one.
   */
  readonly pitch?: number;
  /**
   * Whether it stands in a frame, where the layout tells; `false` also when
   * it goes without the frame of `CodeStyle.frame`.
   */
  readonly frame?: boolean;
  /** Colour behind it as six hex digits, `none` when Typst put none there. */
  readonly background?: string;
}

export interface MathBlock {
  readonly type: "math-block";
  readonly math: MathNode;
  /** Number Typst shows next to the equation, such as `(1)`, if numbered. */
  readonly number?: string;
  readonly label?: string;
}

/**
 * A Typst `table`, or a `grid` used for layout. Each row lists the cells that
 * start in it, left to right; a cell spanning several columns or rows is
 * listed once, so a row can have fewer cells than there are columns.
 */
export interface Table {
  readonly type: "table";
  readonly columns: number;
  readonly rows: readonly (readonly TableCell[])[];
  /** How many rows from the top repeat on each page, as `table.header` does. */
  readonly headerRows?: number;
  /** Column widths as Typst was given them, when it was given them. */
  readonly widths?: readonly TrackSize[];
  /** Where the table stands between the margins, when `align` places it. */
  readonly align?: Alignment;
  /** `false` when Typst draws no lines around the cells, as for a grid. */
  readonly borders?: false;
  /** Lines drawn with `table.hline`, besides any borders. */
  readonly rules?: readonly TableRule[];
  /** Space between a cell's border and its content, in points. */
  readonly inset?: Sides;
  /** Space between columns, in points and as a fraction of the width. */
  readonly gutter?: Length;
}

export interface TableCell {
  readonly content: readonly Block[];
  readonly colspan?: number;
  readonly rowspan?: number;
  readonly align?: Alignment;
  readonly valign?: "top" | "horizon" | "bottom";
  /** The colour behind the cell, as `rrggbb`. */
  readonly fill?: string;
}

/** A horizontal line above row `y`, from column `start` up to `end`. */
export interface TableRule {
  readonly y: number;
  readonly start: number;
  /** Exclusive; the line runs to the last column when absent. */
  readonly end?: number;
}

/** A Typst length: points plus a fraction of the available width. */
export interface Length {
  readonly pt: number;
  readonly ratio: number;
}

export type TrackSize =
  | {
      readonly kind: "auto";
      /** Width in points Typst laid the column out at, where known. */
      readonly laidOut?: number;
    }
  | { readonly kind: "fr"; readonly fr: number }
  | ({ readonly kind: "length" } & Length);

export interface Sides {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

export interface Figure {
  readonly type: "figure";
  readonly body: readonly Block[];
  readonly caption?: readonly Inline[];
  /** Text Typst printed in front of the caption, such as `Рисунок 1 — `. */
  readonly captionPrefix?: string;
  /** Whether Typst put the caption above or below the body. */
  readonly captionPosition?: "top" | "bottom";
  readonly captionAlign?: Alignment;
  /** Distance between the baselines of the caption's lines, if it has more. */
  readonly captionPitch?: number;
  /** `false` when the caption's words stay whole, as `Paragraph.hyphenate`. */
  readonly captionHyphenate?: false;
  readonly label?: string;
  /**
   * What kind of figure Typst made it, which outlines of figures list by:
   * `image`, `table`, `raw` or a kind the document names.
   */
  readonly kind?: string;
  /** Page number as Typst displays it where the figure is, when known. */
  readonly page?: string;
  /**
   * `true` when Typst may divide it between pages, as after
   * `show figure: set block(breakable: true)`; otherwise it stays whole.
   */
  readonly breakable?: true;
}

export interface Image {
  readonly type: "image";
  /** Path exactly as written in Typst, from the file it is written in. */
  readonly source: string;
  /**
   * Path from the document's folder, with forward slashes, where `source`
   * does not lead to the picture from there.
   */
  readonly file?: string;
  readonly alt?: string;
  /**
   * Width and height in points as Typst laid the picture out. Without its
   * layout, those the document gives: the side not given is in proportion.
   */
  readonly width?: number;
  readonly height?: number;
  /** Set where the two are the most each side may be, in its proportions. */
  readonly fit?: "contain";
  /** Where it stands outside a figure, in which it is in the middle. */
  readonly align?: Alignment;
}

export interface PageBreak {
  readonly type: "page-break";
  /**
   * `true` when the header and footer are printed from the page after the
   * break on, and the pages before it, such as a title page, have none.
   */
  readonly startsFurniture?: true;
  /** The number of the page after the break, where the count starts anew. */
  readonly number?: number;
  /** Size and margins of the pages after the break, where they change there. */
  readonly page?: PageStyle;
}

/** Vertical space set with `v`, such as the space that spreads a title page. */
export interface Spacing {
  readonly type: "spacing";
  /** Height in points; for `v(1fr)`, a little less than Typst laid out. */
  readonly size: number;
  /**
   * Whether it takes what is left of the page, as `v(1fr)` does: `size`
   * is the share of the laid out space kept for it.
   */
  readonly fill?: true;
  /**
   * Set when it is an empty line of text of that size, `lineSpacing` lines
   * high, as styles ask for around figures; `size` is its height.
   */
  readonly line?: { readonly size: number; readonly lineSpacing: number };
}

/** A bibliography as Typst formatted it, in its citation style. */
export interface Bibliography {
  readonly type: "bibliography";
  /** The heading Typst printed above the entries, if any. */
  readonly title?: readonly Inline[];
  readonly entries: readonly BibliographyEntry[];
  /** Number of the page it starts on, as the page counter shows it. */
  readonly page?: string;
}

export interface BibliographyEntry {
  /** Label in front of the entry in numbered styles, such as `1.` or `[1]`. */
  readonly prefix?: string;
  readonly content: readonly Inline[];
}

/** A Typst element the reader does not model yet. Kept, never dropped silently. */
export interface Unsupported {
  readonly type: "unsupported";
  readonly kind: string;
  readonly text: string;
}
