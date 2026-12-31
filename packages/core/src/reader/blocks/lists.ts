/** Lists. */
import type { Inline } from "../../ir/types.js";
import type { RawNode } from "../raw.js";
import { inlinesOf } from "../inlines/inlines.js";
import { field, flatten, followsRule, IGNORED, isNode } from "../nodes.js";
import type { ReadState, LaidOutList, Queue } from "../state.js";
import { blocksOf, blocksFromStream } from "./blocks.js";
import { knowsMarkers, markersOf } from "./enum-markers.js";
import { extentOf, lineAt } from "./lines.js";
import { gapBetween, placedAt, withExtent } from "./placing.js";
import { BlockStream } from "./stream.js";

/** What may stand between two items: a blank line only sets them apart. */
const BETWEEN = new Set(["space", "parbreak", ...IGNORED]);

/**
 * What was printed of the list written as the items from `index` on. A list
 * a `context` block prints is not in the tree: one with another number of
 * items is passed over where there are such blocks.
 */
function takeList(
  state: ReadState,
  stream: readonly RawNode[],
  index: number,
  inNote = false,
) {
  const ordered = stream[index]!.kind === "enum-item";
  const next = <T>(
    queue: Queue<T>,
    itemsOf: (list: T) => number | undefined,
    matches: (list: T) => boolean = () => true,
  ): T | undefined => {
    const fits = (list: T): boolean => {
      const items = itemsOf(list);
      return (
        items === undefined ||
        itemsFrom(stream, index, items).nodes.length === items
      );
    };
    const found =
      state.contexts.size > 0
        ? queue.take((list) => matches(list) && fits(list))
        : undefined;
    return found ?? queue.take(matches);
  };
  // Taken before the items: Typst records an outer enum before its nested
  // ones. The layout tells none of a footnote, which it has out of order
  const printed = ordered
    ? next(
        state.enums,
        ({ markers }) => markers.length,
        ({ numbers }) => !inNote || !!numbers?.length,
      )
    : undefined;
  const bullet = ordered
    ? undefined
    : next(state.bullets, ({ items }) => items);
  const laid = inNote
    ? undefined
    : next(
        state.lists,
        ({ items }) => items,
        (list) => list.ordered === ordered,
      );
  return { printed, bullet, laid };
}

/** The items of a list from `index` on, which has `length` where that is told. */
function itemsFrom(
  stream: readonly RawNode[],
  index: number,
  length: number | undefined,
): { readonly nodes: RawNode[]; readonly last: number } {
  const { kind } = stream[index]!;
  const nodes: RawNode[] = [];
  let last = index;
  for (let next = index; next < stream.length; next++) {
    const candidate = stream[next]!;
    if (candidate.kind === kind) {
      // A set rule for lists ends the one before it, one for text does not
      const between = stream.slice(last + 1, next + 1);
      if (nodes.length === length && between.some(followsRule)) break;
      nodes.push(candidate);
      last = next;
    } else if (!BETWEEN.has(candidate.kind)) break;
  }
  return { nodes, last };
}

/**
 * Passes over the lists in content of which only the text is kept, so that
 * what was printed of them is not taken for the lists after it.
 */
export function passLists(
  state: ReadState,
  value: unknown,
  inNote = false,
): void {
  if (Array.isArray(value))
    for (const item of value) passLists(state, item, inNote);
  if (!isNode(value)) return;
  const stream = flatten(value);
  for (let index = 0; index < stream.length; index++) {
    const node = stream[index]!;
    if (node.kind !== "list-item" && node.kind !== "enum-item") {
      for (const inner of Object.values(node.fields))
        passLists(state, inner, inNote || node.kind === "footnote");
      continue;
    }
    const { printed, bullet } = takeList(state, stream, index, inNote);
    const length = printed?.markers.length ?? bullet?.items;
    const { nodes, last } = itemsFrom(stream, index, length);
    for (const item of nodes) passLists(state, field(item, "body"), inNote);
    index = last;
  }
}

/**
 * The list written as the items from `index` on. Returns the place of the
 * last of them.
 */
export function readListItems(
  out: BlockStream,
  stream: readonly RawNode[],
  index: number,
): number {
  const { state } = out;
  const { kind } = stream[index]!;
  const { printed, bullet, laid } = takeList(state, stream, index);
  const length = printed?.markers.length ?? bullet?.items;
  const { nodes: itemNodes, last } = itemsFrom(stream, index, length);
  const around = state.itemNumbers ?? [];
  const outer = state.inItem;
  state.inItem = true;
  const items = itemNodes.map((item, place) => {
    const number = printed?.numbers?.[place];
    state.itemNumbers = number === undefined ? around : [...around, number];
    return blocksOf(state, field(item, "body"));
  });
  state.inItem = outer;
  state.itemNumbers = around;
  const markers = printed && markersOf(printed, around);
  if (printed && !knowsMarkers(printed, around))
    state.journal?.approximated(
      "list-marker",
      "a nested list is numbered by a function that takes the items around " +
        "it, or by letters of another script: only the layout adapter tells " +
        "its markers",
      { element: "enum" },
    );
  // Each item's first block is placed after the item before it
  for (let item = 1; item < items.length; item++) {
    const [first, ...rest] = items[item]!;
    const gap =
      first &&
      gapBetween(
        state,
        extentOf(state, [itemNodes[item - 1]!]),
        extentOf(state, [itemNodes[item]!]),
      );
    if (first && gap !== undefined)
      items[item] = [placedAt(state, first, gap), ...rest];
  }
  out.add(
    {
      type: "list",
      ordered: kind === "enum-item",
      ...(markers?.length === items.length ? { markers: [...markers] } : {}),
      ...(bullet?.marker ? { marker: bullet.marker } : {}),
      ...listPlace(state, laid),
      items,
    },
    itemNodes,
  );
  return last;
}

/** `list(..)` called with its items rather than written as `- item`. */
export function readList(out: BlockStream, node: RawNode): void {
  const { state, blocks } = out;
  const children = node.fields.children;
  blocks.push(
    ...blocksFromStream(
      state,
      Array.isArray(children) ? children.filter(isNode) : [],
    ),
  );
}

/** An item of a term list, as the paragraph Typst prints it as. */
export function readTerm(out: BlockStream, node: RawNode): void {
  const { state, blocks } = out;
  const term: Inline = {
    type: "strong",
    content: inlinesOf(state, field(node, "term")).flatMap(withoutBold),
  };
  const [first, ...rest] = blocksOf(state, field(node, "description"));
  if (first?.type !== "paragraph") {
    blocks.push({ type: "paragraph", content: [term] });
    if (first) blocks.push(first);
  } else
    blocks.push(
      withExtent(state, first, {
        content: [term, { type: "text", text: " " }, ...first.content],
      }),
    );
  blocks.push(...rest);
}

/** Text without the weight that it is set in for what it stands in. */
function withoutBold(inline: Inline): readonly Inline[] {
  if (inline.type !== "styled") return [inline];
  const { bold: _, ...style } = inline.style;
  return Object.keys(style).length > 0
    ? [{ ...inline, style }]
    : inline.content;
}

/** Where a list's markers and text start, from the edge of its column. */
function listPlace(
  state: ReadState,
  laid: LaidOutList | undefined,
): { markerAt?: number; textAt?: number } {
  if (!laid?.at || laid.marker === undefined || laid.text === undefined)
    return {};
  const edge = lineAt(state, laid.at)?.x;
  if (edge === undefined || state.inCell) return {};
  const from = (x: number) => Math.round((x - edge) * 100) / 100;
  return { markerAt: from(laid.marker), textAt: from(laid.text) };
}
