/** Quotes, spelled out as what Typst prints for them. */
import type { Journal } from "../diagnostics.js";
import { isNode, normalized, plainText, wholeText } from "./nodes.js";
import { arrayField } from "./probes.js";
import type { Probe, RawNode } from "./raw.js";
import { Queue } from "./state.js";

/** The settings of a quote, with those of the set rules around it. */
interface QuoteSettings {
  readonly key: string;
  readonly block: boolean;
  /** Whether it has quotation marks; `auto` for one in a line only. */
  readonly quotes: unknown;
  /**
   * How far a block is moved in, in points; not set where a show rule prints
   * something else for the quote.
   */
  readonly sides?: Sides;
}

interface Sides {
  readonly left: unknown;
  readonly right: unknown;
}

const keyOf = (body: unknown) => normalized(wholeText(body));

const element = (kind: string, fields: RawNode["fields"]): RawNode => ({
  kind,
  fields,
});
const text = (value: string) => element("text", { text: value });
const sequence = (...children: RawNode[]) => element("sequence", { children });
const cite = (key: string, form: string) => element("cite", { key, form });
const SPACE = element("space", {});

/** A new node each time: the mark Typst printed is found for each apart. */
const mark = () => element("smartquote", { double: true });

/**
 * The tree with each quote as Typst sets it: one in a line between
 * quotation marks, and a citation after it; a block moved in on both sides,
 * by `em` points unless Typst told otherwise, and who said it below at the
 * right. Of one a show rule prints in another way only the text is kept,
 * which `journal` notes.
 */
export function withQuotes(
  root: RawNode,
  probes: readonly Probe[],
  em: number,
  journal?: Journal,
): RawNode {
  const asTold = new Map(
    probes
      .filter((probe) => probe.k === "quote")
      .map(({ n, left, right }) => [n, { left, right }]),
  );
  const numbers = probes.find((probe) => probe.k === "numbers");
  const printed = new Queue<QuoteSettings>(
    (numbers ? arrayField(numbers, "quotes") : []).map((item, index) => {
      const { body, block, quotes } = (item ?? {}) as Record<string, unknown>;
      const sides = asTold.get(index + 1);
      return {
        key: keyOf(body),
        block: block === true,
        quotes,
        ...(sides ? { sides } : {}),
      };
    }),
  );
  const spelled = (node: RawNode): RawNode => {
    const { fields } = node;
    // Before the quotes inside it, in the order Typst lists them
    const key = keyOf(fields.body);
    const told = printed.take((quote) => quote.key === key);
    const block = told?.block ?? fields.block === true;
    const quotes = told?.quotes ?? fields.quotes;
    const own = isNode(fields.body) ? visit(fields.body) : text("");
    const body =
      quotes === true || (quotes !== false && !block)
        ? sequence(mark(), own, mark())
        : own;
    const said =
      typeof fields.attribution === "string"
        ? cite(fields.attribution, block ? "prose" : "normal")
        : isNode(fields.attribution)
          ? visit(fields.attribution)
          : undefined;
    const label = node.label !== undefined ? { label: node.label } : {};
    if (told && !told.sides) {
      journal?.approximated(
        "unsupported-element",
        "a show rule prints quotes in its own way: only their text is kept",
        { element: "quote", sample: plainText(fields.body) },
      );
      const parts = said ? [own, said] : [own];
      return block
        ? {
            ...sequence(...parts.map((body) => element("block", { body }))),
            ...label,
          }
        : { ...sequence(own), ...label };
    }
    if (!block)
      return {
        // Typst prints no other source of a quote in a line
        ...(said?.kind === "cite"
          ? sequence(body, SPACE, said)
          : sequence(body)),
        ...label,
      };
    const parts = [element("block", { body })];
    if (said)
      parts.push(
        element("align", {
          alignment: "end",
          body: sequence(text("—"), SPACE, said),
        }),
      );
    const { left = em, right = em } = told?.sides ?? {};
    return {
      ...element("pad", {
        left: `${left}pt`,
        right: `${right}pt`,
        quote: true,
        body: sequence(...parts),
      }),
      ...label,
    };
  };
  const visitValue = (value: unknown): unknown => {
    if (Array.isArray(value)) {
      const items = value.map(visitValue);
      return items.some((item, index) => item !== value[index]) ? items : value;
    }
    return isNode(value) ? visit(value) : value;
  };
  const visit = (node: RawNode): RawNode => {
    if (node.kind === "quote") return spelled(node);
    const entries = Object.entries(node.fields);
    const fields = entries.map(([name, value]) => [name, visitValue(value)]);
    return fields.some(([, value], index) => value !== entries[index]![1])
      ? { ...node, fields: Object.fromEntries(fields) }
      : node;
  };
  return visit(root);
}
