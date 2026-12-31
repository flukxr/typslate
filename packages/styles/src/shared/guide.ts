/** What a guide sets, as data: the code of this folder works by it. */
import type {
  Alignment,
  DocumentStyle,
  Heading,
  HeadingStyle,
  IrDocument,
  PageStyle,
  ParagraphStyle,
  TableTextStyle,
} from "@typslate/core";
import type { Of } from "./kinds.js";
import type { Word } from "./words.js";

export interface Guide {
  readonly style: GuideStyle;
  /** The header or footer with the page number. */
  readonly furniture: Pick<IrDocument, "header" | "footer">;

  /** The empty line around figures, tables, listings and formulas. */
  readonly blankLine: Of<"spacing">;
  readonly titlePage: {
    /** Size of its text that sets none of its own. */
    readonly size: number;
    /** Whether page numbers start right after it, or with the text. */
    readonly numbersFollow: boolean;
  };

  readonly parts: readonly Part[];
  readonly headings: {
    /** Which of level 1 are in capitals: all, those without a number, none. */
    readonly capitals: "all" | "unnumbered" | "none";
    /** How a numbered one of level 1 differs from one without a number. */
    readonly chapter?: Heading["style"];
    /** They are numbered down to this level. */
    readonly numberedLevels: number;
    /** Whether one of several lines has single spacing. */
    readonly solid: boolean;
    /** Whether their space is that of a heading or empty line next to them. */
    readonly sharedSpace?: true;
  };
  /** The table of contents: its title and the deepest level it lists. */
  readonly outline: { readonly title: string; readonly depth: number };
  /** Title of the list of sources. */
  readonly sources: string;
  readonly appendices: {
    /** The word above the name of an appendix. */
    readonly title: string;
    /** Their letters, in order; numbers follow when these run out. */
    readonly letters: readonly string[];
    /** Where the word and the letter stand. */
    readonly align: Alignment;
    /** Between them and the name in the table of contents. */
    readonly separator: string;
  };

  /** Whether figures and formulas are numbered within chapters. */
  readonly numberedByChapter: boolean;
  /** Kinds, `formula` too, the only one of which goes without a number. */
  readonly soleUnnumbered: readonly string[];
  /** Whether «где» below a formula starts at the margin. */
  readonly flushExplanations: boolean;
  /** What is numbered besides formulas, by the kind Typst gives figures. */
  readonly kinds: Readonly<Record<string, Kind>>;
  /** Between the number of a figure and its name. */
  readonly captionSeparator: string;
  readonly tables: {
    /** Whether a narrower one is widened to the text. */
    readonly wide: boolean;
    /** Where the first cells of rows stand, if the guide says. */
    readonly rowHeadings?: Alignment;
    /** In place of what an empty cell leaves out. */
    readonly emptyCell: string;
  };
  /** Marker of the items of a list that is not numbered. */
  readonly marker: string;
  /** Letters of the items of a numbered list. */
  readonly itemLetters: readonly string[];
  /**
   * The most lines of code that stand in the text: a longer listing goes to
   * an appendix, without a frame.
   */
  readonly listingLines?: number;
}

/** The look of the document, with what the shared code measures by. */
export interface GuideStyle extends DocumentStyle {
  readonly page: PageStyle;
  readonly body: ParagraphStyle & { readonly size: number };
  readonly headings: readonly (HeadingStyle & { readonly below: number })[];
  readonly tables: TableTextStyle & { readonly size: number };
}

/** A part of the work known by its heading, which has no number. */
export interface Part {
  readonly name:
    | "assignment"
    | "performers"
    | "abstract"
    | "outline"
    | "introduction"
    | "conclusion"
    | "terms"
    | "sources"
    | "illustrations";
  readonly pattern: RegExp;
  /** What the guide calls it, where its name varies. */
  readonly title?: string;
  /** Whether the table of contents lists it. */
  readonly listed: boolean;
  /** The empty line between two in a row, which then share a sheet. */
  readonly sharesSheet?: Of<"spacing">;
  /** Whether paragraphs the author starts at the margin stay there. */
  readonly keepsFlush?: true;
  /** Its paragraphs that start at the margin. */
  readonly flush?: RegExp;
  /**
   * Set where its paragraphs are terms and what they mean, which start at the
   * margin: what stands between the two.
   */
  readonly termSeparator?: string;
}

export interface Kind {
  /** The word in captions. */
  readonly caption: string;
  /** The word in references. */
  readonly reference: Word;
  readonly captionPosition: "top" | "bottom";
  readonly captionAlign: Alignment;
}
