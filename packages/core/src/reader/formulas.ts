/** Formulas, with the styles only the layout tells. */
import type { MathNode } from "../ir/types.js";
import { mathExprOf } from "./math.js";
import { differentialOf, field, isNode, plainText } from "./nodes.js";
import type { RawNode } from "./raw.js";
import type { ReadState } from "./state.js";

/** The styles a `styled` node of a formula may set, as the layout has them. */
const LETTERS = ["bold", "italic", "variant"] as const;

/**
 * The formulas the layout printed, each the body of an equation with its
 * styles. Typst's evaluation tells the same bodies with whether they are
 * styled but not how, so a formula is found by its text and by that: the
 * next such one, or else, as a footnote's come after the page's, any one not
 * taken yet.
 */
export class Formulas {
  private readonly items: {
    readonly text: string;
    readonly styled: boolean;
    readonly body: RawNode;
    taken: boolean;
  }[];
  private next = 0;
  /** The formulas read, by their equation: some are read more than once. */
  readonly read = new WeakMap<RawNode, MathNode>();

  constructor(bodies: readonly RawNode[]) {
    this.items = bodies.map((body) => ({
      text: textOf(bare(body)),
      styled: hasStyles(body),
      body,
      taken: false,
    }));
  }

  take(body: RawNode | undefined): RawNode | undefined {
    const text = textOf(body);
    const styled = hasStyles(body);
    const free = (from: number) =>
      this.items.findIndex(
        (item, index) =>
          index >= from &&
          !item.taken &&
          item.text === text &&
          item.styled === styled,
      );
    const ahead = free(this.next);
    const index = ahead < 0 ? free(0) : ahead;
    const item = this.items[index];
    if (!item) return undefined;
    item.taken = true;
    this.next = index + 1;
    return item.body;
  }
}

/**
 * The formula of an equation, noting the styles in it that are left out.
 * With `fromLayout` the equation is one of the layout, styles and all.
 */
export function formulaOf(
  state: ReadState,
  node: RawNode,
  fromLayout = false,
): MathNode {
  const known = state.formulas.read.get(node);
  if (known) return known;
  const evaluated = field(node, "body");
  const taken = state.formulas.take(
    fromLayout && evaluated ? bare(evaluated) : evaluated,
  );
  const laid = fromLayout ? evaluated : taken;
  const missed = laid ? hasOtherStyles(laid) : hasStyles(evaluated);
  if (missed)
    state.journal?.approximated(
      "math-style",
      laid
        ? "the size, colour or alphabet of part of a formula is not carried over"
        : "part of a formula is styled, as by bold or bb: how is told only by the layout adapter, typscope, so it is written as plain letters",
      { element: "equation", sample: plainText(evaluated) },
    );
  if (some(evaluated, ({ kind }) => kind === "context"))
    state.journal?.lost(
      "math-text",
      "what a context block prints in a formula is left out of it",
      { element: "equation", sample: plainText(evaluated) },
    );
  // The tree without styles stays as evaluation has it
  const body = laid && hasLetters(laid) ? laid : evaluated;
  const math = { text: plainText(body).trim(), expr: mathExprOf(body) };
  state.formulas.read.set(node, math);
  return math;
}

const textOf = (body: RawNode | undefined) =>
  plainText(body).replace(/\s+/g, "");

/** A formula's body as evaluation tells it: without the `styled` nodes. */
function bare(value: RawNode): RawNode {
  const visit = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(visit);
    if (!isNode(value)) return value;
    return value.kind === "styled" ? visit(value.fields.child) : bare(value);
  };
  if (value.kind === "styled") return visit(value) as RawNode;
  return {
    ...value,
    fields: Object.fromEntries(
      Object.entries(value.fields).map(([key, item]) => [key, visit(item)]),
    ),
  };
}

/** Whether `matches` holds for a node of the formula. */
function some(value: unknown, matches: (node: RawNode) => boolean): boolean {
  if (Array.isArray(value)) return value.some((item) => some(item, matches));
  if (!isNode(value)) return false;
  return (
    matches(value) ||
    Object.values(value.fields).some((item) => some(item, matches))
  );
}

const hasLetters = (body: RawNode) =>
  some(
    body,
    ({ kind, fields }) =>
      kind === "styled" && LETTERS.some((key) => fields[key] !== undefined),
  );

/** Whether the layout tells a style the document model has no place for. */
const hasOtherStyles = (body: RawNode) =>
  some(
    body,
    ({ kind, fields }) =>
      kind === "styled" &&
      (fields.size !== undefined ||
        fields.fill !== undefined ||
        fields.variant === "other"),
  );

/** Whether evaluation met a style, other than the upright d of `dif`. */
function hasStyles(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(hasStyles);
  if (!isNode(value) || differentialOf(value)) return false;
  return (
    value.kind === "styled" ||
    (value.kind === "sequence" && value.fields.styled === true) ||
    Object.values(value.fields).some(hasStyles)
  );
}
