/** Notes on content that is not carried over. */
import type { RawNode } from "./raw.js";
import { IGNORED, field, isNode, plainText } from "./nodes.js";
import type { ReadState } from "./state.js";

/** Elements that print nothing of their own. */
const SILENT = new Set([
  ...IGNORED,
  "hide",
  "parbreak",
  "v",
  "colbreak",
  // `place.flush` places what is still floating and prints nothing
  "flush",
]);

/** Shapes Typst draws with a stroke unless told otherwise. */
const STROKED = new Set(["rect", "square", "circle", "ellipse"]);

/** Drawings with no text of their own. */
const DRAWINGS = new Set(["line", "polygon", "path", "curve"]);

/** Elements that move or turn their content. */
const PLACING = new Set(["place", "move", "rotate", "scale", "skew"]);

/**
 * Notes an element the reader takes only the text of: what of it is lost.
 * A box without fill or stroke loses nothing that shows.
 */
export function noteUnsupported(state: ReadState, node: RawNode, text: string) {
  const journal = state.journal;
  if (!journal || SILENT.has(node.kind)) return;
  // A list or other container without items prints nothing
  const children = node.fields.children;
  if (Array.isArray(children) && children.length === 0) return;
  const element = node.kind;
  const details = { element, sample: text };
  if (element === "image") {
    journal.lost("image", "a picture inside a line of text is left out", {
      element,
      ...(typeof node.fields.source === "string"
        ? { sample: node.fields.source }
        : {}),
    });
  } else if (element === "box" || STROKED.has(element)) {
    const framed =
      STROKED.has(element) ||
      isSet(node.fields.fill) ||
      isSet(node.fields.stroke);
    if (!framed) {
      // A box shows what it holds: a picture or drawing in it is lost
      const drawn = text ? undefined : drawingIn(field(node, "body"));
      if (drawn === "image")
        journal.lost("image", "a picture inside a line of text is left out", {
          element: "image",
        });
      else if (drawn) journal.lost("shape", `${drawn} is not drawn`, details);
      return;
    }
    if (text)
      journal.approximated(
        "frame",
        `the text of ${element} is kept without its frame or fill`,
        details,
      );
    else journal.lost("shape", `${element} is not drawn`, details);
  } else if (DRAWINGS.has(element)) {
    journal.lost("shape", `${element} is not drawn`, details);
  } else if (PLACING.has(element)) {
    if (text) notePosition(state, node);
    else
      journal.lost(
        "position",
        `what ${element} holds is left out: it has no text`,
        details,
      );
  } else if (text) {
    journal.approximated(
      "unsupported-element",
      `${element} is not supported: only its text is kept`,
      details,
    );
  } else {
    journal.lost(
      "unsupported-element",
      `${element} is not supported and has no text: it is left out`,
      details,
    );
  }
}

/** The first picture or drawing in a subtree, by its element. */
function drawingIn(node: RawNode | undefined): string | undefined {
  if (!node) return undefined;
  if (
    node.kind === "image" ||
    STROKED.has(node.kind) ||
    DRAWINGS.has(node.kind)
  )
    return node.kind;
  for (const value of Object.values(node.fields))
    for (const item of Array.isArray(value) ? value : [value]) {
      if (!isNode(item)) continue;
      const found = drawingIn(item);
      if (found) return found;
    }
  return undefined;
}

/** Notes content kept in the flow of the text, not where Typst put it. */
export function notePosition(state: ReadState, node: RawNode) {
  state.journal?.approximated(
    "position",
    `the content of ${node.kind} is kept in the flow of text, not where Typst put it`,
    { element: node.kind, sample: plainText(node) },
  );
}

/** Notes columns, which are written as one; a single one loses nothing. */
export function noteColumns(state: ReadState, node: RawNode) {
  if (node.fields.count === 1) return;
  state.journal?.approximated(
    "unsupported-element",
    "the content of columns is kept in one column",
    { element: "columns", sample: plainText(node) },
  );
}

/** Notes a block whose fill or stroke the IR does not keep. */
export function noteFrame(state: ReadState, node: RawNode) {
  if (!isSet(node.fields.fill) && !isSet(node.fields.stroke)) return;
  state.journal?.approximated(
    "frame",
    "the content of block is kept without its frame or fill",
    { element: "block", sample: plainText(node) },
  );
}

/** Whether a fill or stroke field draws something. */
function isSet(value: unknown): boolean {
  return value !== undefined && value !== null && value !== "none";
}
