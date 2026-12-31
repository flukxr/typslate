/** Page numbers and page tops, after the pages Word breaks a document into. */
import { strFromU8, strToU8, zipSync } from "fflate";
import {
  bodyBlocks,
  breaksPage,
  emptyLineSize,
  withSpace,
  type BodyBlock,
} from "./body.js";
import { fillPages, hasPageReferences, isWhole } from "./fields.js";
import { singleLine } from "./model/font.ts";
import { layoutDocx, type Library, type OutLine } from "./model/index.ts";
import { hyphenationOf } from "./resources.js";

const DOCUMENT = "word/document.xml";
const STYLES = "word/styles.xml";
const SETTINGS = "word/settings.xml";

/** The files of a DOCX by their names. */
export type Files = Record<string, Uint8Array>;

/** Why the pages of Word could not be worked out. */
export class Unsettled extends Error {}

/**
 * The files of the document with the pages of Word: the tables of contents
 * filled in, and no page starting with an empty line that only parted two
 * blocks. The same files where there is nothing of either; fails with
 * `Unsettled` where the pages cannot be worked out.
 */
export function settleFiles(files: Files, fonts: Library): Files {
  const document = files[DOCUMENT];
  if (!document) return files;
  const xml = strFromU8(document);
  const empty = bodyBlocks(xml).some(
    ({ start, end }) => emptyLineSize(xml.slice(start, end)) !== undefined,
  );
  if (!empty && !hasPageReferences(xml)) return files;
  let settled = xml;
  try {
    const hyphenate = hyphenationOf(textOf(files[STYLES]) + xml);
    settled = settle(xml, fonts, textOf(files[STYLES]), (changed) => {
      const { lines } = layoutDocx(
        // Stored, as it is read back at once
        zipSync({ ...files, [DOCUMENT]: strToU8(changed) }, { level: 0 }),
        fonts,
        { hyphenate },
      );
      return lines;
    });
  } catch (error) {
    if (fonts.missing.size === 0)
      throw new Unsettled(
        error instanceof Error ? error.message : String(error),
      );
  }
  if (fonts.missing.size > 0) throw new Unsettled(missingFonts(fonts));
  const settings = files[SETTINGS];
  return {
    ...files,
    [DOCUMENT]: strToU8(settled),
    ...(settings && isWhole(settled)
      ? {
          [SETTINGS]: strToU8(
            strFromU8(settings).replace(/<w:updateFields\b[^>]*\/>/, ""),
          ),
        }
      : {}),
  };
}

export const missingFonts = ({ missing }: Library) =>
  `no font ${[...missing].join(", ")}`;

const textOf = (file: Uint8Array | undefined) => (file ? strFromU8(file) : "");

/**
 * Each change moves the text after it, so the pages are worked out anew
 * until nothing is left to change. The bound only guards against page
 * numbers that move a heading back and forth.
 */
function settle(
  xml: string,
  fonts: Library,
  styles: string,
  layout: (xml: string) => readonly OutLine[],
): string {
  const heightOf = lineHeight(fonts, styles);
  for (let round = 0; round < 100; round += 1) {
    const lines = layout(xml);
    const blocks = bodyBlocks(xml);
    const changed =
      withoutEmptyTop(xml, blocks, lines, heightOf) ??
      fillPages(xml, pagesOf(xml, blocks, lines));
    if (changed === xml) break;
    xml = changed;
  }
  return xml;
}

/**
 * The document without the first empty line that starts a page the text ran
 * onto, or undefined where there is none. The space goes to the paragraph
 * next to it, where Word drops it at a page break but keeps it should the
 * text come to stand on one page.
 */
function withoutEmptyTop(
  xml: string,
  blocks: readonly BodyBlock[],
  lines: readonly OutLine[],
  heightOf: (size: number) => number,
): string | undefined {
  const first = new Map<number, number>();
  const last = new Map<number, number>();
  for (const { block, page } of lines) {
    if (!first.has(block)) first.set(block, page);
    last.set(block, page);
  }
  const source = ({ start, end }: BodyBlock) => xml.slice(start, end);
  for (let index = 1; index < blocks.length - 1; index += 1) {
    const [before, line, after] = blocks.slice(index - 1, index + 2);
    if (line!.kind !== "p") continue;
    const size = emptyLineSize(source(line!));
    const page = first.get(index);
    const ended = last.get(index - 1);
    if (size === undefined || page === undefined || ended === undefined)
      continue;
    if (ended >= page) continue;
    const height = heightOf(size);
    if (before!.kind === "p") {
      if (breaksPage(source(before!))) continue;
      return (
        xml.slice(0, before!.start) +
        withSpace(source(before!), "after", height) +
        xml.slice(before!.end, line!.start) +
        xml.slice(line!.end)
      );
    }
    // Without the line between them two tables would become one
    if (after!.kind === "p")
      return (
        xml.slice(0, line!.start) +
        xml.slice(line!.end, after!.start) +
        withSpace(source(after!), "before", height) +
        xml.slice(after!.end)
      );
  }
  return undefined;
}

/** The page each bookmark is on, where it is on one for certain. */
export function pagesOf(
  xml: string,
  blocks: readonly BodyBlock[],
  lines: readonly OutLine[],
): (bookmark: string) => number | undefined {
  const pages = new Map<string, number>();
  const linesOf = new Map<number, OutLine[]>();
  for (const line of lines) {
    const own = linesOf.get(line.block);
    if (own) own.push(line);
    else linesOf.set(line.block, [line]);
  }
  blocks.forEach(({ kind, start, end }, index) => {
    const own = linesOf.get(index) ?? [];
    const line = own.find(({ text }) => text.trim() !== "") ?? own[0];
    // Which row of a table a bookmark is in is not known here
    if (!line || (kind === "tbl" && own.at(-1)!.page !== own[0]!.page)) return;
    for (const mark of xml
      .slice(start, end)
      .matchAll(/<w:bookmarkStart\b[^>]*w:name="([^"]+)"/g))
      pages.set(mark[1]!, line.page);
  });
  return (bookmark) => pages.get(bookmark);
}

/** The height of a single line of the document's own font, by its size. */
function lineHeight(fonts: Library, styles: string) {
  const family =
    /<w:docDefaults>[\s\S]*?<w:rFonts\b[^>]*w:ascii="([^"]+)"/.exec(
      styles,
    )?.[1] ?? "Times New Roman";
  const { top, bottom, unitsPerEm } = singleLine(
    fonts.face(family, false, false).vertical,
  );
  return (size: number) => (size * (top + bottom)) / unitsPerEm;
}
