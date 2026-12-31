/** What a show rule prints in front of a figure that has no caption. */
import type { Block, Inline } from "../../ir/types.js";
import type { RawNode } from "../raw.js";
import type { PrintedLabel } from "../printed.js";
import type { Look } from "../printed/looks.js";
import { looking } from "../inlines/inlines.js";
import { endOfNumber } from "../captions.js";
import { field, isNode, normalized, plainText } from "../nodes.js";
import type { ReadState } from "../state.js";
import { withExtent } from "./placing.js";

/**
 * The body of a figure with the name and the number a show rule prints in
 * front of it, as templates print theorems; Typst itself numbers a caption
 * only. They are told from other text printed since the text before it in
 * the tree by the figure's supplement and number.
 */
export function withPrintedLabel(
  state: ReadState,
  node: RawNode,
  number: string | undefined,
  body: Block[],
): Block[] {
  const first = firstText(state, field(node, "body"));
  const led = leadingContext(field(node, "body"));
  const lead = led && state.contexts.get(led)?.lead;
  const told = state.labels.get(node) ?? lead;
  const supplement = normalized(
    plainText(field(node, "supplement")),
  ).toLocaleLowerCase();
  // A figure without text of its own has something else that prints
  const behind = first ? first.behind : "other";
  const front = told && behind === "marker" ? withoutMarker(told, body) : told;
  const label = front && labelIn(front, supplement, number, behind === "other");
  const all = lead?.text ?? (first && state.prefixes.get(first.node));
  // The marker of a list after the label is no number of the figure's
  const before =
    told && all?.endsWith(told.text) ? all.slice(0, -told.text.length) : all;
  if (front && !label)
    state.journal?.approximated(
      "figure-label",
      "what a show rule prints in front of a figure without a caption was " +
        "not told from the figure's own text: it is left out",
      { element: "figure", sample: front.text },
    );
  else if (
    number &&
    !label?.name.includes(number) &&
    before &&
    holds(before, number)
  )
    state.journal?.approximated(
      "figure-label",
      "the number a show rule prints for a figure without a caption is " +
        "carried over only after the figure's supplement",
      { element: "figure", sample: before },
    );
  if (!label) return body;
  const printed: Inline[] = [looking(label.look, label.name)];
  if (label.title)
    printed.push(
      { type: "text", text: " " },
      looking(label.titleLook, label.title),
    );
  const [start, ...rest] = body;
  const own =
    first !== undefined && !first.behind && isAbove(state, front, first.node);
  return start?.type === "paragraph" && !own
    ? [
        withExtent(state, start, {
          content: [...printed, { type: "text", text: " " }, ...start.content],
        }),
        ...rest,
      ]
    : [
        {
          type: "paragraph",
          content: printed,
          firstLineIndent: 0,
          keepWithNext: true,
        },
        ...body,
      ];
}

/** What a show rule that draws a caption itself prints around its body. */
export interface DrawnCaption {
  /** The name and the number of the figure, up to the body. */
  readonly prefix: string;
  /** What closes a bracket in front of the body, as in `Theorem 1 (Name)`. */
  readonly closing?: string;
  /** Whether it is above the rest of the figure, where both hold text. */
  readonly above: boolean;
}

/**
 * The caption of a figure as a show rule of the document drew it, by the
 * text printed in front of its body: no probe tells such a caption from
 * other text. It has to end in the figure's number, after its supplement
 * or another name.
 */
export function drawnCaption(
  state: ReadState,
  node: RawNode,
  caption: RawNode | undefined,
  number: string | undefined,
): DrawnCaption | undefined {
  const first = firstText(state, caption);
  const before = first && !first.behind && state.prefixes.get(first.node);
  if (!before) return undefined;
  const supplement = normalized(plainText(field(node, "supplement")));
  const named =
    supplement === ""
      ? -1
      : before.toLocaleLowerCase().lastIndexOf(supplement.toLocaleLowerCase());
  const from = named >= 0 ? named : (NAMED.exec(before)?.index ?? -1);
  if (from < 0) return undefined;
  // The parts of a number may be printed one by one
  const label = before
    .slice(from)
    .replace(/(\p{N}[.–-]) (?=\p{N})/gu, "$1")
    .trimEnd();
  const last = /([\p{L}\p{N}.]*[\p{L}\p{N}])[^\p{L}\p{N}]*$/u.exec(label)?.[1];
  const bare = number?.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
  const counted = bare
    ? last === bare || last?.endsWith(`.${bare}`)
    : last !== undefined && /\p{N}/u.test(last);
  if (!counted || label.length > LONGEST) return undefined;
  const body = firstText(state, field(node, "body"));
  const order = (item: RawNode) => state.positions.get(item)!.order;
  const closing = label.endsWith("(") ? ")" : undefined;
  return {
    prefix: closing ? label : `${label} `,
    ...(closing ? { closing } : {}),
    // One piece of the layout may hold the end of the caption and the body
    above: body !== undefined && order(first.node) <= order(body.node),
  };
}

/** A name and a number at the end of a text, as `Рис. 1.2 —`. */
const NAMED = /\p{L}+\.?\s*\p{N}[\p{N}.]*[^\p{L}\p{N}]*$/u;

/** The most letters in front of the body of a caption. */
const LONGEST = 60;

interface Label {
  /** The supplement and the number, with the punctuation after it. */
  readonly name: string;
  readonly look: Look | undefined;
  /** What is printed after them, such as a theorem's own name. */
  readonly title: string;
  readonly titleLook: Look | undefined;
}

/**
 * The label at the start of what was printed for a figure. A figure may
 * have no number, or print another one than its counter tells where it is
 * asked, after the document: all after the name is then its title. Where the
 * figure's text stands `behind` something else that prints, such as a
 * formula, that may stand between the two, so only the name, the number and
 * a title in brackets are taken.
 */
function labelIn(
  { text, pieces }: PrintedLabel,
  supplement: string,
  number: string | undefined,
  behind: boolean,
): Label | undefined {
  if (text.toLocaleLowerCase().slice(0, supplement.length) !== supplement)
    return undefined;
  const after = text.slice(supplement.length);
  const found =
    number === undefined
      ? undefined
      : (endOf(after, number) ??
        (behind ? OWN.exec(after)?.[0].length : undefined));
  if (number !== undefined && found === undefined && behind) return undefined;
  const end = found ?? 0;
  const closing = /^[.:)\]]*/.exec(after.slice(end))![0].length;
  const name = supplement.length + end + closing;
  const rest = text.slice(name).trim();
  const title = behind ? (TITLE.exec(rest)?.[0] ?? "") : rest;
  const look = pieces[0]?.look;
  const titleLook = (
    behind
      ? pieces.find((piece) => title.includes(piece.text.trim()))
      : pieces.at(-1)
  )?.look;
  // In one look the two are one text
  return title && JSON.stringify(look) === JSON.stringify(titleLook)
    ? {
        name: behind ? `${text.slice(0, name)} ${title}` : text,
        look,
        title: "",
        titleLook,
      }
    : { name: text.slice(0, name), look, title, titleLook };
}

/**
 * What was printed for a figure without the marker of the list it starts
 * with, unless that is a drawing or a formula, which is not told as text.
 */
function withoutMarker(
  { text, pieces }: PrintedLabel,
  body: readonly Block[],
): PrintedLabel {
  const [first] = body;
  const marker =
    first?.type === "list" ? (first.markers?.[0] ?? first.marker) : undefined;
  return marker && pieces.length > 1 && pieces.at(-1)!.text.trim() === marker
    ? {
        text: text.slice(0, text.length - marker.length).trimEnd(),
        pieces: pieces.slice(0, -1),
      }
    : { text, pieces };
}

/** What prints before the first text of a figure. */
type Behind = "marker" | "other";

/** A number in a numbering of the show rule's own, such as `B` or `iv`. */
const OWN = /^\s*(?:[\p{Lu}\p{N}]{1,5}|\p{Ll}|[ivxlc]+)(?=[.:)]|$)/u;

/** A theorem's own name in brackets, rather than the marker of a list. */
const TITLE = /^\([^()]*\p{L}{4}[^()]*\)[.:]?/u;

/** Where `number` ends in `text`, best as a number of its own. */
function endOf(text: string, number: string): number | undefined {
  const own = endOfNumber(text, number);
  if (own !== undefined) return own;
  const at = text.indexOf(number);
  return at < 0 ? undefined : at + number.length;
}

/** Whether `number` stands in `text` as a number of its own. */
function holds(text: string, number: string): boolean {
  const words = text.toLocaleLowerCase().split(/[^\p{L}\p{N}.]+/u);
  return words.some((word) => word.replace(/\.$/, "") === number.toLowerCase());
}

/** Whether the text in front of `node` ends on a line above it. */
function isAbove(
  state: ReadState,
  { pieces }: PrintedLabel,
  node: RawNode,
): boolean {
  const last = pieces.at(-1);
  const at = state.positions.get(node);
  if (!last || !at) return false;
  if (at.page !== last.page) return true;
  // Text in one look may be one piece with what is in front of it
  const same = at.x === last.x && at.y === last.y;
  return !same && at.x < last.x + last.width - 1;
}

/**
 * The first text of the tree in `body` that was found on the page, and what
 * prints before it, if anything.
 */
export function firstText(
  state: ReadState,
  body: RawNode | undefined,
): { readonly node: RawNode; readonly behind?: Behind } | undefined {
  let behind: Behind | undefined;
  const visit = (value: unknown): RawNode | undefined => {
    if (Array.isArray(value)) {
      for (const item of value) {
        const found = visit(item);
        if (found) return found;
      }
      return undefined;
    }
    if (!isNode(value)) return undefined;
    if (state.positions.has(value)) return value;
    if (MARKED.has(value.kind)) behind ??= "marker";
    else if (PRINTS.has(value.kind)) behind = "other";
    // A footnote's text is not printed there, only its mark
    if (value.kind === "footnote") return undefined;
    return visit(Object.values(value.fields));
  };
  const node = visit(body);
  return node && { node, ...(behind ? { behind } : {}) };
}

/** The `context` block that prints the first of `value`, if one does. */
function leadingContext(value: unknown): RawNode | undefined {
  let done = false;
  const visit = (value: unknown): RawNode | undefined => {
    if (Array.isArray(value)) {
      for (const item of value) {
        const found = visit(item);
        if (found || done) return found;
      }
      return undefined;
    }
    if (!isNode(value)) return undefined;
    if (value.kind === "context") return value;
    done = PRINTS.has(value.kind);
    return done ? undefined : visit(Object.values(value.fields));
  };
  return visit(value);
}

/** Elements that print something other than text found on the page. */
const PRINTS = new Set([
  "text",
  "symbol",
  "equation",
  "context",
  "image",
  "raw",
  "ref",
  "cite",
  "footnote",
]);

/** Elements with a marker, which the tree does not hold, before their text. */
const MARKED = new Set(["list-item", "enum-item"]);
