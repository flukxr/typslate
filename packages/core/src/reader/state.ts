/** What a document is read with: what the probes saw, by element. */
import type {
  Alignment,
  BibliographyEntry,
  Block,
  HeadingStyle,
  Inline,
  PageStyle,
  ParagraphStyle,
} from "../ir/types.js";
import type { Journal } from "../diagnostics.js";
import type { Captions } from "./captions.js";
import type { Formulas } from "./formulas.js";
import type { Pictures } from "./pictures.js";
import type { PagedElement } from "./paged/tree.js";
import type { PrintedText, RawNode } from "./raw.js";
import type { Align } from "./layout.js";
import type { Look, LookPart } from "./printed/looks.js";
import type { Positioned, PrintedContext, PrintedLabel } from "./printed.js";
import type { PrintedContents } from "./contents.js";
import type { PrintedHeadingStyle } from "./heading-layout.js";

export interface FormattedBibliography {
  readonly title?: Inline[];
  readonly entries: BibliographyEntry[];
}

export interface PrintedReference {
  readonly text: string;
  /**
   * Its mark and the footnote, where the citation style cites in one; null
   * where what that says is not known, as without a layout.
   */
  readonly note?: PagedElement | null;
}

/**
 * What the probes saw Typst print, consumed in document order: the content
 * tree and the probe records list references, citations and bibliographies
 * in the same order, so the n-th record for a key belongs to the n-th
 * reference to it.
 */
export interface ReadState {
  /** What each `@label` reference printed, by target. */
  readonly refs: Map<string, PrintedReference[]>;
  /** What each explicit `cite(...)` printed, by key. */
  readonly cites: Map<string, PrintedReference[]>;
  readonly bibliographies: FormattedBibliography[];
  readonly captions: Captions;
  readonly enums: Queue<PrintedEnum>;
  /** Marker of each bullet list's items. */
  readonly bullets: Queue<PrintedBullets>;
  readonly headings: Queue<
    Numbered & {
      readonly key: string;
      readonly page?: string;
      /** Where on which page Typst began to set it. */
      readonly at?: PlacedAt;
    }
  >;
  readonly equations: Queue<Numbered>;
  /** The body of each formula as the layout tells it, with its styles. */
  readonly formulas: Formulas;
  readonly outlineTitles: Queue<string>;
  /**
   * How deep each outline goes, where the document says so, and the space
   * between its lines, in points.
   */
  readonly outlines: Queue<{
    readonly depth?: number;
    readonly leading?: number;
  }>;
  /** Number of the page each bibliography starts on. */
  readonly bibliographyPages: Queue<string>;
  /** The size Typst gave each picture, in the order of the tree. */
  readonly images: Queue<LaidOutImage>;
  /** Where each raw block's lines are set, in the order of the tree. */
  readonly raws: Queue<LaidOutRaw>;
  /** Each figure's kind and the page it is on, in document order. */
  readonly figures: Queue<{
    readonly kind: string;
    readonly page?: string;
    readonly breakable: boolean;
    readonly number?: string;
    /** Whether Typst numbers it. */
    readonly numbered: boolean;
  }>;
  /** Pictures their path does not lead to from the document's folder. */
  readonly pictures: Pictures;
  /** The columns each table and grid was laid out with, set rules applied. */
  readonly grids: readonly LaidOutGrid[];
  /** Grids already matched to a table or grid read. */
  readonly gridsTaken: Set<LaidOutGrid>;
  /** Settings each heading was laid out with. */
  readonly headingStyles: Queue<PrintedHeadingStyle>;
  /** Whether links to addresses were printed like the text around them. */
  readonly plainLinks: boolean;
  /** Page breaks Typst skips where the page is still empty. */
  readonly weakBreaks: WeakSet<Block>;
  /** Where each paragraph was laid out, with its settings. */
  readonly paragraphs: readonly ParagraphAt[];
  /** Where each table and grid cell was laid out. */
  readonly cells: readonly CellAt[];
  /** Settings of most paragraphs. */
  readonly body: ParagraphStyle | undefined;
  /** Size and margins of most pages. */
  readonly page: PageStyle | undefined;
  /** Size and margins of each page with a paragraph or an `align` on it. */
  readonly pageStyles: ReadonlyMap<number, PageStyle>;
  /** The tables of contents Typst printed. */
  readonly contents: PrintedContents;
  /** Whether the title of each outline is to be written in capitals. */
  readonly titleCapitals: Queue<{ readonly capitals?: boolean }>;
  /** Where the items of each list stand, in the order of the tree. */
  readonly lists: Queue<LaidOutList>;
  /** Where to note what is not carried over. */
  readonly journal: Journal | undefined;
  /** Settings most headings of each level share. */
  readonly levelStyles: readonly HeadingStyle[];
  /** What each `context` and `layout` printed, by its node. */
  readonly contexts: ReadonlyMap<RawNode, PrintedContext>;
  /** What each of them laid out, where the layout tells it. */
  readonly drawn: ReadonlyMap<RawNode, PagedElement>;
  /** How a printed piece looks, where it is set apart from body text. */
  readonly lookOf: (piece: PrintedText) => Look | undefined;
  /** How text set apart from the body text looks, by its node. */
  readonly looks: ReadonlyMap<RawNode, Look>;
  /** The parts of text that does not look the same all through, by node. */
  readonly parts: ReadonlyMap<RawNode, readonly LookPart[]>;
  /** The mark each `smartquote` printed, by node. */
  readonly quotes: ReadonlyMap<RawNode, string>;
  /** Height of vertical spacing, by its node. */
  readonly spacings: ReadonlyMap<RawNode, number>;
  readonly pitches: ReadonlyMap<RawNode, number>;
  /** Where each `text` node was printed, for those matched. */
  readonly positions: ReadonlyMap<RawNode, Positioned>;
  /** Text printed in front of each matched `text` node, by node. */
  readonly prefixes: ReadonlyMap<RawNode, string>;
  /** What was printed for each figure without a caption. */
  readonly labels: ReadonlyMap<RawNode, PrintedLabel>;
  /**
   * Height of the body font's capitals per point of size: a printed piece
   * of text sits at the top of its line, this far above the baseline.
   */
  readonly capHeight: number | undefined;
  /** Every line Typst set, by page. */
  readonly lines: ReadonlyMap<number, readonly PrintedLine[]>;
  /** Lines each block read so far was printed on, by block. */
  readonly extents: WeakMap<Block, Extent>;
  /** Where Typst began to set each heading. */
  readonly headingPlaces: WeakMap<Block, PlacedAt>;
  /** How each heading's text was printed, in document order. */
  readonly headingLooks: HeadingLook[];
  /** Set while reading a heading, whose text is taken as written. */
  plain?: boolean | undefined;
  /** Alignment set by the enclosing `align` or table cell, while reading it. */
  align?: Alignment | undefined;
  /** Where the last paragraph of more lines in an `align` to the middle is. */
  longAt?: { readonly page: number; readonly x: number } | undefined;
  /** Left padding of the enclosing `pad`s, in points, while reading them. */
  inset?: number | undefined;
  /** Right padding of the enclosing `pad`s, in points. */
  insetRight?: number | undefined;
  /** Whether what is read is a quote set as a block. */
  inQuote?: boolean | undefined;
  /** Width in points a `block` around what is read gives it. */
  within?: number | undefined;
  /** Whether what is read is the body of a figure. */
  inFigure?: boolean | undefined;
  /** Whether what is read is an item of a list. */
  inItem?: boolean | undefined;
  /** The numbers of the enum items around what is read. */
  itemNumbers?: readonly number[] | undefined;
  /** Whether the text read is in a table cell. */
  inCell?: boolean | undefined;
  /** Where the text of the cell read starts on its page, inside its inset. */
  cellLeft?: number | undefined;
  /** Just above the top of the cell being read, in points. */
  cellTop?: number | undefined;
  /** Leading of the cell read, which text alone in it is set with. */
  cellLeading?: number | undefined;
}

/**
 * A line Typst set: its page, the place of its number in the margin, which
 * tells its column, and its baseline, in points from the page's top left.
 */
export interface PrintedLine {
  readonly page: number;
  readonly x: number;
  readonly baseline: number;
  /** Where its text starts and ends, where the layout tells. */
  readonly left?: number;
  readonly right?: number;
  /** Whether it ends in a hyphen Typst added in a word. */
  readonly broken?: true;
}

/** A place on a page, by its height alone. */
export type PlacedAt = Pick<PrintedLine, "page" | "baseline">;

/** An enum as a probe or the layout tells it. */
export interface PrintedEnum {
  /** The markers of its items; a probe tells them as for one not nested. */
  readonly markers: readonly string[];
  /** Its numbering, where that is a pattern. */
  readonly pattern?: string;
  /** The numbers of its items, where a probe tells the enum. */
  readonly numbers?: readonly number[];
  /** Whether a marker holds the numbers of the items around it too. */
  readonly full?: boolean;
}

/** The marker of a bullet list, and how many items it has. */
export interface PrintedBullets {
  readonly marker: string;
  readonly items: number;
}

/** Where the markers and the text of a list's items start, in points. */
export interface LaidOutList {
  readonly ordered: boolean;
  readonly items?: number;
  readonly marker?: number;
  readonly text?: number;
  readonly at?: { readonly page: number; readonly y: number };
}

/**
 * Where a paragraph starts, the top left of its first line, and the
 * settings it was laid out with, whichever set rule gave them.
 */
export interface ParagraphAt {
  readonly page: number;
  readonly x: number;
  readonly y: number;
  readonly firstLineIndent?: number;
  readonly indentAll?: boolean;
  readonly justify?: boolean;
  readonly leading?: number;
  readonly align?: Alignment;
  readonly hyphenate?: boolean;
  readonly tracking?: number;
}

/** A picture's size as Typst laid it out, in points. */
export interface LaidOutImage {
  readonly source: string;
  readonly width: number;
  readonly height: number;
  /** Where its top is set, and its left edge. */
  readonly at?: { readonly page: number; readonly y: number };
  readonly x?: number;
}

/**
 * Where a table or grid cell was laid out: the top left of its slot, inside
 * the gutter and outside its inset, with its column and row.
 */
export interface CellAt {
  readonly page: number;
  readonly x: number;
  readonly y: number;
  readonly leading?: number;
  readonly column: number;
  readonly row: number;
  /** How its content is aligned, whichever rule set it. */
  readonly set?: Align;
  /** The alignment around it, which a cell without one of its own takes. */
  readonly around?: Alignment;
  /** The colour behind it, as `rrggbb`. */
  readonly fill?: string;
}

/**
 * The first line a block's text was printed on, and the line its last piece
 * of text starts on; that piece may run on over more lines. `first` is
 * absent where something without text, such as a picture, may sit above.
 */
/** Where Typst set a raw block's lines. */
export interface LaidOutRaw {
  /** Distance between their baselines, where it has more than one. */
  readonly pitch?: number;
  readonly first?: { readonly page: number; readonly y: number };
  readonly last?: { readonly page: number; readonly y: number };
  readonly frame?: boolean;
  /** Colour behind it, `null` when there is none. */
  readonly fill?: string | null;
}

export interface Extent {
  readonly first?: PrintedLine;
  readonly last: PrintedLine;
  /**
   * The last lines of the cells side by side at its end, as of a table's
   * last row, where it has more than one.
   */
  readonly tails?: readonly PrintedLine[];
  /** Line breaks in its text: it has at least one line more. */
  readonly breaks?: number;
  /** Size of its first piece of text, in points. */
  readonly size?: number;
}

/** Size and weight a heading's largest text was printed in. */
export interface HeadingLook {
  readonly level: number;
  readonly size: number;
  readonly weight?: number;
  /** Printed in capitals the text is not written in. */
  readonly caps?: true;
  /** Its colour, where not the body text's. */
  readonly color?: string;
}

/** A figure caption as Typst printed it, number and separator included. */
export interface PrintedCaption {
  /**
   * Printed text, without the spaces Typst keeps apart from text, with a
   * `GAP` in place of each formula and of the mark of a footnote.
   */
  readonly text: string;
  /** The kind of its figure. */
  readonly kind?: string;
  /** What its body is known by, see `keyOf`. */
  readonly key?: string;
  /** The separator a set rule gave, spaces included. */
  readonly separator?: string;
  readonly position?: "top" | "bottom";
  readonly align?: Alignment;
  readonly pitch?: number;
  readonly hyphenated?: boolean;
}

export interface Numbered {
  readonly number?: string;
  readonly label?: string;
}

/**
 * A table or grid as laid out: its kind, columns and number of children,
 * and its top left on the page.
 */
export interface LaidOutGrid extends ParagraphAt {
  readonly kind: string;
  readonly columns: unknown;
  readonly children: number;
  /** Inset of its cells, set rules applied. */
  readonly inset: unknown;
  /** Whether it is drawn without lines. */
  readonly bare: boolean;
}

/**
 * Probe records consumed in document order. `take` skips records that do
 * not match, for elements one side sees and the other does not (such as
 * content a template adds in a `context` block).
 */
export class Queue<T> {
  private next = 0;
  constructor(private readonly items: readonly T[] = []) {}

  take(matches: (item: T) => boolean = () => true): T | undefined {
    for (let index = this.next; index < this.items.length; index++) {
      if (matches(this.items[index]!)) {
        this.next = index + 1;
        return this.items[index];
      }
    }
    return undefined;
  }
}

/** The probe record for an element: by label when it has one, else by text. */
export function matching<T extends Numbered>(
  label: string | undefined,
  textMatches: (item: T) => boolean,
): (item: T) => boolean {
  return (item) => (label ? item.label === label : textMatches(item));
}
