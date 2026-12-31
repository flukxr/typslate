/** Where the content tree has its `context` and `layout` blocks. */
import { isNode } from "../nodes.js";
import type { RawNode } from "../raw.js";
import { REACH, letters, type Around, type Place } from "./around.js";
import { DRAWING, type TreeEvent } from "./match-tree.js";

const PLACES: ReadonlyMap<string, Place> = new Map([
  ["caption", "caption"],
  ["cell", "cell"],
  ["enum-item", "item"],
  ["footnote", "footnote"],
  ["heading", "heading"],
  ["list-item", "item"],
  ["terms-item", "item"],
]);

/** What a node stands in. */
interface Within {
  readonly place?: Place | undefined;
  readonly figure?: RawNode;
}

/** The nodes that stand in one of these, and the figures by their depth. */
class Whereabouts {
  readonly of = new Map<RawNode, Within>();
  readonly figures: RawNode[][] = [];

  constructor(root: RawNode) {
    this.visit(root, {}, 0);
  }

  private visit(value: unknown, within: Within, depth: number): void {
    if (Array.isArray(value))
      for (const item of value) this.visit(item, within, depth);
    if (!isNode(value)) return;
    if (within.place || within.figure) this.of.set(value, within);
    const { kind, fields } = value;
    const place = PLACES.get(kind) ?? within.place;
    const inside = Object.values(fields);
    if (kind !== "figure")
      return this.visit(inside, { ...within, place }, depth);
    (this.figures[depth] ??= []).push(value);
    this.visit(inside, { figure: value }, depth + 1);
  }
}

/** The text around each gap in a text, up to the next gap. */
class Neighbours {
  /** The letters between the gaps, from before the first to after the last. */
  private readonly between: string[] = [""];
  /** The gaps after which a caption begins, by their index. */
  private readonly captioned = new Set<number>();
  private readonly gaps: { node: RawNode; place: Place | undefined }[] = [];

  text(text: string, place: Place | undefined): void {
    const last = this.between.length - 1;
    if (place === "caption" && this.between[last] === "")
      this.captioned.add(last - 1);
    this.between[last] += letters(text);
  }

  gap(node: RawNode, place: Place | undefined): void {
    this.between.push("");
    this.gaps.push({ node, place });
  }

  /** What is around each gap, in their order. */
  finish(): [RawNode, Around][] {
    return this.gaps.map(({ node, place }, index) => [
      node,
      {
        before: this.between[index]!.slice(-REACH),
        after: this.between[index + 1]!.slice(0, REACH),
        place,
        captioned: place !== "caption" && this.captioned.has(index),
      },
    ]);
  }
}

/**
 * The text around what `context` and `layout` print. Figures come after the
 * rest, those in others last: Typst may lay them out elsewhere than written.
 */
export function aroundIn(
  root: RawNode,
  events: readonly TreeEvent[],
): Map<RawNode, Around> {
  const { of, figures } = new Whereabouts(root);
  const parts = new Map(
    [undefined, ...figures.flat()].map(
      (figure) => [figure, new Neighbours()] as const,
    ),
  );
  const add = (node: RawNode, text?: string): void => {
    const { figure, place } = of.get(node) ?? {};
    const part = parts.get(figure)!;
    if (text === undefined) part.gap(node, place);
    else part.text(text, place);
  };
  for (const event of events)
    if ("text" in event) add(event.node, event.text);
    else if ("code" in event) add(event.node, event.code);
    else if ("context" in event && DRAWING.has(event.context.kind))
      add(event.context);
  return new Map([...parts.values()].flatMap((part) => part.finish()));
}
