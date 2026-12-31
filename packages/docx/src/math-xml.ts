/** Pieces of Office Math markup. */
import type { MathAtom, MathExpr, MathStyle } from "@typslate/core";

export function isOperator(expr: MathExpr): boolean {
  return (
    expr.kind === "op" || (expr.kind === "attach" && expr.base.kind === "op")
  );
}

export function isPrimes(expr: MathExpr): expr is MathAtom {
  return expr.kind === "atom" && /^′+$/.test(expr.text);
}

export function joined(
  first: MathExpr | undefined,
  second: MathExpr | undefined,
): MathExpr | undefined {
  if (first && second) return { kind: "row", children: [first, second] };
  return first ?? second;
}

export function delimited(open: string, close: string, body: string): string {
  return element(
    "m:d",
    element("m:dPr", value("m:begChr", open) + value("m:endChr", close)) +
      element("m:e", body),
  );
}

/**
 * A run of math text. Quoted text is set as ordinary upright text, spaces
 * kept; operator names upright; the rest as math, where Word sets letters
 * italic. `look` sets it apart from that.
 */
export function run(
  text: string,
  style: "math" | "upright" | "text" = "math",
  look?: MathStyle,
): string {
  const properties =
    style === "text"
      ? element("m:rPr", "<m:nor/>") + ordinaryLook(look)
      : style === "upright" || look
        ? element("m:rPr", mathLook(look))
        : "";
  return element(
    "m:r",
    properties + `<m:t xml:space="preserve">${escape(text)}</m:t>`,
  );
}

/** Alphabets as Word names them: it has one script for the two of Typst. */
const SCRIPTS = {
  "double-struck": "double-struck",
  fraktur: "fraktur",
  calligraphic: "script",
  script: "script",
  "sans-serif": "sans-serif",
  monospace: "monospace",
} as const;

function mathLook({ alphabet, bold, italic }: MathStyle = {}): string {
  return (
    (alphabet ? value("m:scr", SCRIPTS[alphabet]) : "") +
    value("m:sty", bold ? (italic ? "bi" : "b") : italic ? "i" : "p")
  );
}

/** Ordinary text has the bold and the italic of ordinary text. */
function ordinaryLook({ bold, italic }: MathStyle = {}): string {
  const look = (bold ? "<w:b/>" : "") + (italic ? "<w:i/>" : "");
  return look ? element("w:rPr", look) : "";
}

export function element(
  name: string,
  content: string,
  attributes = "",
): string {
  return content
    ? `<${name}${attributes}>${content}</${name}>`
    : `<${name}${attributes}/>`;
}

export function value(name: string, val: string): string {
  return `<${name} m:val="${escape(val)}"/>`;
}

function escape(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
