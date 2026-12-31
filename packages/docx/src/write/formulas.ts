/** Formulas on lines of their own. */
import { Paragraph, TabStopPosition, TabStopType, TextRun } from "docx";
import type { MathBlock } from "@typslate/core";
import { ommlNumberedOf, ommlOf, ommlParagraphOf } from "../math.js";
import { bodyAfter, contentLineOf, twips } from "../style.js";
import { xml } from "./inlines.js";
import { DocxState, type DocxBlock } from "./state.js";

/** A formula on a line of its own. */
export function writeMath(state: DocxState, block: MathBlock): DocxBlock[] {
  // Typst leaves the space between paragraphs around an equation
  const gap = twips(bodyAfter(state.style?.body));
  const spacing = {
    spacing: {
      ...(gap > 0 ? { before: gap, after: gap } : {}),
      ...contentLineOf(state.style?.body),
    },
  };
  if (!block.number)
    return [
      new Paragraph({
        ...spacing,
        children: state.marked(block.label, [
          xml(ommlParagraphOf(block.math.expr)),
        ]),
      }),
    ];
  const numbered = ommlNumberedOf(block.math.expr, block.number);
  if (numbered)
    return [
      new Paragraph({
        ...spacing,
        children: state.marked(block.label, [xml(numbered)]),
      }),
    ];
  const math = xml(ommlOf(block.math.expr, true));
  // Centred formula, its number at the right margin
  return [
    new Paragraph({
      ...spacing,
      tabStops: [
        { type: TabStopType.CENTER, position: TabStopPosition.MAX / 2 },
        { type: TabStopType.RIGHT, position: TabStopPosition.MAX },
      ],
      children: [
        new TextRun({ text: "\t" }),
        math,
        new TextRun({ text: "\t" }),
        // A reference leads to the number, as Word's own do
        ...state.marked(block.label, [new TextRun({ text: block.number })]),
      ],
    }),
  ];
}
