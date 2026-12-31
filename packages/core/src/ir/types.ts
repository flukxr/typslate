import type { Block } from "./blocks.js";
import type { Inline } from "./inlines.js";
import type { Alignment, DocumentStyle } from "./style.js";

export * from "./style.js";
export * from "./blocks.js";
export * from "./inlines.js";
export * from "./math.js";

/**
 * typslate IR: the stable document model between the Typst reader and writers.
 *
 * Writers depend only on this module, never on Typst's own content tree, so a
 * Typst release that renames element fields is absorbed by the reader alone.
 * Breaking changes to these types bump IR_VERSION.
 */
export const IR_VERSION = 0;

export interface IrDocument {
  readonly version: typeof IR_VERSION;
  readonly blocks: readonly Block[];
  readonly meta: DocumentMeta;
  /** Page and text settings Typst laid the document out with. */
  readonly style?: DocumentStyle;
  /** What Typst printed above the text of each page. */
  readonly header?: Furniture;
  /** What Typst printed below the text of each page. */
  readonly footer?: Furniture;
}

/**
 * A page header or footer. Typst can print something different on every
 * page; this keeps what most pages print and, when it differs, the first
 * page's own, as a title page often has.
 */
export interface Furniture {
  /** The first page's, when it differs from the rest; empty when it has none. */
  readonly first?: FurnitureLine;
  /** What the other pages print; missing when they print nothing. */
  readonly rest?: FurnitureLine;
}

export interface FurnitureLine {
  readonly content: readonly Inline[];
  readonly align?: Alignment;
}

export interface DocumentMeta {
  /** Upstream Typst version that evaluated the document, e.g. `0.15.1`. */
  readonly typstVersion: string;
  /** Absolute path of the source file, when the document came from a file. */
  readonly sourcePath?: string;
}
