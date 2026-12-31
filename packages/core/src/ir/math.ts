/** Formulas. */

/**
 * A formula. `text` is a readable linear form every writer can fall back to,
 * written in Typst's own math syntax where it has one; `expr` is its
 * structure, for writers that build real formulas (OMML, MathML).
 */
export interface MathNode {
  readonly text: string;
  readonly expr: MathExpr;
}

export type MathExpr =
  | MathRow
  | MathAtom
  | MathOperator
  | MathFraction
  | MathAttach
  | MathRoot
  | MathDelimited
  | MathMatrix
  | MathBinom
  | MathAccent
  | MathLine
  | MathBrace
  | MathAlignPoint
  | MathLineBreak;

export interface MathRow {
  readonly kind: "row";
  readonly children: readonly MathExpr[];
}

/** A symbol, number or piece of text. */
export interface MathAtom {
  readonly kind: "atom";
  readonly text: string;
  /** Text written in quotes, which Typst sets upright rather than italic. */
  readonly upright?: true;
  readonly style?: MathStyle;
}

/**
 * The look of letters set apart from the usual one of a formula: slanted
 * Latin and small Greek letters, all else upright.
 */
export interface MathStyle {
  readonly alphabet?:
    | "double-struck"
    | "fraktur"
    | "calligraphic"
    | "script"
    | "sans-serif"
    | "monospace";
  readonly bold?: true;
  /** Whether they are slanted; absent where the alphabet has one form. */
  readonly italic?: boolean;
}

/** A named operator such as `sin` or `lim`. */
export interface MathOperator {
  readonly kind: "op";
  readonly text: string;
  /** `true` when scripts go above and below it, as for `lim`. */
  readonly limits: boolean;
  readonly style?: MathStyle;
}

export interface MathFraction {
  readonly kind: "frac";
  readonly num: MathExpr;
  readonly denom: MathExpr;
}

/**
 * Scripts around a base, by Typst's names: `t` and `b` go above and below
 * (or right, for bases without limits), `tr`/`br`/`tl`/`bl` at the corners.
 */
export interface MathAttach {
  readonly kind: "attach";
  readonly base: MathExpr;
  readonly t?: MathExpr;
  readonly b?: MathExpr;
  readonly tr?: MathExpr;
  readonly br?: MathExpr;
  readonly tl?: MathExpr;
  readonly bl?: MathExpr;
}

export interface MathRoot {
  readonly kind: "root";
  readonly radicand: MathExpr;
  readonly index?: MathExpr;
}

/** Content between stretching delimiters; either may be empty. */
export interface MathDelimited {
  readonly kind: "delimited";
  readonly open: string;
  readonly close: string;
  readonly body: MathExpr;
}

/** `mat`, `vec` and `cases`: rows of cells between delimiters. */
export interface MathMatrix {
  readonly kind: "matrix";
  readonly rows: readonly (readonly MathExpr[])[];
  readonly open: string;
  readonly close: string;
  readonly align: "left" | "center";
}

export interface MathBinom {
  readonly kind: "binom";
  readonly upper: MathExpr;
  readonly lower: MathExpr;
}

export interface MathAccent {
  readonly kind: "accent";
  readonly base: MathExpr;
  /** The accent character, such as U+0302 for a hat. */
  readonly accent: string;
}

/** `overline` and `underline`. */
export interface MathLine {
  readonly kind: "line";
  readonly position: "over" | "under";
  readonly body: MathExpr;
}

/** `overbrace`, `underbracket` and the like, with an optional annotation. */
export interface MathBrace {
  readonly kind: "brace";
  readonly position: "over" | "under";
  /** The brace character, such as `⏟`. */
  readonly char: string;
  readonly body: MathExpr;
  readonly annotation?: MathExpr;
}

/** `&`: where the lines of a multi-line formula line up. */
export interface MathAlignPoint {
  readonly kind: "align-point";
}

/** `\`: the end of a line of a multi-line formula. */
export interface MathLineBreak {
  readonly kind: "line-break";
}
