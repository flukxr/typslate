import type { MathExpr, MathStyle } from "@typslate/core";
import {
  delimited,
  element,
  isOperator,
  isPrimes,
  joined,
  run,
  value,
} from "./math-xml.js";

/**
 * Office Math (OMML) for a formula, the form Word edits as an equation.
 *
 * `display` is `true` for a formula on its own line: sums and products then
 * take their limits above and below, as Typst sets them.
 */
export function ommlOf(expr: MathExpr, display: boolean): string {
  const lines = splitLines(expr);
  const aligned = lines.some((line) => line.some(isAlignPoint));
  const body =
    lines.length > 1 || aligned
      ? element(
          "m:eqArr",
          lines.map((line) => element("m:e", row(line, display))).join(""),
        )
      : row(lines[0] ?? [], display);
  return element("m:oMath", body, NAMESPACE);
}

/** A formula on a paragraph of its own. */
export function ommlParagraphOf(expr: MathExpr): string {
  return element(
    "m:oMathPara",
    ommlOf(expr, true).replace(NAMESPACE, ""),
    NAMESPACE,
  );
}

/**
 * A formula of one line on a paragraph of its own with its number, which
 * Word sets at the right margin when it follows "#" in an equation array.
 * The formula stays a displayed one, as it would not beside a tab and the
 * number in plain text, where Word sets it inline with limits at the side.
 */
export function ommlNumberedOf(
  expr: MathExpr,
  number: string,
): string | undefined {
  const lines = splitLines(expr);
  if (lines.length !== 1 || lines[0]!.some(isAlignPoint)) return undefined;
  return element(
    "m:oMathPara",
    element(
      "m:oMath",
      element(
        "m:eqArr",
        // Spread to the margins, as Word itself stores the numbered form
        element("m:eqArrPr", value("m:maxDist", "1")) +
          element("m:e", row(lines[0]!, true) + run("#") + run(number)),
      ),
    ),
    NAMESPACE,
  );
}

const NAMESPACE =
  ' xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"';

/** Large operators Word builds as n-ary operators, with their operand. */
const LARGE = new Set([..."∑∏∐⋂⋃⨀⨁⨂⨄⨆⋀⋁∫∬∭∮∯∰∱∲∳⨌"]);

const INTEGRALS = new Set([..."∫∬∭∮∯∰∱∲∳⨌"]);

/** Symbols that end the operand of a large operator. */
const OPERAND_END = new Set([..."+-−±∓=≠<>≤≥≈≡∼≃≅∝→←↔⇒⇐⇔,;:"]);

function splitLines(expr: MathExpr): MathExpr[][] {
  const children = expr.kind === "row" ? expr.children : [expr];
  const lines: MathExpr[][] = [[]];
  for (const child of children) {
    if (child.kind === "line-break") lines.push([]);
    else lines.at(-1)!.push(child);
  }
  return lines.filter((line, index) => line.length > 0 || index === 0);
}

const isAlignPoint = (expr: MathExpr) => expr.kind === "align-point";

function row(children: readonly MathExpr[], display: boolean): string {
  let out = "";
  let plain = "";
  let look: MathStyle | undefined;
  const flush = () => {
    if (plain) out += run(plain, "math", look);
    plain = "";
    look = undefined;
  };
  for (let index = 0; index < children.length; index++) {
    const child = children[index]!;
    const large = largeOperator(child);
    if (large) {
      // The operand runs up to the next relation, sum or separator
      let end = index + 1;
      while (end < children.length && !endsOperand(children[end]!)) end++;
      flush();
      out += nary(large, children.slice(index + 1, end), display);
      index = end - 1;
      continue;
    }
    // An operator such as sin or lim applies to what follows it
    const next = children[index + 1];
    if (isOperator(child) && next && !endsOperand(next)) {
      flush();
      out += element(
        "m:func",
        element("m:fName", node(child, display)) +
          element("m:e", node(next, display)),
      );
      index++;
      continue;
    }
    if (child.kind === "atom" && !child.upright) {
      if (!sameLook(look, child.style)) flush();
      look = child.style;
      plain += child.text;
      continue;
    }
    // Word lines the rows of an equation array up at an "&" written in the
    // run of the operator after it, as in "&="
    if (child.kind === "align-point") {
      if (look) flush();
      plain += "&";
      continue;
    }
    flush();
    out += node(child, display);
  }
  flush();
  return out;
}

const sameLook = (one: MathStyle = {}, other: MathStyle = {}): boolean =>
  one.alphabet === other.alphabet &&
  one.bold === other.bold &&
  one.italic === other.italic;

function node(expr: MathExpr, display: boolean): string {
  switch (expr.kind) {
    case "row":
      return row(expr.children, display);
    case "atom":
      return run(expr.text, expr.upright ? "text" : "math", expr.style);
    case "op":
      return run(expr.text, "upright", expr.style);
    case "frac":
      return element(
        "m:f",
        element("m:num", node(expr.num, display)) +
          element("m:den", node(expr.denom, display)),
      );
    case "attach":
      return attach(expr, display);
    case "root":
      return element(
        "m:rad",
        (expr.index ? "" : element("m:radPr", value("m:degHide", "1"))) +
          element("m:deg", expr.index ? node(expr.index, display) : "") +
          element("m:e", node(expr.radicand, display)),
      );
    case "delimited":
      return delimited(expr.open, expr.close, node(expr.body, display));
    case "matrix": {
      const columns = Math.max(1, ...expr.rows.map((cells) => cells.length));
      const matrix = element(
        "m:m",
        element(
          "m:mPr",
          element(
            "m:mcs",
            element(
              "m:mc",
              element(
                "m:mcPr",
                value("m:count", String(columns)) + value("m:mcJc", expr.align),
              ),
            ),
          ),
        ) +
          expr.rows
            .map((cells) =>
              element(
                "m:mr",
                Array.from({ length: columns }, (_, column) =>
                  element(
                    "m:e",
                    cells[column] ? node(cells[column], display) : "",
                  ),
                ).join(""),
              ),
            )
            .join(""),
      );
      return expr.open || expr.close
        ? delimited(expr.open, expr.close, matrix)
        : matrix;
    }
    case "binom":
      return delimited(
        "(",
        ")",
        element(
          "m:f",
          element("m:fPr", value("m:type", "noBar")) +
            element("m:num", node(expr.upper, display)) +
            element("m:den", node(expr.lower, display)),
        ),
      );
    case "accent":
      return element(
        "m:acc",
        element("m:accPr", value("m:chr", expr.accent)) +
          element("m:e", node(expr.base, display)),
      );
    case "line":
      return element(
        "m:bar",
        element(
          "m:barPr",
          value("m:pos", expr.position === "over" ? "top" : "bot"),
        ) + element("m:e", node(expr.body, display)),
      );
    case "brace": {
      const over = expr.position === "over";
      const brace = element(
        "m:groupChr",
        element(
          "m:groupChrPr",
          value("m:chr", expr.char) +
            value("m:pos", over ? "top" : "bot") +
            value("m:vertJc", over ? "bot" : "top"),
        ) + element("m:e", node(expr.body, display)),
      );
      if (!expr.annotation) return brace;
      return element(
        over ? "m:limUpp" : "m:limLow",
        element("m:e", brace) +
          element("m:lim", node(expr.annotation, display)),
      );
    }
    case "align-point":
      // Word lines the rows of an equation array up at "&"
      return run("&");
    case "line-break":
      return "";
  }
}

function attach(
  expr: Extract<MathExpr, { kind: "attach" }>,
  display: boolean,
): string {
  let base = node(expr.base, display);
  let { t, b } = expr;
  let { tr, br } = expr;
  // Limits go above and below an operator such as `lim`
  if (expr.base.kind === "op" && expr.base.limits) {
    if (b)
      base = element(
        "m:limLow",
        element("m:e", base) + element("m:lim", node(b, display)),
      );
    if (t)
      base = element(
        "m:limUpp",
        element("m:e", base) + element("m:lim", node(t, display)),
      );
    t = undefined;
    b = undefined;
  }
  // Primes follow the base as characters of their own
  if (tr && isPrimes(tr)) {
    base += run(tr.text);
    tr = undefined;
  }
  const sup = joined(t, tr);
  const sub = joined(b, br);
  let out = base;
  if (sup && sub)
    out = element(
      "m:sSubSup",
      element("m:e", out) +
        element("m:sub", node(sub, display)) +
        element("m:sup", node(sup, display)),
    );
  else if (sup)
    out = element(
      "m:sSup",
      element("m:e", out) + element("m:sup", node(sup, display)),
    );
  else if (sub)
    out = element(
      "m:sSub",
      element("m:e", out) + element("m:sub", node(sub, display)),
    );
  if (expr.tl || expr.bl)
    out = element(
      "m:sPre",
      element("m:sub", expr.bl ? node(expr.bl, display) : "") +
        element("m:sup", expr.tl ? node(expr.tl, display) : "") +
        element("m:e", out),
    );
  return out;
}

function nary(
  large: { char: string; sub?: MathExpr; sup?: MathExpr },
  operand: readonly MathExpr[],
  display: boolean,
): string {
  const under = display && !INTEGRALS.has(large.char);
  return element(
    "m:nary",
    element(
      "m:naryPr",
      value("m:chr", large.char) +
        value("m:limLoc", under ? "undOvr" : "subSup") +
        (large.sub ? "" : value("m:subHide", "1")) +
        (large.sup ? "" : value("m:supHide", "1")),
    ) +
      element("m:sub", large.sub ? node(large.sub, display) : "") +
      element("m:sup", large.sup ? node(large.sup, display) : "") +
      element("m:e", row(operand, display)),
  );
}

/** A large operator, alone or with scripts, such as `sum_(i=1)^n`. */
function largeOperator(
  expr: MathExpr,
): { char: string; sub?: MathExpr; sup?: MathExpr } | undefined {
  if (expr.kind === "atom" && LARGE.has(expr.text) && !expr.style)
    return { char: expr.text };
  if (
    expr.kind === "attach" &&
    expr.base.kind === "atom" &&
    LARGE.has(expr.base.text) &&
    !expr.base.style &&
    !expr.tl &&
    !expr.bl
  ) {
    const sub = joined(expr.b, expr.br);
    const sup = joined(expr.t, expr.tr);
    return {
      char: expr.base.text,
      ...(sub ? { sub } : {}),
      ...(sup ? { sup } : {}),
    };
  }
  return undefined;
}

function endsOperand(expr: MathExpr): boolean {
  return (
    expr.kind === "align-point" ||
    expr.kind === "line-break" ||
    (expr.kind === "atom" && !expr.upright && OPERAND_END.has(expr.text)) ||
    largeOperator(expr) !== undefined
  );
}
