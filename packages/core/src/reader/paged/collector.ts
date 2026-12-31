/** What the collectors of the layout have in common. */
import type {
  TypstLayoutLink,
  TypstLayoutShape,
  TypstLayoutStart,
} from "@flukxr/typst-api";
import type { Open, PagedRun } from "./tree.js";

/** A run with the font it was printed in, as collectors see it. */
export interface LookedRun extends PagedRun {
  readonly font: string;
  readonly weight: number;
  readonly fill: string;
}

/**
 * Gathers what the probes would record of one kind of element from the
 * layout, as it goes through it.
 */
export interface Collector {
  /** An element begins, inside the elements of `stack`. */
  start(item: TypstLayoutStart, stack: readonly Open[]): void;
  /** A run of text in the flow, inside the elements of `stack`. */
  text(run: LookedRun, stack: readonly Open[]): void;
  /** A shape drawn on `page`, such as the frame of a block. */
  shape?(item: TypstLayoutShape, page: number): void;
  /** What the content just laid out leads to. */
  link?(item: TypstLayoutLink): void;
  /** The element `id` ends, or the document when none is given. */
  end(id?: string): void;
}
