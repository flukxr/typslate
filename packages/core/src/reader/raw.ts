/** What the reader gets from Typst, before it is made into a document. */
import type { TypstWorldOptions } from "@flukxr/typst-api";
import type { PagedLayout } from "./paged/tree.js";
import type { Pictures } from "./pictures.js";

/**
 * A node of the raw tree produced by WALK_EXPRESSION. Element fields live in
 * `fields`, apart from `kind`, because elements have fields of any name
 * (`figure` has its own `kind`).
 */
export interface RawNode {
  readonly kind: string;
  readonly fields: Readonly<Record<string, unknown>>;
  readonly label?: string;
}

/**
 * A record one of the PROBES left while Typst laid the document out: what it
 * printed that the content tree does not hold. `k` names the record; the
 * other fields depend on it.
 */
export interface Probe {
  readonly k: string;
  readonly [field: string]: unknown;
}

/**
 * A piece of text as Typst laid it out, or a marker (`k` other than `t`)
 * around output that repeats or formats text of its own: the outline,
 * bibliographies, references and citations, captions, and headings.
 */
export interface PrintedText {
  readonly k: string;
  readonly s?: string;
  /** Width of the text, in points. */
  readonly w?: number;
  /** Horizontal alignment it was set with, such as `center`. */
  readonly al?: string;
  /** Font weight, a name such as `bold` or a number. */
  readonly wt?: unknown;
  /** Whether it is set in italic or oblique. */
  readonly it?: boolean;
  /** Font size, in points. */
  readonly z?: number;
  /** Text colour, such as `#ff4136`, when it is a plain colour. */
  readonly fill?: string | null;
  /** Whether `upper` capitalises it: the tree holds the text as written. */
  readonly up?: boolean;
  /** Whether `lower` sets it in small letters, as `up` for `upper`. */
  readonly lo?: boolean;
  /**
   * For vertical spacing (`v`): its amount as Typst writes it, `1fr`. For the
   * mark of a caption: `top` or `bottom`.
   */
  readonly a?: string;
  /** For the mark of a caption: the kind of its figure. */
  readonly of?: string;
  /** For vertical spacing of a fixed length: that length, in points. */
  readonly pt?: number | null;
  /** Page it is on, counted from 1. */
  readonly page: number;
  /** Position on the page, in points from the top left corner. */
  readonly x: number;
  readonly y: number;
  /** Value of the page counter on that page. */
  readonly n?: number;
  /**
   * For text a layout adapter reports outside the flow: the kind of
   * artifact it is in, `header`, `footer` or `other`.
   */
  readonly art?: string;
  /**
   * For a line a layout adapter reports (`ln`): where its text starts and
   * ends, in points from the left; `x` is the edge of its column.
   */
  readonly l?: number;
  readonly r?: number;
  /** For a line: whether it ends in a hyphen Typst added in a word. */
  readonly br?: boolean;
}

export interface RawDocument {
  readonly root: RawNode;
  /** Probe records in the order Typst laid them out. */
  readonly probes: readonly Probe[];
  /** Every piece of text Typst printed, in the order it laid them out. */
  readonly texts?: readonly PrintedText[];
  /**
   * Whether `texts` come from the layout: runs of text as Typst set them on
   * lines, rather than one record for each piece of the content tree.
   */
  readonly textsLaidOut?: boolean;
  readonly typstVersion: string;
  readonly sourcePath: string;
  /** Pictures their path does not lead to from the document's folder. */
  readonly pictures?: Pictures;
  /** The document as Typst laid it out, when a layout adapter could read it. */
  readonly layout?: PagedLayout;
}

export interface ReadOptions extends Pick<
  TypstWorldOptions,
  "inputs" | "fontPaths" | "packagePath" | "packageCachePath"
> {
  /** Project root; defaults to the directory of the input file. */
  readonly root?: string;
  /** Typst executable; defaults to typst-api discovery. */
  readonly executable?: string;
  readonly signal?: AbortSignal;
  /**
   * The layout adapter for the Typst release in use (`typscope`); see
   * typst-api's `layout()`. Defaults to the `@flukxr/typscope` package
   * when it is installed.
   */
  readonly layoutExecutable?: string;
  /**
   * `false` to skip reading the document's layout. The layout shows what
   * evaluation cannot, such as the body a template lays out in a `context`
   * block; without it, or without an adapter for the Typst release in use,
   * the reader works from evaluation alone.
   */
  readonly layout?: boolean;
}
