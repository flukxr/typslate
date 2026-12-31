/** Finding the text of the tree among what the text probes recorded. */
import type { PrintedText, RawNode } from "../raw.js";
import { figureKindOf, plainText } from "../nodes.js";
import { lastIndexOf, until } from "./spacings.js";
import {
  isApart,
  joinPieces,
  joinPlaced,
  normalized,
  type Setting,
} from "./text.js";

/** How far ahead a piece of the tree's text is looked for in the stream. */
const WINDOW = 400;

export function push(
  map: Map<number, PrintedText[]>,
  key: number,
  text: PrintedText,
) {
  map.set(key, [...(map.get(key) ?? []), text]);
}

export type TreeEvent =
  | {
      readonly text: string;
      readonly node: RawNode;
      /** The paragraph it is in, or what else holds a line of text. */
      readonly block: number;
      /** Set for the first text of a heading. */
      readonly heading?: true;
    }
  | { readonly quote: RawNode }
  /** A block of code, which stands on lines of its own. */
  | { readonly code: string; readonly node: RawNode }
  /**
   * A `context` or `layout` block, or a reference a show rule prints as its
   * own text.
   */
  | {
      readonly context: RawNode;
      readonly index: number;
      /** The paragraph it is in, as that of a text. */
      readonly block: number;
      /** Set where only a space is between it and the block before it. */
      readonly spaced?: true;
    }
  /** A formula, with what it holds that is told as text. */
  | {
      readonly formula: readonly string[];
      readonly block: number;
      /** Set for one on a line of its own, which may have a number. */
      readonly own?: true;
    }
  /** An item of a list, whose marker is printed before its text. */
  | { readonly marker: "list-item" | "enum-item" }
  | { readonly spacing: string; readonly node: RawNode }
  /** A figure without a caption: a show rule may print its name. */
  | { readonly supplement: string; readonly figure: RawNode }
  /** A figure's caption, which may be printed above the rest or below it. */
  | {
      readonly caption: readonly TreeEvent[];
      readonly figure: readonly TreeEvent[];
      readonly kind: string;
      /** What the document calls it, where it says so. */
      readonly supplement: string;
    };

/** What stands in a line with the text before and after it. */
const IN_LINE = new Set([
  "box",
  "cite",
  "context",
  "emph",
  "h",
  "highlight",
  "linebreak",
  "link",
  "metadata",
  "overline",
  "ref",
  "sequence",
  "smallcaps",
  "smartquote",
  "space",
  "strike",
  "strong",
  "styled",
  "sub",
  "super",
  "symbol",
  "text",
  "underline",
]);

/** Elements that make their content as Typst lays them out. */
export const DRAWING: ReadonlySet<string> = new Set(["context", "layout"]);

/** Subtrees whose text Typst does not print as text of the page. */
const UNPRINTED = new Set(["metadata", "equation", ...DRAWING]);

/** What references call an element, printed only in what Typst puts together. */
const SUPPLEMENT = "supplement";

/** What is known of the elements of the tree before their text is looked for. */
export interface Known {
  /** Whether a heading was printed as something else than its text. */
  readonly replaced: (heading: RawNode) => boolean;
  /** Whether a reference was printed as nobody told what. */
  readonly untold: (reference: RawNode) => boolean;
  /** Whether what Typst prints for an element is left out of the stream. */
  readonly unseen: (element: RawNode) => boolean;
}

interface Count {
  contexts: number;
  spaced?: boolean;
  /** The paragraph the text is in, and how many there are so far. */
  block: number;
  blocks: number;
}

export function treeEvents(
  node: unknown,
  known: Known,
  out: TreeEvent[] = [],
  count: Count = { contexts: 0, block: 0, blocks: 0 },
): TreeEvent[] {
  if (Array.isArray(node)) {
    for (const item of node) treeEvents(item, known, out, count);
  } else if (isNode(node)) {
    if (node.kind === "heading" && known.replaced(node)) return out;
    if (known.unseen(node)) return out;
    const inLine =
      IN_LINE.has(node.kind) ||
      ((node.kind === "raw" || node.kind === "equation") &&
        node.fields.block !== true);
    // Text after a footnote goes on in the line of its mark
    const { block: around } = count;
    if (!inLine) count.block = ++count.blocks;
    const drawn = node.kind === "ref" && known.untold(node);
    if (DRAWING.has(node.kind) || drawn) {
      const { block } = count;
      const spaced = count.spaced ? { spaced: true as const } : {};
      out.push({ context: node, index: count.contexts++, block, ...spaced });
      count.spaced = false;
      if (drawn) return out;
    } else if (node.kind === "space") {
      count.spaced = true;
    } else if (node.kind === "smartquote") out.push({ quote: node });
    // `--` and escapes such as `\_` are symbols, printed as text
    else if (
      (node.kind === "text" ||
        node.kind === "symbol" ||
        (node.kind === "raw" && node.fields.block !== true)) &&
      typeof node.fields.text === "string"
    )
      out.push({ text: node.fields.text, node, block: count.block });
    else if (node.kind === "raw" && typeof node.fields.text === "string")
      out.push({ code: node.fields.text, node });
    else if (node.kind === "v" && typeof node.fields.amount === "string")
      out.push({ spacing: node.fields.amount, node });
    if (node.kind === "equation") {
      const formula = [...textsIn(node.fields.body)];
      const own = inLine ? {} : { own: true as const };
      if (formula.length > 0 || !inLine)
        out.push({ formula, block: count.block, ...own });
    }
    if (node.kind === "list-item" || node.kind === "enum-item")
      out.push({ marker: node.kind });
    if (node.kind === "figure" && !isNode(node.fields.caption)) {
      const supplement = normalized(plainText(node.fields[SUPPLEMENT]));
      if (supplement !== "") out.push({ supplement, figure: node });
    }
    if (node.kind === "figure" && isNode(node.fields.caption)) {
      const { caption, [SUPPLEMENT]: supplement, ...rest } = node.fields;
      const figure = treeEvents(Object.values(rest), known, [], count);
      out.push({
        figure,
        caption: treeEvents(caption, known, [], count),
        kind: figureKindOf(node),
        supplement: normalized(plainText(supplement)),
      });
    } else if (!UNPRINTED.has(node.kind))
      for (const [key, value] of Object.entries(node.fields)) {
        if (key === SUPPLEMENT) continue;
        const from = out.length;
        treeEvents(value, known, out, count);
        const first = out[from];
        if (node.kind === "heading" && first && "text" in first)
          out[from] = { ...first, heading: true };
      }
    if (!inLine)
      count.block = node.kind === "footnote" ? around : ++count.blocks;
  }
  return out;
}

/** The texts in what a formula holds, but for its single letters. */
function* textsIn(value: unknown): Generator<string> {
  if (Array.isArray(value)) for (const item of value) yield* textsIn(item);
  else if (isNode(value))
    if (value.kind === "text") yield String(value.fields.text);
    else yield* textsIn(Object.values(value.fields));
}

/** The events with each figure's caption after the rest of it. */
export function flat(events: readonly TreeEvent[]): TreeEvent[] {
  return events.flatMap((event) =>
    "caption" in event
      ? [...flat(event.figure), ...flat(event.caption)]
      : [event],
  );
}

/** What a `context` block printed: its text and the pieces it is in. */
interface ContextText {
  readonly pieces: PrintedText[];
  readonly text: string;
  /** Whether a space is printed between it and the text before or after. */
  readonly apart?: { readonly before: boolean; readonly after: boolean };
  /** Set where what it printed is part of the text of the one before it. */
  readonly joined?: true;
}

type ContextEvent = Extract<TreeEvent, { context: RawNode }>;

/** What stands in the tree between two texts of it. */
export type Between = ContextEvent | Extract<TreeEvent, { marker: string }>;

/** A number as an enum prints it: `12`, `b`, `aa`, `iv`, `II` or `RQ1`. */
const NUMBER =
  /^(?:[\p{L}§№]{0,4}\d{1,3}|(\p{L})\1?|[ivxlcdm]{1,7}|[IVXLCDM]{1,7})$/u;

/** Whether a text is the marker of an item of a list, as it is printed. */
const MARKERS = {
  "list-item": (text: string) => /^[^\p{L}\p{N}\s]{1,3}$/u.test(text),
  "enum-item": (text: string) =>
    text
      .replace(/^[([]|[.)\]:]{1,2}$/g, "")
      .split(".")
      .every((part) => NUMBER.test(part)),
};

/**
 * Whether `piece` begins a line after the piece `before`, as the marker of an
 * item does and a dash or a number in the text of the item does not.
 */
function beginsLine(
  piece: PrintedText,
  before: PrintedText | undefined,
): boolean {
  return (
    before === undefined ||
    piece.page !== before.page ||
    piece.x <= before.x ||
    // Pieces of a line are told at its top or at its baseline
    Math.abs(piece.y - before.y) > (piece.z ?? 11) * 0.9
  );
}

/**
 * Whether `next` follows `before` on its line, no farther than `most` of its
 * size. Text that fills more than its line ends on another.
 */
export function isBeside(
  before: PrintedText | undefined,
  next: PrintedText | undefined,
  most = 2,
): boolean {
  if (before?.k !== "t" || next?.k !== "t") return false;
  const size = next.z ?? 11;
  const gap = next.x - before.x - (before.w ?? 0);
  // The first piece of a paragraph is told where that starts: at the top of
  // its line, and at the edge even of text that is centred
  const isFirst = next.y - before.y > size * 0.4;
  return (
    !beginsLine(next, before) && gap >= -size && (isFirst || gap <= size * most)
  );
}

/** What stands in the tree after the marker of an item, or before any. */
interface Group {
  readonly marker?: keyof typeof MARKERS;
  readonly blocks: ContextEvent[];
}

/** Past this many groups times pieces the markers are not looked for. */
const LONGEST = 5e7;

/**
 * Where in `pieces` the marker of each of `groups` is, but for the first,
 * which has none, if all of them are found: each the first there may be.
 * Those of enums are `known` where a probe or the layout told them.
 */
function placesOf(
  groups: readonly Group[],
  pieces: readonly PrintedText[],
  known: ReadonlySet<string>,
): number[] | undefined {
  const { length } = pieces;
  if (groups.length * length > LONGEST) return undefined;
  const markers = new Map<Group["marker"], boolean[]>();
  const markersOf = (marker: keyof typeof MARKERS): boolean[] => {
    const found =
      markers.get(marker) ??
      pieces.map((piece, at) => {
        const text = piece.s?.trim() ?? "";
        return (
          (MARKERS[marker](text) ||
            (marker === "enum-item" && known.has(text))) &&
          beginsLine(piece, pieces[at - 1])
        );
      });
    markers.set(marker, found);
    return found;
  };
  /** Where the marker of each group is from each piece on, or -1. */
  const next: Int32Array[] = [];
  const last = groups.at(-1)!.blocks.length > 0;
  for (let group = groups.length - 1; group > 0; group--) {
    const isMarker = markersOf(groups[group]!.marker!);
    // What the tree does not hold as text, such as code or the mark of a
    // footnote, may be printed in front of the first marker
    const open = group === 1 || groups[group - 1]!.blocks.length > 0;
    const after = next[group + 1];
    const from = new Int32Array(length + 1).fill(-1);
    for (let at = length - 1; at >= 0; at--) {
      const rest = after ? after[at + 1]! >= 0 : last || at + 1 === length;
      from[at] = isMarker[at] && rest ? at : open ? from[at + 1]! : -1;
    }
    next[group] = from;
  }
  if (groups.length === 1) return [];
  // What the first piece follows is not known: it may be the block's own, or
  // what the tree does not hold as text
  const text = pieces[0]?.s?.trim() ?? "";
  const sure =
    groups[0]!.blocks.length === 0 &&
    (groups[1]!.marker === "list-item" || known.has(text));
  let from = length > 0 && next[1]![1]! >= 0 && !sure ? 1 : 0;
  const places: number[] = [];
  for (let group = 1; group < groups.length; group++) {
    const at = next[group]![from]!;
    if (at < 0) return undefined;
    places.push(at);
    from = at + 1;
  }
  return places;
}

/**
 * Shares out what was printed between two texts of the tree: the markers of
 * the items tell what the `context` blocks between them printed. `textOf`
 * gives the text of the pieces from one up to another, and `apart` whether a
 * space is printed before and after them all; `known` are the markers of the
 * enums of the document.
 */
export function shareBetween(
  between: readonly Between[],
  pieces: readonly PrintedText[],
  textOf: (from: number, to: number) => string,
  apart: { readonly before: boolean; readonly after: boolean },
  known: ReadonlySet<string>,
): Map<ContextEvent, ContextText> {
  const out = new Map<ContextEvent, ContextText>();
  const give = (blocks: readonly ContextEvent[], from: number, to: number) => {
    const own = pieces.slice(from, to);
    const shared = blocks.every(({ context }) => context.kind === "ref")
      ? sharedReferences(blocks, own)
      : sharedOut(blocks, {
          pieces: own,
          text: from < to ? textOf(from, to) : "",
        });
    blocks.forEach((block, index) => out.set(block, shared[index]!));
  };
  const groups: Group[] = [{ blocks: [] }];
  for (const event of between)
    if ("marker" in event) groups.push({ ...event, blocks: [] });
    else groups.at(-1)!.blocks.push(event);
  const places = placesOf(groups, pieces, known);
  if (places)
    groups.forEach(({ blocks }, index) =>
      give(
        blocks,
        index === 0 ? 0 : places[index - 1]! + 1,
        places[index] ?? pieces.length,
      ),
    );
  else
    give(
      groups.flatMap(({ blocks }) => blocks),
      0,
      pieces.length,
    );
  const told = [...out].filter(([, { text }]) => text !== "");
  told.forEach(([block, printed], index) => {
    const before =
      apart.before && index === 0 && printed.pieces[0] === pieces[0];
    const after =
      apart.after &&
      index === told.length - 1 &&
      printed.pieces.at(-1) === pieces.at(-1);
    if (before || after)
      out.set(block, { ...printed, apart: { before, after } });
  });
  return out;
}

/**
 * What each of `references` printed side by side is, of the text of them all:
 * as many words for each, where each then ends in a number, as in `Fig. 1
 * Tab. 2`. Else the first has it all.
 */
function sharedReferences(
  references: readonly ContextEvent[],
  pieces: readonly PrintedText[],
): ContextText[] {
  const text = joinPlaced(pieces);
  const words = text.split(" ");
  const each = words.length / references.length;
  const parts = references.map((_, index) =>
    words.slice(index * each, (index + 1) * each).join(" "),
  );
  if (!parts.every((part) => /\p{N}$/u.test(part)))
    return sharedOut(references, { pieces: [...pieces], text });
  const share = pieces.length / references.length;
  return parts.map((part, index) => ({
    pieces: Number.isInteger(share)
      ? pieces.slice(index * share, (index + 1) * share)
      : [...pieces],
    text: part,
  }));
}

/**
 * Shares out what `context` blocks with no text between them printed. They
 * cannot be told apart, so the first takes it all, unless there is a word
 * for each of the blocks, a space or the end of a paragraph between each two
 * in the tree, and a line for each paragraph.
 */
function sharedOut(
  blocks: readonly ContextEvent[],
  { pieces, text }: ContextText,
): ContextText[] {
  const words = text.split(" ");
  const paragraphs = new Set(blocks.map(({ block }) => block)).size;
  const lines = pieces.filter((piece, index) =>
    beginsLine(piece, pieces[index - 1]),
  ).length;
  const apart =
    words.length === blocks.length &&
    (paragraphs === 1 ||
      lines >= paragraphs ||
      pieces.length === blocks.length) &&
    blocks.every(
      ({ spaced, block }, index) =>
        index === 0 || spaced || block !== blocks[index - 1]!.block,
    );
  return blocks.map((block, index) =>
    apart && blocks.length > 1
      ? {
          pieces:
            pieces.length === blocks.length ? [pieces[index]!] : [...pieces],
          text: words[index]!,
        }
      : index === 0
        ? { pieces, text }
        : {
            pieces: [],
            text: "",
            ...(text !== "" && block.block === blocks[0]!.block
              ? { joined: true }
              : {}),
          },
  );
}

export interface Matched {
  readonly contexts: ContextText[];
  /** Index in the stream of the piece each `text` node printed as. */
  readonly texts: Map<RawNode, number>;
  /** Index of the piece its text ends in, where that is another. */
  readonly ends: Map<RawNode, number>;
  /** The pieces a node printed as, with how much of its text each holds. */
  readonly spans: Map<RawNode, { length: number; readonly owner: number }[]>;
  /** The mark each `smartquote` node printed. */
  readonly quotes: Map<RawNode, string>;
  /** Index in the stream of the record of each `v` node. */
  readonly spacings: Map<RawNode, number>;
  /** The pieces each block of code printed as, where these are records. */
  readonly codes: Map<RawNode, readonly PrintedText[]>;
  /** Text printed in front of each node, as `Printed.prefixes`. */
  readonly prefixes: Map<RawNode, string>;
  /** What was printed for each figure from its supplement on. */
  readonly labels: Map<
    RawNode,
    { readonly text: string; readonly pieces: readonly PrintedText[] }
  >;
  /** Nodes `upper` or `lower` printed in other case than the tree holds. */
  readonly cases: Map<RawNode, "up" | "lo">;
}

export function nothingMatched(): Matched {
  return {
    contexts: [],
    texts: new Map(),
    ends: new Map(),
    spans: new Map(),
    quotes: new Map(),
    spacings: new Map(),
    codes: new Map(),
    prefixes: new Map(),
    labels: new Map(),
    cases: new Map(),
  };
}

/**
 * What is to be matched next. At an `edge` the caption of that figure
 * starts, or the one begun ends: what a `context` block prints in the figure
 * is not in its caption.
 */
export type Step = TreeEvent | { readonly edge: FigureEvent | "end" };

export type FigureEvent = Extract<TreeEvent, { caption: readonly TreeEvent[] }>;

/**
 * The parts of a figure in the order they are printed, given where the first
 * text of each is, or `Infinity`. The body may have none, as where a
 * `context` block draws it: then the caption is above it where it is `top`.
 */
export function stepsOf(
  event: FigureEvent,
  at: {
    readonly caption: number;
    readonly figure: number;
    readonly top: boolean | undefined;
  },
): Step[] {
  const { caption, figure } = event;
  const edged: Step[] = [{ edge: event }, ...caption, { edge: "end" }];
  const above = at.figure < Infinity ? at.caption < at.figure : at.top;
  return above ? [...edged, ...figure] : [...figure, ...edged];
}

/** How the names Typst gives figures start in the languages read most. */
const NAMES = /^(?:рис|табл|лист|fig|tab|list|abb)/iu;

/**
 * Whether what is printed before the text of a caption is no more than what
 * the caption of `figure` starts with, as `Table 1 —`: then nothing of the
 * body is.
 */
export function isLabel(
  text: string,
  { supplement }: FigureEvent,
  /** Whether the caption is followed by text that may be the body. */
  goesOn: () => boolean,
): boolean {
  const name = /^(\p{L}+\.?)\s*[\p{N}.]+\P{L}*$/u.exec(text.trim())?.[1];
  if (name === undefined) return text.trim() === "";
  if (supplement !== "") return normalized(name) === supplement;
  return NAMES.test(name) || goesOn();
}

/** The first text of `events` with `letters` at least, or the first at all. */
export function tellingOf(
  events: readonly TreeEvent[],
  letters: number,
  textOf: (text: string) => string,
): string | undefined {
  const texts = flat(events)
    .map((event) => ("text" in event ? textOf(event.text) : ""))
    .filter((text) => text !== "");
  return texts.find((text) => text.length >= letters) ?? texts[0];
}

function* textsOf(
  events: Iterable<TreeEvent>,
): Generator<Extract<TreeEvent, { text: string }>> {
  for (const event of events)
    if ("caption" in event) {
      yield* textsOf(event.figure);
      yield* textsOf(event.caption);
    } else if ("text" in event) yield event;
}

/** The next texts of the tree that tell where they are, but for code. */
export function upcoming(
  queue: readonly Step[],
  textOf: (text: string) => string,
  count = 8,
): string[] {
  const found: string[] = [];
  for (const step of queue.slice(-WINDOW).reverse()) {
    if ("edge" in step) continue;
    for (const { text, node } of textsOf([step])) {
      const told = textOf(text);
      if (node.kind === "raw" || told.length < TELLING) continue;
      if (found.push(told) >= count) return found;
    }
  }
  return found;
}

/**
 * What tells that text printed in front of a caption is not its figure's:
 * the next text of the tree, where a `context` block of the figure's body
 * waits in `between` for what it printed. Without one, any text tells it.
 */
export function afterBody(
  { figure }: FigureEvent,
  between: readonly TreeEvent[],
  queue: readonly Step[],
): { readonly next: string | undefined } | undefined {
  const own = new Set<unknown>(flat(figure));
  if (!between.some((event) => "context" in event && own.has(event)))
    return undefined;
  for (let index = queue.length - 1; index >= 0; index--) {
    const step = queue[index]!;
    const next = "edge" in step ? undefined : tellingOf([step], 1, normalized);
    if (next !== undefined) return { next };
  }
  return { next: undefined };
}

/** Whether a `context` block prints all there is to know of `events`. */
export const isDrawn = (events: readonly TreeEvent[]): boolean =>
  flat(events).some((event) => "context" in event) &&
  !flat(events).some((event) => "text" in event && /\S/.test(event.text));

/** Code without its spaces: the lines it is on are printed apart. */
export const bare = (code: string): string =>
  code.replace(/\s+/g, "").toLocaleLowerCase();

/** Letters a text has at least to tell where the text around it is. */
const TELLING = 4;

/** What waits between two texts of the tree for what it printed. */
type Waiting = Between | Extract<TreeEvent, { formula: readonly string[] }>;

const isReference = (event: Waiting): boolean =>
  "context" in event && event.context.kind === "ref";

/**
 * How many of `waiting`, from its start, are references of the paragraph
 * `block`, or none where more of it than formulas waits with them.
 */
function ofParagraph(
  waiting: readonly Waiting[],
  block: number | undefined,
): number {
  const other = waiting.findIndex(
    (event) => "marker" in event || event.block !== block,
  );
  const own = other < 0 ? waiting : waiting.slice(0, other);
  return own.some(isReference) &&
    own.every((event) => "formula" in event || isReference(event))
    ? own.length
    : 0;
}

/** A name and a number, as they are printed before the text of a caption. */
const LABEL = /^\p{L}+\.?\s*\p{N}[\p{N}.]*[^\p{L}\p{N}]*$/u;

/** As it, with a name of more words, as `Extended Data Table 1`. */
const LONG_LABEL = /^(?:\p{L}+\.?\s*){1,3}\p{N}[\p{N}.]*[^\p{L}\p{N}]*$/u;

/**
 * The widest spaces, in sizes of the text, at the end of a paragraph and in a
 * justified line: the text of the next cell of a table is farther.
 */
const SPACE = 0.6;
const JUSTIFIED = 0.8;

/** How far, in sizes of the text, a label may be above its caption. */
const ABOVE = 3;

/** The number of a formula. */
const FORMULA_NUMBER = /^\([\p{L}\p{N}.–-]{1,9}\)$/u;

/**
 * What the formulas at the ends of `waiting` printed, by the texts they hold,
 * is not what the rest of it did: the two without them.
 */
function withoutFormulas(
  waiting: readonly Waiting[],
  pieces: readonly PrintedText[],
): {
  readonly blocks: readonly Between[];
  readonly pieces: readonly PrintedText[];
} {
  const isOf = (formula: readonly string[], from: number) =>
    from >= 0 &&
    formula.every(
      (text, index) =>
        normalized(pieces[from + index]?.s ?? "") === normalized(text),
    );
  let [from, to] = [0, pieces.length];
  for (const event of waiting) {
    if (!("formula" in event)) break;
    if (!isOf(event.formula, from)) continue;
    from += event.formula.length;
    if (event.own && FORMULA_NUMBER.test(pieces[from]?.s?.trim() ?? "")) from++;
  }
  for (const event of [...waiting].reverse()) {
    if (!("formula" in event)) break;
    const end =
      event.own && FORMULA_NUMBER.test(pieces[to - 1]?.s?.trim() ?? "")
        ? to - 1
        : to;
    const start = end - event.formula.length;
    if (start >= from && isOf(event.formula, start)) to = start;
  }
  return {
    blocks: waiting.flatMap((event) => ("formula" in event ? [] : [event])),
    pieces: pieces.slice(from, to),
  };
}

export function matchTree(
  events: readonly TreeEvent[],
  stream: readonly PrintedText[],
  setting: Setting,
  known: ReadonlySet<string>,
): Matched {
  const matched = nothingMatched();
  const { contexts } = matched;
  let cursor = 0;
  let between: Waiting[] = [];
  let start = 0;
  /** The paragraph of the last text matched, if nothing came after it. */
  let last: number | undefined;
  // Spacing between the last match and the next one; a template's show
  // rules may add their own, so a record is taken only by its amount
  let pending: { readonly amount: string; readonly node: RawNode }[] = [];
  let labels: Extract<TreeEvent, { figure: RawNode }>[] = [];
  /**
   * Where what was printed for the figures since the last match starts:
   * each from the last piece that is its supplement. All of it is before
   * `end`, where the tree's next text is.
   */
  const labelled = (end: number) => {
    let to = end;
    for (const { supplement, figure } of labels.reverse())
      for (let index = to - 1; index >= start; index--) {
        const text = normalized(stream[index]!.s ?? "");
        if (text !== supplement && !text.startsWith(`${supplement} `)) continue;
        const pieces = until(stream, index, to);
        matched.labels.set(figure, { text: joinPlaced(pieces), pieces });
        to = index;
        break;
      }
    labels = [];
    return to;
  };
  /** Where the line that goes on at `from` ends, up to `end`. */
  const endOfLine = (from: number, end = stream.length): number => {
    if (from >= end || stream[from]!.k !== "t") return from;
    let to = from + 1;
    while (to < end && isBeside(stream[to - 1], stream[to], SPACE)) to++;
    return to;
  };
  /** Where what is on the line in front of the piece `at` starts. */
  const startOfLine = (at: number, most?: number): number => {
    let from = at;
    while (from > start && isBeside(stream[from - 1], stream[from], most))
      from--;
    return from;
  };
  /**
   * Whether the piece at `start` may go on with the last text matched, whose
   * line and width alone are known: beside it, or below where it fills lines.
   */
  const isNext = (): boolean => {
    const [before, next] = [stream[start - 1], stream[start]];
    if (before?.k !== "t" || next?.k !== "t") return false;
    if (isBeside(before, next)) return true;
    const { left, right } = setting;
    if (before.page !== next.page || next.y < before.y) return true;
    const half = left === undefined || !right ? 200 : (right - left) / 2;
    const lines = 1 + (before.w ?? 0) / half;
    return next.y - before.y <= (next.z ?? 11) * 2 * lines;
  };
  /**
   * How many of the references that wait end the paragraph of the last text
   * matched, and where what they printed ends. A show rule draws such a
   * reference, so nothing marks what it printed: it is what is on the line
   * after that text. Beside a block that prints more it is not told.
   */
  const trailing = (): { readonly count: number; readonly end: number } => {
    const count = ofParagraph(between, last);
    return count > 0 && isNext()
      ? { count, end: endOfLine(start) }
      : { count, end: start };
  };
  /** Where text of another paragraph is looked for, best first. */
  const starts = (block?: number): readonly number[] => {
    const { end } = block === last ? { end: start } : trailing();
    return end > cursor ? [end, cursor] : [cursor];
  };
  /** Gives what is printed from `from` up to `to` to what waits for it. */
  const share = (waiting: readonly Waiting[], from: number, to: number) => {
    const { blocks, pieces } = withoutFormulas(
      waiting,
      until(stream, from, to),
    );
    const shared = shareBetween(
      blocks,
      pieces,
      (from, to) => joinPieces(pieces.slice(from, to)),
      {
        before: isApart(stream[from - 1], pieces[0], setting),
        after: isApart(pieces.at(-1), stream[to], setting),
      },
      known,
    );
    for (const [{ index }, text] of shared) contexts[index] = text;
  };
  /**
   * Shares out what is printed up to `printed`, where a text of the paragraph
   * `block` is; gives where what is not the last paragraph's starts.
   */
  const close = (end: number, printed: number, block?: number): number => {
    let from = start;
    for (const { amount, node } of pending) {
      for (let index = from; index < end; index++) {
        const piece = stream[index]!;
        if (piece.k === "v" && piece.a === amount) {
          matched.spacings.set(node, index);
          from = index + 1;
          break;
        }
      }
    }
    pending = [];
    const waiting = between;
    if (!waiting.some(isReference) || (block !== undefined && block === last)) {
      share(waiting, start, printed);
      between = [];
      return start;
    }
    // Those that end the last paragraph, and those that start the next one
    const { count, end: ended } = trailing();
    const after = Math.min(ended, printed);
    const isTold = after > start && !isCut(after, printed);
    if (isTold) share(waiting.slice(0, count), start, after);
    let first =
      waiting.length - ofParagraph(waiting.slice(count).reverse(), block);
    let to = printed;
    if (first < waiting.length) {
      while (first > count && "marker" in waiting[first - 1]!) first--;
      to = Math.max(startOfLine(printed, JUSTIFIED), after);
      share(waiting.slice(first), to, printed);
    }
    const rest = waiting.slice(count, first);
    share(rest, after, to);
    // A reference that stands alone is told only where it is on one line
    const torn = new Set<Waiting>();
    let isTorn = false;
    for (const event of rest) {
      if (!isReference(event) || !("context" in event)) continue;
      const { pieces, joined } = contexts[event.index]!;
      isTorn = joined
        ? isTorn
        : pieces.some(
            (piece, at) => at > 0 && !isBeside(pieces[at - 1], piece),
          );
      if (isTorn) {
        torn.add(event);
        contexts[event.index] = { pieces: [], text: "" };
      }
    }
    if (torn.size > 0)
      share(
        rest.filter((event) => !torn.has(event)),
        after,
        to,
      );
    between = [];
    return after;
  };
  /** Whether a number after the pieces up to `end` is on the next line. */
  const isCut = (end: number, limit: number): boolean => {
    const [before, next] = [stream[end - 1], stream[end]];
    return (
      end > start &&
      end < limit &&
      next?.k === "t" &&
      /^\s*\p{N}/u.test(next.s ?? "") &&
      !stream.slice(start, end).some(({ s }) => /\p{N}/u.test(s ?? "")) &&
      next.page === before!.page &&
      Math.abs(next.y - before!.y) <= (next.z ?? 11) * 2.5
    );
  };
  /** Where the first text of `events` of `letters` at least is, if near. */
  const placeOf = (events: readonly TreeEvent[], letters = TELLING): number => {
    const froms = starts();
    const limit = Math.min(stream.length, cursor + WINDOW);
    for (const event of flat(events)) {
      const text = "text" in event ? normalized(event.text) : "";
      if (text.length < letters) continue;
      for (const from of froms)
        for (let index = from; index < limit; index++)
          if (
            stream[index]!.k === "t" &&
            normalized(stream[index]!.s ?? "") === text
          )
            return index;
    }
    // A table may hold nothing but numbers
    return letters > 1 ? placeOf(events, 1) : Infinity;
  };
  /** Where the mark of the caption of a figure is, by its kind and text. */
  const captionOf = (
    { caption, kind }: FigureEvent,
    body?: ReturnType<typeof afterBody>,
  ): number | undefined => {
    const told = tellingOf(caption, TELLING, normalized);
    // Without a text to know it by it is the next one, unless that floats
    const drawn = isDrawn(caption);
    let mark: number | undefined;
    const limit = Math.min(stream.length, cursor + WINDOW);
    for (let index = cursor; index < limit; index++) {
      const { k, s, of } = stream[index]!;
      if (drawn && k === "caption") return of === kind ? index : undefined;
      if (drawn && k === "t" && /\S/.test(s ?? "")) {
        if (!body || normalized(s ?? "") === body.next) return undefined;
      }
      if (k === "caption") mark = of === kind ? index : undefined;
      else if (k === "/caption") mark = undefined;
      else if (mark !== undefined && normalized(s ?? "") === told) return mark;
    }
    return undefined;
  };
  const endOfCaption = (from: number): number | undefined => {
    for (let index = from; index < stream.length; index++)
      if (stream[index]!.k === "/caption") return index;
    return undefined;
  };
  const queue: Step[] = [...events].reverse();
  /**
   * Whether the texts after a piece of code are printed before `index`: then
   * the same code there is another, and this one is printed elsewhere.
   */
  const isPassed = (from: number, index: number): boolean => {
    const between = new Set(
      stream
        .slice(from, index)
        .flatMap(({ k, s }) => (k === "t" ? [normalized(s ?? "")] : [])),
    );
    return (
      between.size > 0 &&
      upcoming(queue, normalized).some((text) => between.has(text))
    );
  };
  /** Whether more than the caption is printed from `from` to the next text. */
  const goesOn = ({ caption }: FigureEvent, from: number): boolean => {
    const own = new Set([...textsOf(caption)].map((e) => normalized(e.text)));
    const [next] = upcoming(queue, normalized, 1);
    const piece = stream
      .slice(from, from + WINDOW)
      .find(({ k, s }) => k === "t" && !own.has(normalized(s ?? "")));
    return piece !== undefined && normalized(piece.s ?? "") !== next;
  };
  /** Where a block of code is printed, from its first piece up to its end. */
  const placeOfCode = (
    code: string,
  ): { readonly from: number; readonly to: number } | undefined => {
    const wanted = bare(code);
    const limit = Math.min(stream.length, cursor + WINDOW);
    const isItem = between.length > 0 && "marker" in between.at(-1)!;
    for (let from = cursor; from < limit; from++) {
      // Code with text beside it is in a line of that text
      if (!isItem && isBeside(stream[from - 1], stream[from])) continue;
      let found = 0;
      for (let to = from; to < stream.length; to++) {
        const { k, s } = stream[to]!;
        if (k !== "t") continue;
        const piece = bare(s ?? "");
        if (!wanted.startsWith(piece, found)) break;
        found += piece.length;
        if (found === 0) break;
        if (found < wanted.length) continue;
        if (isBeside(stream[to], stream[to + 1])) break;
        return { from, to: to + 1 };
      }
    }
    return undefined;
  };
  /**
   * Where the name and the number of a figure start in front of the text of
   * its caption at `index`: on its line, or alone on the line above. Where a
   * block may have printed the text there, only by a name figures have.
   */
  const labelOf = (
    index: number,
    { supplement }: FigureEvent,
  ): number | undefined => {
    const isFree = between.every(
      (event) => !("context" in event) || isReference(event),
    );
    const reads = (from: number, label: RegExp) => {
      const text = joinPieces(until(stream, from, index));
      return (
        label.test(text) &&
        (isFree ||
          NAMES.test(text) ||
          (supplement !== "" && normalized(text).startsWith(supplement)))
      );
    };
    const from = startOfLine(index);
    if (from < index) {
      for (let at = from; at < index; at++)
        if (reads(at, LONG_LABEL)) return at;
      return undefined;
    }
    const [text, before] = [stream[index]!, stream[index - 1]];
    if (index <= start || before?.k !== "t" || before.page !== text.page)
      return undefined;
    const down = text.y - before.y;
    const line = startOfLine(index - 1);
    return down > -(text.z ?? 11) &&
      down <= (text.z ?? 11) * ABOVE &&
      reads(line, LABEL)
      ? line
      : undefined;
  };
  let inCaption = false;
  /** The figure whose caption, drawn by a show rule, starts with the next text. */
  let opened: FigureEvent | undefined;
  /** Kinds of figures whose captions are marked, not drawn by a show rule. */
  const marked = new Set(stream.map(({ of }) => of));
  // In a caption a `context` block prints that comes later in the stream:
  // what it prints is not between the texts around it
  let elsewhere = false;
  while (queue.length > 0) {
    const event = queue.pop()!;
    if ("caption" in event) {
      const mark = captionOf(event);
      const caption = mark ?? placeOf(event.caption);
      queue.push(
        ...stepsOf(event, {
          caption,
          figure: placeOf(event.figure),
          top:
            mark !== undefined
              ? stream[mark]!.a === "top" ||
                until(stream, start, mark).length === 0
              : caption < Infinity &&
                isLabel(
                  joinPieces(until(stream, starts()[0]!, caption)),
                  event,
                  () => goesOn(event, caption),
                ),
        }).reverse(),
      );
      continue;
    }
    if ("edge" in event) {
      const at: number | undefined =
        event.edge !== "end"
          ? captionOf(event.edge, afterBody(event.edge, between, queue))
          : inCaption
            ? endOfCaption(cursor)
            : undefined;
      inCaption = event.edge !== "end" && at !== undefined;
      opened =
        event.edge !== "end" && at === undefined ? event.edge : undefined;
      elsewhere =
        event.edge !== "end" &&
        at === undefined &&
        isDrawn(event.edge.caption) &&
        marked.has(event.edge.kind);
      if (at === undefined) continue;
      close(at, labelled(at));
      cursor = start = at + 1;
      last = undefined;
      continue;
    }
    if ("context" in event) {
      // In a figure's body, the block itself prints the figure's name
      if (event.context.kind === "context") labels = [];
      contexts[event.index] = { pieces: [], text: "" };
      if (!elsewhere) between.push(event);
      continue;
    }
    if ("marker" in event || "formula" in event) {
      between.push(event);
      continue;
    }
    if ("code" in event) {
      const at = placeOfCode(event.code);
      if (!at || isPassed(cursor, at.from)) continue;
      close(at.from, labelled(at.from));
      matched.codes.set(event.node, until(stream, at.from, at.to));
      cursor = start = at.to;
      last = undefined;
      continue;
    }
    // Text records do not hold the marks
    if ("quote" in event) continue;
    if ("supplement" in event) {
      labels.push(event);
      continue;
    }
    if ("spacing" in event) {
      pending.push({ amount: event.spacing, node: event.node });
      continue;
    }
    const isCode = event.node.kind === "raw";
    // The lines code is on are joined without the spaces between them
    const compared = (text: string) =>
      isCode ? normalized(text).replace(/\s/g, "") : normalized(text);
    const wanted = compared(event.text);
    if (wanted === "") continue;
    const limit = Math.min(stream.length, cursor + WINDOW);
    const isWanted = (index: number) =>
      stream[index]?.k === "t" && compared(stream[index]!.s ?? "") === wanted;
    let index = -1;
    for (const from of starts(event.block)) {
      index = from;
      while (index < limit && !isWanted(index)) index++;
      if (index < limit) break;
      index = -1;
    }
    if (index < 0 || (isCode && isPassed(cursor, index))) continue;
    // The stops in and after a figure's number are not the one after its
    // formula
    if (labels.length > 0 && !/[\p{L}\p{N}]/u.test(wanted))
      for (let next = index + 1; next < limit; next++)
        if (isWanted(next)) index = next;
        else if (!/^[\s\d]*$/.test(stream[next]!.s ?? "-")) break;
    const label = opened && labelOf(index, opened);
    const from = close(index, labelled(label ?? index), event.block);
    matched.texts.set(event.node, index);
    // A template's show rule may print a heading without the heading itself,
    // so its probe leaves no mark: then the text since the last match is all
    // there is
    const mark = lastIndexOf(stream, "heading", cursor, index);
    const front = opened
      ? (label ?? startOfLine(index))
      : Math.max(mark + 1, cursor, from);
    const before = stream
      .slice(front, index)
      .filter((piece) => piece.k === "t");
    if (before.length > 0) matched.prefixes.set(event.node, joinPieces(before));
    cursor = start = index + 1;
    last = event.block;
    opened = undefined;
  }
  close(stream.length, labelled(stream.length));
  return matched;
}

function isNode(value: unknown): value is RawNode {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as RawNode).kind === "string" &&
    typeof (value as RawNode).fields === "object"
  );
}
