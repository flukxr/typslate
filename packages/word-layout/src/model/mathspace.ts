/** Rule `formula-spacing`: the spaces between the parts of a formula are TeX's table of classes (The TeXbook, ch. 18). */
export type MathClass = "ord" | "op" | "bin" | "rel" | "open" | "close" | "punct" | "inner";

const ORDER: readonly MathClass[] = ["ord", "op", "bin", "rel", "open", "close", "punct", "inner"];
/** A row is the left part, a column the right one: 3, 4 and 5 eighteenths of an em. In scripts only the thin space of operators stays. */
const GAPS = ["03450003", "33050003", "44004004", "55005005", "00000000", "03450003", "33033333", "33453033"];

const RELATIONS = /[=<>≤≥≠≈≡∼≃→←↔⇒⇔∈∉⊂⊆∝≪≫∥]/u, OPERATORS = /[+\-−±∓×·⋅∙÷*∗∩∪∧∨⊕⊗]/u;
export const isRelation = (ch: string): boolean => RELATIONS.test(ch);
export const isOperator = (ch: string): boolean => OPERATORS.test(ch);

/** The class of a character; a comma or a dot between digits is part of the number. */
export function classOf(ch: string, before = "", after = ""): MathClass {
  if (isRelation(ch)) return "rel";
  if (isOperator(ch)) return "bin";
  if (/[([{⟨⌊⌈]/u.test(ch)) return "open";
  if (/[)\]}⟩⌋⌉!?]/u.test(ch)) return "close";
  if (/[,;:.]/.test(ch)) return /\d/.test(before) && /\d/.test(after) ? "ord" : ch === "." && !/\p{L}/u.test(after) ? "ord" : "punct";
  return /[…⋯]/u.test(ch) ? "inner" : "ord";
}

/** A sign of an operation without a neighbour on the left or right is an ordinary character: «−b», «(−b)», «= −b». The one that ends a formula stays an operation. */
export function settle(classes: readonly (readonly [MathClass, MathClass])[]): (readonly [MathClass, MathClass])[] {
  const out: (readonly [MathClass, MathClass])[] = [];
  classes.forEach(([left, right], i) => {
    const before = out[i - 1]?.[1], after = classes[i + 1]?.[0];
    const lonely = left === "bin" && (before === undefined || ["op", "bin", "rel", "open", "punct"].includes(before) || (after !== undefined && ["rel", "close", "punct"].includes(after)));
    out.push(lonely ? ["ord", "ord"] : [left, right]);
  });
  return out;
}

/** The space between neighbours in shares of an em. */
export function gapOf(left: MathClass, right: MathClass, script: boolean): number {
  const gap = Number(GAPS[ORDER.indexOf(left)]![ORDER.indexOf(right)]);
  return script && !(gap === 3 && (left === "op" || right === "op") && left !== "punct" && right !== "inner" && left !== "inner") ? 0 : gap / 18;
}
