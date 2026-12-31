/** Listings. */
import {
  BorderStyle,
  LineRuleType,
  Paragraph,
  ShadingType,
  TextRun,
} from "docx";
import type { CodeBlock } from "@typslate/core";
import { multipleOf, twips } from "../style.js";
import { DocxState, type DocxBlock } from "./state.js";

/** A listing, a paragraph for each of its lines. */
export function writeCode(
  state: DocxState,
  block: CodeBlock,
  before: number | undefined,
): DocxBlock[] {
  const spaced = before === undefined ? {} : { before };
  const { lineSpacing } = state.style?.code ?? {};
  const frame = block.frame ?? state.style?.code?.frame ?? false;
  // Code stands on grey unless Typst is known to have set it apart in
  // another way, or not at all
  const fill =
    block.background ?? (state.style?.code?.frame || frame ? "none" : "F2F2F2");
  return block.text.split("\n").map(
    (line, index) =>
      new Paragraph({
        // Word draws one frame around lines with the same borders
        ...(fill !== "none"
          ? {
              shading: {
                type: ShadingType.CLEAR,
                fill: fill.toUpperCase(),
                color: "auto",
              },
            }
          : {}),
        ...(frame ? { border: CODE_FRAME } : {}),
        ...(state.keptWithCaption ? { keepNext: true } : {}),
        // An empty line is as tall as its paragraph's mark
        ...(lineSpacing !== undefined ? { run: state.code } : {}),
        spacing: {
          before: 0,
          after: 0,
          ...(lineSpacing !== undefined
            ? multipleOf(lineSpacing)
            : block.pitch !== undefined
              ? { line: twips(block.pitch), lineRule: LineRuleType.EXACT }
              : {}),
          ...(index === 0 ? spaced : {}),
        },
        children: [new TextRun({ text: line, ...state.code })],
      }),
  );
}

/** The frame around code, in eighths of a point and points. */
const FRAME_LINE = {
  style: BorderStyle.SINGLE,
  size: 4,
  space: 1,
  color: "000000",
};

const CODE_FRAME = {
  top: FRAME_LINE,
  bottom: FRAME_LINE,
  left: FRAME_LINE,
  right: FRAME_LINE,
};
