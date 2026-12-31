/** Lists. */
import { AlignmentType, LevelFormat, Paragraph, TextRun } from "docx";
import type { Block, DocumentStyle, List } from "@typslate/core";
import {
  bulletNumberingOf,
  indentOf,
  levelStyleOf,
  wordNumberingOf,
} from "../numbering.js";
import { alignmentOf } from "../style.js";
import { writeBlock } from "./blocks.js";
import { beforeOf } from "./gaps.js";
import { writeInlines } from "./inlines.js";
import { lineOf } from "./line-height.js";
import { DocxState, type DocxBlock } from "./state.js";

const BULLET = "typslate-bullet";

const ORDERED = "typslate-ordered";

const LEVELS = Array.from({ length: 9 }, (_, level) => level);

export const numberingOf = (style: DocumentStyle | undefined) => [
  {
    reference: BULLET,
    levels: LEVELS.map((level) => ({
      level,
      format: LevelFormat.BULLET,
      text: level % 2 === 0 ? "•" : "◦",
      alignment: AlignmentType.LEFT,
      ...levelStyleOf(style?.lists, level),
    })),
  },
  {
    reference: ORDERED,
    levels: LEVELS.map((level) => ({
      level,
      format: LevelFormat.DECIMAL,
      text: `%${level + 1}.`,
      alignment: AlignmentType.LEFT,
      ...levelStyleOf(style?.lists, level),
    })),
  },
];

export async function writeList(
  state: DocxState,
  list: List,
  level: number,
  before?: number,
): Promise<DocxBlock[]> {
  const outer = state.inList;
  state.inList = true;
  try {
    return await writeListItems(state, list, level, before);
  } finally {
    state.inList = outer;
  }
}

async function writeListItems(
  state: DocxState,
  list: List,
  level: number,
  before: number | undefined,
): Promise<DocxBlock[]> {
  const { ordered, items } = list;
  const lists = state.style?.lists;
  // Where Typst set its markers and text, unless a style has its own say
  const place =
    lists || list.markerAt === undefined || list.textAt === undefined
      ? undefined
      : { marker: list.markerAt, text: list.textAt };
  const indent = indentOf(lists, level, place);
  const instance = ordered ? ++state.orderedInstance : 0;
  // Word numbers the list itself where it can count as Typst printed it;
  // otherwise the markers Typst printed are written as text
  const counted = list.markers
    ? wordNumberingOf(list.markers)
    : list.marker === undefined
      ? undefined
      : bulletNumberingOf(list.marker);
  const markers = counted ? undefined : list.markers;
  if (markers)
    state.context.journal?.approximated(
      "numbering",
      "list numbers Word cannot count as Typst printed them are written as " +
        "text: they do not renumber when the list is edited",
      { sample: markers.slice(0, 3).join(" ") },
    );
  const numbering = {
    reference: counted
      ? state.numberings.referenceOf(counted, place)
      : ordered
        ? ORDERED
        : BULLET,
    level: Math.min(level, 8),
    instance,
  };
  const out: DocxBlock[] = [];
  for (const [index, item] of items.entries()) {
    const marker = markers?.[index];
    let previous: Block | undefined;
    for (const block of item) {
      // The list's own space goes before its first line
      const space =
        index === 0 && previous === undefined
          ? before
          : beforeOf(state, block, previous);
      if (block.type === "list") {
        out.push(...(await writeList(state, block, level + 1, space)));
      } else if (previous === undefined && block.type === "paragraph") {
        const line = {
          ...lineOf(state, block.content),
          ...(space === undefined ? {} : { before: space }),
        };
        const body = state.style?.body;
        const alignment = lists && alignmentOf(body?.align, body?.justify);
        const lined = {
          ...(Object.keys(line).length > 0 ? { spacing: line } : {}),
          ...(alignment ? { alignment } : {}),
        };
        out.push(
          new Paragraph(
            marker === undefined
              ? {
                  numbering,
                  ...lined,
                  children: writeInlines(state, block.content, {}),
                }
              : {
                  ...lined,
                  indent,
                  children: [
                    new TextRun({ text: `${marker}${lists ? " " : "\t"}` }),
                    ...writeInlines(state, block.content, {}),
                  ],
                },
          ),
        );
      } else {
        out.push(
          ...(await writeBlock(state, block, level + 1, previous, space)),
        );
      }
      previous = block;
    }
  }
  return out;
}
