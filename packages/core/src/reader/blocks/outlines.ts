/** Tables of contents and bibliographies. */
import type { Inline } from "../../ir/types.js";
import type { RawNode } from "../raw.js";
import { inlinesOf } from "../inlines/inlines.js";
import { normalizeInlines } from "../inlines/normalize.js";
import { field } from "../nodes.js";
import { inUpperCase } from "./headings.js";
import { printedLine, pitchOfBody } from "./lines.js";
import { BlockStream } from "./stream.js";

/** A bibliography, as Typst formatted it. */
export function readBibliography(out: BlockStream): void {
  const { state, blocks } = out;
  const formatted = state.bibliographies.shift();
  const page = state.bibliographyPages.take();
  blocks.push({
    type: "bibliography",
    ...(formatted?.title ? { title: formatted.title } : {}),
    ...(page ? { page } : {}),
    entries: formatted?.entries ?? [],
  });
}

/** An outline, with the title Typst printed. */
export function readOutline(out: BlockStream, node: RawNode): void {
  const { state, blocks } = out;
  const title = field(node, "title");
  // A set rule may give the depth, which the tree does not tell
  const set = state.outlines.take();
  const depth = node.fields.depth ?? set?.depth;
  const leading = set?.leading;
  const usual = state.body?.leading;
  const target = figuresOf(node.fields.target);
  // Typst prints a heading as the title, localised when it is not set
  const printedTitle = state.outlineTitles.take();
  const own: Inline[] = title
    ? normalizeInlines(inlinesOf(state, title))
    : printedTitle
      ? [{ type: "text", text: printedTitle }]
      : [];
  const titled = state.titleCapitals.take()?.capitals;
  blocks.push({
    type: "outline",
    ...(title || printedTitle
      ? { title: titled ? inUpperCase(own) : own }
      : {}),
    ...(typeof depth === "number"
      ? { depth }
      : state.contents.depth !== undefined && target.figures === undefined
        ? { depth: state.contents.depth }
        : {}),
    ...(leading !== undefined &&
    usual !== undefined &&
    Math.abs(leading - usual) > 0.05
      ? { leading }
      : {}),
    ...target,
  });
}

/** A table of contents a template prints itself. */
export function readOwnContents(out: BlockStream, node: RawNode): void {
  const { state, blocks } = out;
  const own = state.contents.own.get(node)!;
  for (const line of own.head) blocks.push(printedLine(state, line, true));
  // The space Typst set between the last of them and the first row
  const gap = own.gap - (pitchOfBody(state) ?? own.gap);
  if (gap >= 1)
    blocks.push({ type: "spacing", size: Math.round(gap * 100) / 100 });
  blocks.push({ type: "outline", list: own.list });
}

/**
 * What an outline lists, from its target as Typst writes the selector:
 * `figure` or `figure.where(kind: ...)` lists figures; anything else is
 * read as headings, the default.
 */
function figuresOf(target: unknown): { figures?: { kind?: string } } {
  if (typeof target !== "string") return {};
  if (target === "figure") return { figures: {} };
  const match = /^figure\.where\(kind: (?:"([^"]*)"|([\w.]+))\)$/.exec(target);
  if (!match) return {};
  // An element function names the kind as its repr does, without the
  // module: `math.equation` is `equation`
  return { figures: { kind: match[1] ?? match[2]!.split(".").pop()! } };
}
