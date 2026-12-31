/** Figures and their captions. */
import type { Block } from "@typslate/core";
import { plainLook, textOf, withoutStart, withoutStop } from "./inlines.js";
import { formatCode, formatInner } from "./blocks.js";
import type { Kind } from "./guide.js";
import { fitted, unplaced } from "./heights.js";
import { isNumbered, kindOf, type Of } from "./kinds.js";
import { lastNumber, optional, TYPED_CAPTION } from "./names.js";
import { renumbered } from "./references.js";
import { Thesis } from "./state.js";
import { formatTable } from "./tables.js";

export function formatFigure(thesis: Thesis, figure: Of<"figure">): Block {
  const name = kindOf(figure);
  const kind: Kind | undefined = thesis.guide.kinds[name];
  const body = figure.body.flatMap((block): Block[] => {
    if (block.type === "table" && name === "table")
      return [formatTable(thesis, { ...block, borders: undefined })];
    if (block.type === "code-block") return [formatCode(thesis, block)];
    if (block.type === "image") return [fitted(thesis, block)];
    // A figure of several, each with a caption of its own
    if (block.type === "figure") return [unplaced(block)];
    return formatInner(thesis, block).map((item) =>
      item.type === "paragraph"
        ? { ...item, align: "center", firstLineIndent: 0 }
        : item,
    );
  });
  const { label } = figure;
  const shared = {
    type: "figure" as const,
    body,
    kind: name,
    ...(label !== undefined ? { label } : {}),
  };
  if (!figure.caption) return shared;
  const typed = TYPED_CAPTION.exec(textOf(figure.caption).trimStart());
  const caption = withoutStop(
    plainLook(
      typed && figure.captionPrefix === undefined
        ? withoutStart(figure.caption, typed[0].length)
        : figure.caption,
    ),
  );
  const captioned = {
    ...shared,
    caption,
    captionPosition:
      kind?.captionPosition ?? figure.captionPosition ?? "bottom",
    captionAlign: kind?.captionAlign ?? ("center" as const),
  };
  if (!isNumbered(figure)) return captioned;
  const number = thesis.count(name);
  const old = lastNumber(figure.captionPrefix ?? typed?.[0] ?? "");
  renumbered(thesis, "figure", old, number, textOf(caption));
  // A kind of the author's own keeps its word, such as «Алгоритм»
  const word =
    kind?.caption ?? /^\p{L}+/u.exec(figure.captionPrefix ?? "")?.[0] ?? "";
  thesis.target(label, {
    word: kind?.reference ?? word.toLocaleLowerCase("ru"),
    ...optional(number),
  });
  if (number === undefined) return captioned;
  const mark = [word, number].filter(Boolean).join(" ");
  return {
    ...captioned,
    captionPrefix:
      textOf(caption).trim() === ""
        ? mark
        : `${mark}${thesis.guide.captionSeparator}`,
  };
}
