/** Inlines: what stands in a line of text. */
import type { MathNode } from "./math.js";

export type Inline =
  | Text
  | Strong
  | Emph
  | Styled
  | InlineCode
  | Link
  | Ref
  | InlineMath
  | Footnote
  | LineBreak
  | Fill
  | PageNumber
  | RunningHeading;

export interface Text {
  readonly type: "text";
  readonly text: string;
}

export interface Strong {
  readonly type: "strong";
  readonly content: readonly Inline[];
}

export interface Emph {
  readonly type: "emph";
  readonly content: readonly Inline[];
}

/**
 * Text set apart from the body text around it, by `text(..)` or a template:
 * a weight, style, size or colour of its own. Strong and emphasised text
 * keep their own types; text `upper` capitalises is written in capitals.
 */
export interface Styled {
  readonly type: "styled";
  readonly style: RunStyle;
  readonly content: readonly Inline[];
}

export interface RunStyle {
  readonly bold?: true;
  readonly italic?: true;
  /** Font size, in points. */
  readonly size?: number;
  /** Colour as six hex digits, such as `ff4136`. */
  readonly color?: string;
  /**
   * Lowered or raised and made smaller, as `sub` and `super` set it. The
   * size, where given, is that of the text it stands by.
   */
  readonly script?: "sub" | "super";
}

export interface InlineCode {
  readonly type: "code";
  readonly text: string;
}

export interface Link {
  readonly type: "link";
  /**
   * The address, or `#label` for a place in the document. Empty where the
   * place has no label.
   */
  readonly url: string;
  readonly content: readonly Inline[];
}

export interface Ref {
  readonly type: "ref";
  readonly target: string;
  /**
   * What Typst printed for the reference, when the reader knows it (so far
   * citations). Empty when Typst printed nothing, as for every key of a
   * citation group but the first, which carries the whole group.
   */
  readonly text?: string;
}

/** The number of the page it is printed on, as in a page footer. */
export interface PageNumber {
  readonly type: "page-number";
  /** Set for how many pages there are instead, as the `4` of `1 / 4`. */
  readonly total?: true;
  /** Set for Roman numerals, small or capital. */
  readonly numerals?: "i" | "I";
}

/**
 * The heading a page is under, as a page header prints it: the first of its
 * level on the page, or else the last one before it.
 */
export interface RunningHeading {
  readonly type: "running-heading";
  readonly level: number;
  /** Set for its number instead of its text. */
  readonly number?: true;
  /** Set where it is printed in capitals the heading is not written in. */
  readonly upper?: true;
}

export interface InlineMath {
  readonly type: "math";
  readonly math: MathNode;
}

export interface Footnote {
  readonly type: "footnote";
  readonly content: readonly Inline[];
}

export interface LineBreak {
  readonly type: "line-break";
}

/**
 * Space that takes what is left of its line, as `h(1fr)` does: the text
 * after it goes to the right edge, or between two of them to the middle.
 */
export interface Fill {
  readonly type: "fill";
}
