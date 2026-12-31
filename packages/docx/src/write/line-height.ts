/** Lines that hold something taller than text. */
import type { Inline, MathExpr } from "@typslate/core";
import { tallLineOf } from "../style.js";
import { DocxState } from "./state.js";

/**
 * Line spacing a paragraph of `inlines` needs beyond its style's exact
 * pitch: "at least" when it holds taller content, else nothing.
 */
export function lineOf(state: DocxState, inlines: readonly Inline[]) {
  const body = state.style?.body;
  return isTall(inlines, body?.size) ? tallLineOf(body, body) : undefined;
}

/**
 * Whether `inlines` hold something taller than text of `size`: a formula
 * with stacked parts, or type set larger. Unknown sizes count as not
 * taller.
 */
export function isTall(
  inlines: readonly Inline[],
  size: number | undefined,
): boolean {
  return inlines.some((inline) => {
    switch (inline.type) {
      case "math":
        return isTallMath(inline.math.expr);
      case "styled":
        return (
          (size !== undefined &&
            inline.style.size !== undefined &&
            inline.style.size > size + 0.5) ||
          isTall(inline.content, size)
        );
      case "strong":
      case "emph":
        return isTall(inline.content, size);
      default:
        return false;
    }
  });
}

/**
 * Whether a formula rises above a line of text: fractions, matrices,
 * binomials, roots, braces, and a base with more than one script. A single
 * script, as in `x^2`, stays within the line.
 */
function isTallMath(expr: MathExpr): boolean {
  switch (expr.kind) {
    case "frac":
    case "matrix":
    case "binom":
    case "root":
    case "brace":
    case "line-break":
      return true;
    case "attach": {
      const scripts = [expr.t, expr.b, expr.tr, expr.br, expr.tl, expr.bl];
      return (
        scripts.filter((part) => part !== undefined).length > 1 ||
        [expr.base, ...scripts].some(
          (part) => part !== undefined && isTallMath(part),
        )
      );
    }
    case "row":
      return expr.children.some(isTallMath);
    case "delimited":
    case "line":
      return isTallMath(expr.body);
    case "accent":
      return isTallMath(expr.base);
    default:
      return false;
  }
}
