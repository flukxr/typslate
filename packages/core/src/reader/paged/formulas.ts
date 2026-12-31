/** The formulas of the layout, with the styles evaluation does not see. */
import type { TypstLayoutStart } from "@flukxr/typst-api";
import type { Probe, RawNode } from "../raw.js";
import type { Collector } from "./collector.js";
import { REPEATS } from "./page-stream.js";
import type { Open } from "./tree.js";

/** An element of the tree typscope gives a formula's body as. */
interface FormulaNode {
  readonly elem: string;
  readonly fields: Readonly<Record<string, unknown>>;
}

/**
 * The body of each equation in the flow, in the form the walker of the
 * content tree gives it.
 */
export class FormulaBodies implements Collector {
  constructor(private readonly out: Probe[]) {}

  start(item: TypstLayoutStart, stack: readonly Open[]): void {
    const formula = formulaIn(item);
    if (!formula) return;
    // One inside another is read as part of it
    const inside = (open: Open) =>
      open.artifact || REPEATS.has(open.elem) || open.elem === "equation";
    if (!stack.some(inside))
      this.out.push({ k: "formula", body: formula.fields.body });
  }

  text(): void {}

  end(): void {}
}

/** The equation that begins, in the form the content tree has it. */
export function formulaIn(item: TypstLayoutStart): RawNode | undefined {
  const { math } = item as { readonly math?: unknown };
  return item.elem === "equation" && isFormulaNode(math)
    ? {
        kind: item.elem,
        fields: { body: raw(math), block: item.fields.block === true },
      }
    : undefined;
}

function isFormulaNode(value: unknown): value is FormulaNode {
  const node = value as Partial<FormulaNode> | null | undefined;
  return (
    typeof node === "object" &&
    node !== null &&
    typeof node.elem === "string" &&
    typeof node.fields === "object" &&
    node.fields !== null
  );
}

function raw({ elem, fields }: FormulaNode): RawNode {
  return {
    kind: elem,
    fields: Object.fromEntries(
      Object.entries(fields).map(([key, value]) => [key, rawValue(value)]),
    ),
  };
}

function rawValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(rawValue);
  return isFormulaNode(value) ? raw(value) : value;
}
