/** Headers and footers. */
import { Footer, Header, Paragraph } from "docx";
import type { Furniture, FurnitureLine, Inline } from "@typslate/core";
import { alignmentOf } from "../style.js";
import { writeInlines } from "./inlines.js";
import { lineOf } from "./line-height.js";
import { DocxState } from "./state.js";

/** A page header or footer: the first page's, when it differs, and the rest's. */
export function writeFurniture<T extends typeof Header | typeof Footer>(
  state: DocxState,
  furniture: Furniture | undefined,
  Kind: T,
): { default?: InstanceType<T>; first?: InstanceType<T> } | undefined {
  if (!furniture) return undefined;
  const part = (line: FurnitureLine | undefined) => {
    const alignment = alignmentOf(line?.align);
    const pitch = line && lineOf(state, line.content);
    return new Kind({
      children: [
        new Paragraph({
          ...(alignment ? { alignment } : {}),
          ...(pitch ? { spacing: pitch } : {}),
          children: line ? writeInlines(state, line.content, {}) : [],
        }),
      ],
    }) as InstanceType<T>;
  };
  return {
    default: part(furniture.rest),
    ...(furniture.first !== undefined ? { first: part(furniture.first) } : {}),
  };
}

/** `text` with the look of the first of `inlines`. */
export function leadingLook(
  inlines: readonly Inline[],
  text: string,
): Inline[] {
  const first = inlines[0];
  const run: Inline = { type: "text", text };
  return [
    first?.type === "styled"
      ? { type: "styled", style: first.style, content: [run] }
      : run,
  ];
}
