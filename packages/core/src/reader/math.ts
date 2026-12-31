import type { MathAtom, MathExpr, MathStyle } from "../ir/types.js";
import { letterStyle, type LetterStyles } from "./math-letters.js";
import { differentialOf } from "./nodes.js";
import type { RawNode } from "./raw.js";

/**
 * The structure of a formula from the raw tree of its body, each letter with
 * the look the `styles` around it give it. Only a tree from the layout has
 * `styled` nodes: Typst's code does not see what styles content has.
 */
export function mathExprOf(
  value: unknown,
  styles: LetterStyles = {},
): MathExpr {
  const inner = (value: unknown) => mathExprOf(value, styles);
  const row = (children: readonly unknown[]) => rowOf(children, styles);
  if (Array.isArray(value)) return row(value);
  if (typeof value === "string") return atomOf(value, styles);
  if (typeof value === "number") return { kind: "atom", text: String(value) };
  if (!isNode(value)) return EMPTY;
  const fields = value.fields;
  switch (value.kind) {
    case "equation":
      return inner(fields.body);
    case "sequence":
      return row(arrayOf(fields.children));
    case "text":
      return atomOf(textOf(fields.text), styles);
    case "symbol":
      return symbolOf(textOf(fields.text), styles);
    case "op":
      return {
        kind: "op",
        text: textOf(fields.text),
        limits: fields.limits === true,
        ...lookOf(textOf(fields.text), styles, true),
      };
    case "frac":
      return {
        kind: "frac",
        num: inner(fields.num),
        denom: inner(fields.denom),
      };
    case "attach": {
      const scripts: Record<string, MathExpr> = {};
      for (const key of ["t", "b", "tr", "br", "tl", "bl"] as const)
        if (fields[key] !== undefined && fields[key] !== null)
          scripts[key] = inner(fields[key]);
      return { kind: "attach", base: inner(fields.base), ...scripts };
    }
    case "primes":
      return {
        kind: "atom",
        text: "′".repeat(typeof fields.count === "number" ? fields.count : 1),
      };
    case "root":
      return {
        kind: "root",
        radicand: inner(fields.radicand),
        ...(isPresent(fields.index) ? { index: inner(fields.index) } : {}),
      };
    case "lr":
      return delimitedOf(childrenOf(fields.body), styles);
    case "mat":
      return {
        kind: "matrix",
        rows: arrayOf(fields.rows).map((row) => arrayOf(row).map(inner)),
        ...delimitersOf(fields.delim, "("),
        align: "center",
      };
    case "vec":
      return {
        kind: "matrix",
        rows: arrayOf(fields.children).map((child) => [inner(child)]),
        ...delimitersOf(fields.delim, "("),
        align: "center",
      };
    case "cases": {
      const { open, close } = delimitersOf(fields.delim, "{");
      return {
        kind: "matrix",
        rows: arrayOf(fields.children).map((child) => [inner(child)]),
        ...(fields.reverse === true
          ? { open: "", close: CLOSING[open] ?? close }
          : { open, close: "" }),
        align: "left",
      };
    }
    case "binom":
      return {
        kind: "binom",
        upper: inner(fields.upper),
        lower: row(
          arrayOf(fields.lower).flatMap((item, index) =>
            index === 0 ? [item] : [",", item],
          ),
        ),
      };
    case "accent":
      return {
        kind: "accent",
        base: inner(fields.base),
        accent: textOf(fields.accent),
      };
    case "overline":
    case "underline":
      return {
        kind: "line",
        position: value.kind === "overline" ? "over" : "under",
        body: inner(fields.body),
      };
    case "styled":
      return mathExprOf(fields.child, {
        ...styles,
        ...(typeof fields.bold === "boolean" ? { bold: fields.bold } : {}),
        ...(fields.italic !== undefined
          ? { italic: fields.italic as boolean | null }
          : {}),
        ...(fields.variant !== undefined
          ? { variant: fields.variant as string | null }
          : {}),
      });
    case "class":
      return mathExprOf(
        fields.body,
        differentialOf(value) ? { ...styles, italic: false } : styles,
      );
    case "align-point":
      return { kind: "align-point" };
    case "linebreak":
      return { kind: "line-break" };
    case "h":
    case "space":
      return EMPTY;
  }
  const brace = BRACES[value.kind];
  if (brace)
    return {
      kind: "brace",
      position: value.kind.startsWith("over") ? "over" : "under",
      char: brace,
      body: inner(fields.body),
      ...(isPresent(fields.annotation)
        ? { annotation: inner(fields.annotation) }
        : {}),
    };
  // Wrappers whose effect has no counterpart here (`limits`,
  // `cancel` and the like): keep what they wrap
  for (const key of ["body", "child", "children", "text"])
    if (fields[key] !== undefined) return inner(fields[key]);
  return EMPTY;
}

const EMPTY: MathExpr = { kind: "row", children: [] };

const BRACES: Readonly<Record<string, string>> = {
  overbrace: "⏞",
  underbrace: "⏟",
  overbracket: "⎴",
  underbracket: "⎵",
  overparen: "⏜",
  underparen: "⏝",
  overshell: "⏠",
  undershell: "⏡",
};

/** Closing delimiter of each opening one. */
const CLOSING: Readonly<Record<string, string>> = {
  "(": ")",
  "[": "]",
  "{": "}",
  "|": "|",
  "‖": "‖",
  "⟨": "⟩",
  "⌊": "⌋",
  "⌈": "⌉",
  "⟦": "⟧",
};
const OPENING = new Set(Object.keys(CLOSING));
const CLOSERS = new Set(Object.values(CLOSING));

/**
 * The delimiters of a matrix, vector or cases: one opening delimiter, a pair,
 * or none. Without a `delim` field Typst uses its default, unless a set rule
 * changed it, which the tree does not show.
 */
function delimitersOf(
  delim: unknown,
  fallback: string,
): { open: string; close: string } {
  if (delim === undefined) return { open: fallback, close: CLOSING[fallback]! };
  if (delim === null) return { open: "", close: "" };
  if (Array.isArray(delim))
    return { open: textOf(delim[0]), close: textOf(delim[1]) };
  const open = textOf(delim);
  return { open, close: CLOSING[open] ?? open };
}

/** `lr` content keeps its delimiters as its first and last child. */
function delimitedOf(
  children: readonly unknown[],
  styles: LetterStyles,
): MathExpr {
  const items = children.filter(
    (child) => !(isNode(child) && child.kind === "space"),
  );
  const first = items[0];
  const last = items.at(-1);
  const open = isNode(first) ? textOf(first.fields.text) : "";
  const close =
    items.length > 1 && isNode(last) ? textOf(last.fields.text) : "";
  const hasOpen = OPENING.has(open) || CLOSERS.has(open);
  const hasClose = CLOSERS.has(close) || OPENING.has(close);
  if (!hasOpen && !hasClose) return rowOf(children, styles);
  return {
    kind: "delimited",
    open: hasOpen ? open : "",
    close: hasClose ? close : "",
    body: rowOf(
      items.slice(hasOpen ? 1 : 0, hasClose ? items.length - 1 : items.length),
      styles,
    ),
  };
}

/**
 * A row of children, nested rows flattened. Spaces between symbols are
 * spacing Typst decides itself; next to quoted text they are part of the
 * text, as in `1 "если" x`.
 */
function rowOf(children: readonly unknown[], styles: LetterStyles): MathExpr {
  const out: MathExpr[] = [];
  let pendingSpace = false;
  for (const child of children) {
    if (isNode(child) && child.kind === "space") {
      const previous = out.at(-1);
      if (previous && isText(previous))
        out[out.length - 1] = padded(previous, "end");
      else pendingSpace = true;
      continue;
    }
    let expr = mathExprOf(child, styles);
    if (expr.kind === "row" && expr.children.length === 0) continue;
    if (pendingSpace && isText(expr) && out.length > 0)
      expr = padded(expr, "start");
    pendingSpace = false;
    if (expr.kind === "row") out.push(...expr.children);
    else out.push(expr);
  }
  return out.length === 1 ? out[0]! : { kind: "row", children: out };
}

function isText(expr: MathExpr): expr is MathAtom & { upright: true } {
  return expr.kind === "atom" && expr.upright === true;
}

function padded(atom: MathAtom, side: "start" | "end"): MathAtom {
  const text = side === "start" ? ` ${atom.text}` : `${atom.text} `;
  return { ...atom, text: text.replace(/ {2,}/g, " ") };
}

/** Quoted text is set upright; numbers and single symbols are not. */
function atomOf(text: string, styles: LetterStyles): MathAtom {
  return [...text].length > 1 && /\p{L}/u.test(text)
    ? { kind: "atom", text, upright: true, ...lookOf(text, styles, true) }
    : symbolOf(text, styles);
}

const symbolOf = (text: string, styles: LetterStyles): MathAtom => ({
  kind: "atom",
  text,
  ...lookOf(text, styles, false),
});

/** The look of text by the first letter or digit in it. */
function lookOf(
  text: string,
  styles: LetterStyles,
  upright: boolean,
): { style?: MathStyle } {
  const letter = /[\p{L}\p{N}]/u.exec(text)?.[0] ?? [...text][0] ?? "";
  const style = letterStyle(letter, styles, upright);
  return style ? { style } : {};
}

function textOf(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  if (Array.isArray(value)) return value.map(textOf).join("");
  if (!isNode(value)) return "";
  if (value.kind === "space") return " ";
  for (const key of ["text", "children", "body", "child"])
    if (value.fields[key] !== undefined) return textOf(value.fields[key]);
  return "";
}

/** Children of a sequence, or the value alone. */
function childrenOf(value: unknown): readonly unknown[] {
  return isNode(value) && value.kind === "sequence"
    ? arrayOf(value.fields.children)
    : arrayOf(value);
}

function arrayOf(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? value : value === undefined ? [] : [value];
}

function isPresent(value: unknown): boolean {
  return value !== undefined && value !== null;
}

function isNode(value: unknown): value is RawNode {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { kind?: unknown }).kind === "string" &&
    typeof (value as { fields?: unknown }).fields === "object"
  );
}
