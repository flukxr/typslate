/** Text with its spaces and formatting cleaned up. */
import type { Inline, RunStyle } from "../../ir/types.js";

/**
 * Plain text of inlines. References count as the text Typst printed for them
 * with `refs: "printed"`, and as nothing otherwise, as in the body of an
 * element Typst serialised. With `"marked"` a formula and the mark of a
 * footnote are a `GAP`, with `"gaps"` a reference too.
 */
export function inlinesText(
  inlines: readonly Inline[],
  refs: "printed" | "none" | "marked" | "gaps" = "none",
): string {
  const gap = refs === "marked" || refs === "gaps" ? GAP : undefined;
  return inlines
    .map((inline) => {
      switch (inline.type) {
        case "text":
        case "code":
          return inline.text;
        case "strong":
        case "emph":
        case "styled":
        case "link":
          return inlinesText(inline.content, refs);
        case "line-break":
          return "\n";
        case "fill":
          return " ";
        case "math":
          return gap ?? inline.math.text;
        case "ref":
          if (refs === "gaps") return GAP;
          return refs === "none" ? "" : (inline.text ?? "");
        case "footnote":
        case "page-number":
        case "running-heading":
          return gap ?? "";
      }
    })
    .join("");
}

/**
 * What stands in a text for a formula, a reference or a footnote, whose
 * printed text the tree does not hold.
 */
export const GAP = "\uFFFC";

export const SPACES = /[ \t\n]+/g;

/** Inlines without a part of their look: strong text is bold anyway. */
export function unstyled(
  inlines: readonly Inline[],
  part: keyof RunStyle,
): Inline[] {
  return inlines.flatMap((inline): Inline[] => {
    if (inline.type !== "styled") return [inline];
    const { [part]: _, ...style } = inline.style;
    const content = unstyled(inline.content, part);
    return Object.keys(style).length > 0
      ? [{ ...inline, style, content }]
      : content;
  });
}

/**
 * The spaces that formatting without visible text holds, if it is such: its
 * only content was a block that ended the paragraph, or the space between two
 * words a show rule sets apart.
 */
function spacesIn(inline: Inline): string | undefined {
  if (
    inline.type !== "strong" &&
    inline.type !== "emph" &&
    inline.type !== "styled"
  )
    return undefined;
  let spaces = "";
  for (const child of inline.content) {
    const held =
      child.type === "text" && child.text.trim() === ""
        ? child.text
        : spacesIn(child);
    if (held === undefined) return undefined;
    spaces += held;
  }
  return spaces;
}

/**
 * Merges adjacent text and collapses whitespace. The edges keep their spaces:
 * they part the run from its neighbours.
 */
function joinText(inlines: readonly Inline[]): Inline[] {
  const joined: Inline[] = [];
  for (const inline of inlines) {
    const previous = joined[joined.length - 1];
    if (inline.type === "text" && previous?.type === "text")
      joined[joined.length - 1] = {
        type: "text",
        text: (previous.text + inline.text).replace(SPACES, " "),
      };
    else joined.push(inline);
  }
  return joined;
}

/** Merges adjacent text, collapses whitespace and trims the edges of a paragraph. */
export function normalizeInlines(inlines: readonly Inline[]): Inline[] {
  const merged: Inline[] = [];
  for (const given of inlines) {
    const spaces = spacesIn(given);
    const inline: Inline =
      spaces === undefined ? given : { type: "text", text: spaces };
    const previous = merged[merged.length - 1];
    // Text that looks the same is one run, spaces between its words included
    if (inline.type === "styled") {
      const space =
        previous?.type === "text" && previous.text.trim() === ""
          ? previous
          : undefined;
      const before = space ? merged[merged.length - 2] : previous;
      if (
        before?.type === "styled" &&
        JSON.stringify(before.style) === JSON.stringify(inline.style)
      ) {
        if (space) merged.pop();
        merged[merged.length - 1] = {
          ...before,
          content: joinText([
            ...before.content,
            ...(space ? [space] : []),
            ...inline.content,
          ]),
        };
        continue;
      }
    }
    if (inline.type === "text" && previous?.type === "text") {
      merged[merged.length - 1] = {
        type: "text",
        text: previous.text + inline.text,
      };
    } else {
      merged.push(inline);
    }
  }

  const collapsed = merged
    .map((inline): Inline =>
      inline.type === "text"
        ? { type: "text", text: inline.text.replace(/[ \t\n]+/g, " ") }
        : inline,
    )
    .filter((inline) => !(inline.type === "text" && inline.text === ""));

  // A reference that printed nothing leaves one space between its neighbours
  collapsed.forEach((inline, index) => {
    if (inline.type !== "ref" || inline.text !== "") return;
    const before = collapsed[index - 1];
    const after = collapsed[index + 1];
    if (
      before?.type === "text" &&
      before.text.endsWith(" ") &&
      (after === undefined ||
        (after.type === "text" && /^[\s.,;:!?)»]/.test(after.text)))
    )
      collapsed[index - 1] = { type: "text", text: before.text.trimEnd() };
  });

  // Typst sets the mark of a footnote right after the word before it
  collapsed.forEach((inline, index) => {
    const before = collapsed[index - 1];
    if (inline.type === "footnote" && before?.type === "text")
      collapsed[index - 1] = {
        type: "text",
        text: before.text.replace(/ $/, ""),
      };
  });

  // A line starts and ends without the spaces around a line break, a fill
  // takes the spaces next to it in, and a break at the very end adds no line
  for (let index = 0; index < collapsed.length; index++) {
    const type = collapsed[index]!.type;
    if (type !== "line-break" && type !== "fill") continue;
    const before = collapsed[index - 1];
    if (before?.type === "text")
      collapsed[index - 1] = { type: "text", text: before.text.trimEnd() };
    const after = collapsed[index + 1];
    if (after?.type === "text")
      collapsed[index + 1] = { type: "text", text: after.text.trimStart() };
  }
  while (
    collapsed.length > 0 &&
    (collapsed.at(-1)!.type === "line-break" ||
      (collapsed.at(-1)!.type === "text" &&
        (collapsed.at(-1) as { text: string }).text.trim() === ""))
  )
    collapsed.pop();

  const first = collapsed[0];
  if (first?.type === "text")
    collapsed[0] = { type: "text", text: first.text.trimStart() };
  const lastIndex = collapsed.length - 1;
  const last = collapsed[lastIndex];
  if (last?.type === "text")
    collapsed[lastIndex] = { type: "text", text: last.text.trimEnd() };

  return collapsed.filter(
    (inline) => !(inline.type === "text" && inline.text === ""),
  );
}
