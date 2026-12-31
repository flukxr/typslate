/** Headings, and what a template prints for them. */
import type { Block, Inline } from "../../ir/types.js";
import type { RawNode } from "../raw.js";
import type { PagedLine } from "../paged/lines.js";
import { core, headingOverrides, keyOf } from "../heading-layout.js";
import { inlinesOf } from "../inlines/inlines.js";
import { normalizeInlines, inlinesText } from "../inlines/normalize.js";
import {
  labelName,
  field,
  isNode,
  plainText,
  stringField,
  wholeText,
} from "../nodes.js";
import { matching, type ReadState } from "../state.js";
import { endOfNumber } from "../captions.js";
import { firstText } from "./figure-labels.js";
import { lookOf } from "./heading-styles.js";
import { prefixOf, piecesOf, lineAt, printedLine, asPrinted } from "./lines.js";
import { isBelowText, runsOn } from "./placing.js";
import { BlockStream } from "./stream.js";

/** A heading, with what a show rule prints above it. */
export function readHeading(out: BlockStream, node: RawNode): void {
  const { state, blocks } = out;
  const label = labelName(node.label);
  // A heading's look is its style's, and the outline lists its text as
  // written, without the capitals a show rule may set
  const outer = state.plain;
  state.plain = true;
  const written = normalizeInlines(inlinesOf(state, field(node, "body")));
  state.plain = outer;
  const key = keyOf(wholeText(field(node, "body")));
  const numbered = state.headings.take(
    matching(label, (item) => item.key === key),
  );
  const page = numbered?.page;
  const level =
    typeof node.fields.depth === "number"
      ? node.fields.depth
      : typeof node.fields.level === "number"
        ? node.fields.level
        : 1;
  const laid = state.headingStyles.take(
    matching(label, (item) => keyOf(item.text) === key),
  );
  const printed = laid?.style;
  const { lead = [], instead } = laid ?? {};
  const ownCapitals = state.contents.writtenCapitals.has(level);
  // The text of a context block is all that was printed, the number and what
  // a show rule prints around it too
  const told = contextFirst(field(node, "body")) ? numbered?.number : undefined;
  const alone = told ? withoutNumber(written, told) : undefined;
  const holdsNumber =
    told !== undefined &&
    !alone &&
    endOfNumber(beforeTyped(written, field(node, "body")), told) !== undefined;
  const text = alone ?? written;
  const content = ownCapitals && laid?.capitals ? inUpperCase(text) : text;
  const prefix = prefixOf(state, node);
  const empty = content.length === 0;
  if (
    !instead &&
    hasContext(state, field(node, "body")) &&
    // Text printed before the tree's own that is more than the number
    (empty ||
      (contextFirst(field(node, "body")) &&
        prefix !== undefined &&
        core(prefix) !== core(numbered?.number ?? "") &&
        !core(inlinesText(written)).startsWith(core(prefix))))
  )
    state.journal?.lost(
      "heading-text",
      "what a context block prints in a heading was not found: the heading " +
        (empty ? "is empty" : "is left without it"),
      { element: "heading", ...(prefix && !empty ? { sample: prefix } : {}) },
    );
  const number = numberBeside(
    holdsNumber ? undefined : numbered?.number,
    prefix,
    lead,
    instead,
  );
  const levelStyle = state.levelStyles.find(
    (item) => item.level === printed?.level,
  );
  const overrides = printed && headingOverrides(printed, levelStyle);
  // In a cell a heading stands in from the cell's edge, as where a
  // template sets a marker before it
  const first = state.inCell ? piecesOf(state, [node])[0] : undefined;
  const inCell =
    first && state.cellLeft !== undefined
      ? Math.round((first.x - state.cellLeft) * 100) / 100
      : undefined;
  const placed =
    inCell !== undefined && (inCell > 0.5 || levelStyle?.indent)
      ? { ...overrides, indent: inCell > 0.5 ? inCell : 0 }
      : overrides;
  // A heading of a level that starts a page, set below text on its
  // page, is one the template let run on
  const above = lead[0] && lineAt(state, lead[0]);
  const startsPage =
    levelStyle?.startsPage === true &&
    !(above ? isBelowText(state, above) : runsOn(state, node));
  const style =
    levelStyle?.startsPage && (!startsPage || lead.length > 0)
      ? { ...placed, startsPage: false }
      : placed;
  // What a show rule prints above the heading comes before it as text
  if (lead.length > 0) {
    if (startsPage) {
      const pageBreak: Block = { type: "page-break" };
      state.weakBreaks.add(pageBreak);
      blocks.push(pageBreak);
    }
    for (const line of lead) blocks.push(printedLine(state, line, true));
  }
  const listed = listingOf(
    state,
    laid?.id,
    level,
    [number, inlinesText(content, "printed")].filter(Boolean).join(" "),
    content.every(isPlain),
  );
  const look = lookOf(piecesOf(state, [node]));
  if (look)
    state.headingLooks.push({
      level,
      ...look,
      ...(!ownCapitals && inCapitals(state, node)
        ? { caps: true as const }
        : {}),
      ...colorOf(state, field(node, "body")),
    });
  out.add(
    {
      type: "heading",
      level,
      content: instead
        ? [
            {
              type: "text",
              text: instead.map((line) => line.text).join(" "),
            },
          ]
        : content,
      ...(label ? { label } : {}),
      ...(number ? { number } : {}),
      ...(page ? { page } : {}),
      ...listed,
      ...(node.fields.outlined === false ? { outlined: false as const } : {}),
      ...(style ? { style } : {}),
      ...(laid?.lines !== undefined ? { lines: laid.lines } : {}),
      ...(laid?.pitch !== undefined ? { pitch: laid.pitch } : {}),
    },
    [node],
  );
  if (numbered?.at) state.headingPlaces.set(blocks.at(-1)!, numbered.at);
  if (instead) {
    const first = lineAt(state, instead[0]!);
    const last = lineAt(state, instead.at(-1)!);
    if (first && last) state.extents.set(blocks.at(-1)!, { first, last });
  }
}

/**
 * A heading's number beside its text. Where a show rule prints lines above
 * the text that end in the number, as "Appendix A" does, and none beside
 * it, those lines tell it; nor has a heading printed as something else one.
 */
function numberBeside(
  number: string | undefined,
  prefix: string | undefined,
  lead: readonly PagedLine[],
  instead: readonly PagedLine[] | undefined,
): string | undefined {
  if (!number || instead) return undefined;
  if (lead.length === 0) return asPrinted(number, prefix);
  const above = core(lead.map((line) => line.text).join(""));
  return core(prefix ?? "") === above && above.endsWith(core(number))
    ? undefined
    : number;
}

/** Whether content starts with what a `context` block prints. */
function contextFirst(value: unknown): boolean {
  if (Array.isArray(value)) {
    const first = value.find((item) => !isNode(item) || item.kind !== "space");
    return contextFirst(first);
  }
  return (
    isNode(value) &&
    (value.kind === "context" ||
      contextFirst(value.fields.children ?? value.fields.body))
  );
}

/** The text a heading starts with that its `body` does not hold as typed. */
function beforeTyped(written: readonly Inline[], body: unknown): string {
  const text = inlinesText(written).trim();
  const typed = plainText(body).trim();
  return text.endsWith(typed)
    ? text.slice(0, text.length - typed.length)
    : text;
}

/** Inlines without the `number` and the space they start with, if they do. */
function withoutNumber(
  inlines: readonly Inline[],
  number: string,
): Inline[] | undefined {
  const [first, ...rest] = inlines;
  if (!first) return undefined;
  if (first.type === "text")
    return first.text.startsWith(`${number} `)
      ? [
          { ...first, text: first.text.slice(number.length).trimStart() },
          ...rest,
        ]
      : undefined;
  if (
    first.type !== "strong" &&
    first.type !== "emph" &&
    first.type !== "styled"
  )
    return undefined;
  const content = withoutNumber(first.content, number);
  return content && [{ ...first, content }, ...rest];
}

/** Whether a `context` block the layout does not tell is part of content. */
function hasContext(state: ReadState, value: unknown): boolean {
  if (Array.isArray(value))
    return value.some((item) => hasContext(state, item));
  if (!isNode(value)) return false;
  if (value.kind === "context") return !state.drawn.has(value);
  return Object.values(value.fields).some((item) => hasContext(state, item));
}

/** Inlines with their text in capitals, as printed. */
export function inUpperCase(inlines: readonly Inline[]): Inline[] {
  return inlines.map((inline): Inline => {
    switch (inline.type) {
      case "text":
        return { type: "text", text: inline.text.toLocaleUpperCase() };
      case "strong":
      case "emph":
      case "styled":
      case "link":
        return { ...inline, content: inUpperCase(inline.content) };
      default:
        return inline;
    }
  });
}

/** Inlines a table of contents repeats as they are: text and its looks. */
function isPlain(inline: Inline): boolean {
  return inline.type === "strong" ||
    inline.type === "emph" ||
    inline.type === "styled"
    ? inline.content.every(isPlain)
    : inline.type === "text";
}

/**
 * How the tables of contents list the heading the layout knows as `id`,
 * where it tells: left out, or by a text other than its own, `text`.
 */
function listingOf(
  state: ReadState,
  id: string | undefined,
  level: number,
  text: string,
  plain: boolean,
): Pick<
  Extract<Block, { type: "heading" }>,
  "outlined" | "listedAs" | "listedIn"
> {
  if (id === undefined) return {};
  const { main, depth, listedIn } = state.contents;
  const own = listedIn.get(id);
  const row = main.get(id);
  // An entry without the number its heading has is the outline's affair
  const other =
    row !== undefined &&
    plain &&
    core(row.text) !== core(text) &&
    !core(text).endsWith(core(row.text));
  return {
    ...(main.size > 0 && row === undefined && level <= (depth ?? 6)
      ? { outlined: false as const }
      : {}),
    ...(other ? { listedAs: row.text } : {}),
    ...(own ? { listedIn: own } : {}),
  };
}

/** The colour of the first text of a heading, where not the body text's. */
function colorOf(
  state: ReadState,
  body: RawNode | undefined,
): { color?: string } {
  const node = firstText(state, body)?.node;
  const color = node && state.looks.get(node)?.style?.color;
  return color ? { color } : {};
}

/**
 * Whether `upper` printed all of `node`'s text that was matched to the
 * page in capitals. False when none was, or none needed it.
 */
function inCapitals(state: ReadState, node: RawNode): boolean {
  let upper = false;
  const visit = (value: unknown): boolean => {
    if (Array.isArray(value)) return value.every(visit);
    if (!isNode(value)) return true;
    const text = stringField(value, "text");
    // Text written in capitals tells nothing
    if (
      text !== undefined &&
      state.positions.has(value) &&
      text !== text.toLocaleUpperCase()
    ) {
      if (!state.looks.get(value)?.upper) return false;
      upper = true;
    }
    return Object.values(value.fields).every(visit);
  };
  return visit(node.fields.body) && upper;
}
