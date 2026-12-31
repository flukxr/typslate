/** Kinds of blocks, and the blocks inside them. */
import type { Block } from "@typslate/core";
import { textOf } from "./inlines.js";
import { CONTINUED } from "./names.js";

export type Of<T extends Block["type"]> = Extract<Block, { type: T }>;

/** The kind a figure is numbered by; one without a kind is a picture. */
export const kindOf = (figure: Of<"figure">) => figure.kind ?? "image";

/** Whether a figure has a number: `Продолжение рисунка 1.2` repeats one. */
export const isNumbered = (figure: Of<"figure">) =>
  figure.caption !== undefined &&
  !CONTINUED.test(textOf(figure.caption).trimStart());

export const isSpace = (block: Block) =>
  block.type === "spacing" || block.type === "page-break";

export function eachChild(block: Block, visit: (child: Block) => void) {
  if (block.type === "figure") block.body.forEach(visit);
  else if (block.type === "list")
    block.items.forEach((item) => item.forEach(visit));
  else if (block.type === "table")
    block.rows.forEach((row) =>
      row.forEach((cell) => cell.content.forEach(visit)),
    );
}

export function nextIndex(blocks: readonly Block[], index: number) {
  for (let next = index + 1; next < blocks.length; next++)
    if (blocks[next]!.type !== "spacing") return next;
  return undefined;
}
