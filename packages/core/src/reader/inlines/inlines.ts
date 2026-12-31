/** Text and what is in it. */
import type { Inline } from "../../ir/types.js";
import type { RawNode } from "../raw.js";
import { linesOf, readingOf } from "../blocks/drawn.js";
import { formulaOf } from "../formulas.js";
import { inlinesFromPart } from "../from-paged.js";
import { trackOf } from "../layout.js";
import type { PrintedContext } from "../printed.js";
import type { Look } from "../printed/looks.js";
import { DRAWING } from "../printed/match-tree.js";
import {
  flatten,
  isNode,
  stringField,
  plainText,
  field,
  labelName,
} from "../nodes.js";
import type { PrintedReference, ReadState } from "../state.js";
import { noteUnsupported } from "../unsupported.js";
import { unstyled, normalizeInlines } from "./normalize.js";

/** What Typst printed for the next reference to `key`, if the probes saw it. */
function printed(
  queues: Map<string, PrintedReference[]>,
  key: string,
): PrintedReference | undefined {
  const queue = queues.get(key);
  if (!queue || queue.length === 0) return undefined;
  // Keep the last one for references the probes did not see
  return queue.length > 1 ? queue.shift() : queue[0];
}

/** The most letters taken for what a show rule prints for a reference. */
const LONGEST_REFERENCE = 60;

/** What a show rule printed for a reference, if that is known. */
function drawnText(printed: PrintedContext | undefined): string | undefined {
  if (printed?.joined) return "";
  const text = printed?.text ?? "";
  return text !== "" && text.length <= LONGEST_REFERENCE ? text : undefined;
}

/** What Typst breaks a line at in text: Unicode's mandatory breaks. */
const NEWLINE = /\r\n|[\n\v\f\r\u0085\u2028\u2029]/;

/** What holds nothing but text, so that it starts and ends in its letters. */
const RUNS = new Set(["text", "strong", "emph"]);

export function inlinesOf(
  state: ReadState,
  node: RawNode | undefined,
): Inline[] {
  return inlinesFromStream(state, flatten(node));
}

export function inlinesFromStream(
  state: ReadState,
  stream: readonly RawNode[],
): Inline[] {
  const out: Inline[] = [];
  // Text not found among the printed pieces looks like the text before it
  // rather than the body's: a set rule around both changed them alike
  let lastLook: Look | undefined;
  const lookAt = (node: RawNode) =>
    state.plain
      ? undefined
      : state.positions.has(node)
        ? state.looks.get(node)
        : lastLook;
  for (const [index, node] of stream.entries()) {
    switch (node.kind) {
      case "text": {
        const text = stringField(node, "text") ?? "";
        const parts = (state.plain ? undefined : state.parts.get(node)) ?? [
          { text, look: lookAt(node) },
        ];
        lastLook = parts.at(-1)!.look;
        for (const { text, look } of parts)
          // A newline in a string breaks the line, as in Typst; markup
          // turns the newlines it is written with into spaces
          text.split(NEWLINE).forEach((part, index) => {
            if (index > 0) out.push({ type: "line-break" });
            if (part !== "") out.push(looking(look, part));
          });
        break;
      }
      // An escape such as `\_` is a symbol, printed like the text before it
      case "symbol":
        out.push(looking(lookAt(node), stringField(node, "text") ?? ""));
        break;
      case "space":
        out.push({ type: "text", text: " " });
        break;
      case "h":
        out.push(
          trackOf(node.fields.amount)?.kind === "fr"
            ? { type: "fill" }
            : { type: "text", text: " " },
        );
        break;
      case "smartquote":
        out.push(
          looking(lookAt(node), state.quotes.get(node) ?? plainText(node)),
        );
        break;
      case "linebreak":
        out.push({ type: "line-break" });
        break;
      case "strong":
        out.push({
          type: "strong",
          content: unstyled(inlinesOf(state, field(node, "body")), "bold"),
        });
        break;
      case "emph":
        out.push({
          type: "emph",
          content: unstyled(inlinesOf(state, field(node, "body")), "italic"),
        });
        break;
      case "raw":
        out.push({ type: "code", text: stringField(node, "text") ?? "" });
        break;
      case "sub":
      case "super":
        out.push(scriptOf(state, node, lastLook));
        break;
      // Decorations the IR does not model yet: their text keeps its looks
      case "smallcaps":
      case "underline":
      case "overline":
      case "strike":
      case "highlight": {
        const body = inlinesOf(state, field(node, "body"));
        state.journal?.approximated(
          "decoration",
          `${node.kind} is not carried over: the text is kept without it`,
          { element: node.kind, sample: plainText(node) },
        );
        out.push(...body);
        break;
      }
      case "link": {
        const dest = node.fields.dest;
        const text = typeof dest === "string" ? dest : "";
        const url = /^<.+>$/s.test(text) ? `#${labelName(text)}` : text;
        const body = inlinesOf(state, field(node, "body"));
        out.push({
          type: "link",
          url,
          content: body.length > 0 ? body : [{ type: "text", text: url }],
        });
        break;
      }
      case "ref":
      case "cite": {
        const target =
          labelName(
            node.kind === "ref" ? node.fields.target : node.fields.key,
          ) ?? "";
        const drawn = drawnText(state.contexts.get(node));
        const { text = drawn, note } =
          (drawn === undefined
            ? printed(node.kind === "ref" ? state.refs : state.cites, target)
            : undefined) ?? {};
        if (text === undefined && target !== "")
          state.journal?.approximated(
            "reference-text",
            "what is printed for a reference was not found, as when a show " +
              "rule draws it itself: the name of its label stands in for it",
            { element: node.kind, sample: target },
          );
        // Typst groups citations separated only by spaces and prints the
        // group at its first key, so the space before a later key goes too
        const previous = out[out.length - 1];
        if (
          text === "" &&
          previous?.type === "text" &&
          previous.text.trim() === "" &&
          (node.kind === "ref" ||
            ["ref", "footnote"].includes(out[out.length - 2]?.type ?? ""))
        )
          out.pop();
        if (note) {
          out.push(...inlinesFromPart(note, readingOf(state)));
          break;
        }
        if (note === null)
          state.journal?.lost(
            "citation-note",
            "what a citation says in a footnote is left out, and only its " +
              "mark kept: that text is read from Typst's layout",
            { element: node.kind, sample: target },
          );
        out.push({
          type: "ref",
          target,
          ...(text !== undefined ? { text } : {}),
        });
        break;
      }
      case "equation":
        out.push({ type: "math", math: formulaOf(state, node) });
        break;
      case "layout":
      case "context": {
        // Laid out only where it is used: the layout has it, or else the
        // stream of printed text
        const part = state.drawn.get(node);
        if (part) {
          out.push(
            ...inlinesFromPart(part, readingOf(state), linesOf(state, part)),
          );
          break;
        }
        const printed = state.contexts.get(node);
        if (node.kind === "layout")
          noteUnsupported(state, node, printed?.text ?? "");
        if (!printed?.text) break;
        const { apart } = printed;
        // Its own spaces at its edges are known only from where text stands
        if (apart?.before && RUNS.has(stream[index - 1]?.kind ?? ""))
          out.push({ type: "text", text: " " });
        out.push(looking(state.plain ? undefined : printed.look, printed.text));
        if (apart?.after && RUNS.has(stream[index + 1]?.kind ?? ""))
          out.push({ type: "text", text: " " });
        break;
      }
      case "footnote":
        out.push({
          type: "footnote",
          content: normalizeInlines(inlinesOf(state, field(node, "body"))),
        });
        break;
      default: {
        const text = plainText(withContexts(state, node));
        noteUnsupported(state, node, text);
        if (text) out.push({ type: "text", text });
      }
    }
  }
  return out;
}

/**
 * What `sub` or `super` holds. Where the font has no small raised letters
 * Typst prints smaller ones, so the size printed is not the text's own: that
 * of the text before it (`before`) is, or the body's.
 */
function scriptOf(
  state: ReadState,
  node: RawNode,
  before: Look | undefined,
): Inline {
  const script = node.kind as "sub" | "super";
  const content = unstyled(inlinesOf(state, field(node, "body")), "size");
  if (hasScript(content))
    state.journal?.approximated(
      "decoration",
      `what ${script} holds is raised or lowered once: Word has one level`,
      { element: script, sample: plainText(node) },
    );
  const size = before?.style?.size;
  return {
    type: "styled",
    style: { ...(size !== undefined ? { size } : {}), script },
    content,
  };
}

/** Whether any of the inlines is raised or lowered. */
function hasScript(inlines: readonly Inline[]): boolean {
  return inlines.some(
    (inline) =>
      (inline.type === "styled" && inline.style.script !== undefined) ||
      (inline.type !== "footnote" &&
        "content" in inline &&
        hasScript(inline.content)),
  );
}

/** A node of which only the text is kept, with what its contexts printed. */
function withContexts(state: ReadState, node: RawNode): RawNode {
  const filled = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(filled);
    if (!isNode(value)) return value;
    if (DRAWING.has(value.kind))
      return {
        kind: "text",
        fields: { text: state.contexts.get(value)?.text ?? "" },
      };
    const { kind, fields } = value;
    return {
      kind,
      fields: Object.fromEntries(
        Object.entries(fields).map(([key, inner]) => [key, filled(inner)]),
      ),
    };
  };
  return state.contexts.size > 0 ? (filled(node) as RawNode) : node;
}

/** Text as it looks once printed: in capitals, or styled apart. */
export function looking(look: Look | undefined, text: string): Inline {
  const printed: Inline = {
    type: "text",
    text: look?.upper
      ? text.toLocaleUpperCase()
      : look?.lower
        ? text.toLocaleLowerCase()
        : text,
  };
  return look?.style
    ? { type: "styled", style: look.style, content: [printed] }
    : printed;
}
