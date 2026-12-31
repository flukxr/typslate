import type { Block, IrDocument, Journal } from "@typslate/core";
import { mapRefs, textOf, withoutStart } from "./inlines.js";
import { formatBlock } from "./blocks.js";
import { designedPage, designedPages } from "./designed.js";
import type { Guide } from "./guide.js";
import { formatAppendix, formatHeading } from "./headings.js";
import { isSpace, nextIndex } from "./kinds.js";
import { APPENDIX, APPENDIX_ALONE, partOf, titleOf } from "./names.js";
import { referenceOf } from "./references.js";
import { tidy } from "./spacing.js";
import { Thesis } from "./state.js";

/**
 * The document laid out by the guide. Content stays as the author wrote it;
 * what the guide sets for everyone changes: styles, numbers, the words of
 * captions, the names of the parts, spacing and page breaks.
 */
export function formatThesis(
  guide: Guide,
  document: IrDocument,
  journal: Journal | undefined,
): IrDocument {
  const thesis = new Thesis(guide, document, journal);
  const { blocks, meta, version } = document;
  const start = startOfText(thesis, blocks);
  formatFrontMatter(thesis, blocks.slice(0, start));
  formatText(thesis, blocks.slice(start));
  return {
    version,
    meta,
    style: guide.style,
    ...guide.furniture,
    blocks: mapRefs(tidy(thesis.out, guide), (ref, before) =>
      referenceOf(thesis, ref, before),
    ),
  };
}

/**
 * What comes before the text, as the author set it: the title page has no
 * number, nor have the others where the guide leaves them so.
 */
function formatFrontMatter(thesis: Thesis, blocks: readonly Block[]) {
  if (blocks.every((block) => isSpace(block))) return;
  const { titlePage } = thesis.guide;
  let size = titlePage.size;
  let page: Block[] = [];
  const finish = () => {
    thesis.out.push(...designedPage(thesis, page, size));
    page = [];
  };
  /** The first of these breaks starts the numbers of the pages. */
  const pageBreak = (): Block =>
    thesis.out.some((block) => "startsFurniture" in block)
      ? { type: "page-break" }
      : { type: "page-break", startsFurniture: true };
  for (const block of blocks) {
    if (block.type === "page-break" || block.type === "heading") {
      finish();
      size = thesis.textSize;
      if (block.type === "heading") formatHeading(thesis, block);
      else
        thesis.out.push(
          titlePage.numbersFollow ? pageBreak() : { type: "page-break" },
        );
    } else page.push(block);
  }
  finish();
  while (thesis.out.at(-1)?.type === "page-break") thesis.out.pop();
  thesis.out.push(pageBreak());
}

function formatText(thesis: Thesis, blocks: readonly Block[]) {
  const designed = designedPages(blocks);
  for (let index = 0; index < blocks.length; index++) {
    const block = blocks[index]!;
    const next = nextIndex(blocks, index);
    const following = next === undefined ? undefined : blocks[next];
    if (block.type === "heading") {
      const part = partOf(thesis, block);
      // A heading above an outline or a bibliography without a title is
      // the title they get below
      if (part?.name === "outline" && following?.type === "outline") continue;
      if (part?.name === "sources" && following?.type === "bibliography")
        continue;
      if (thesis.isAppendix(block, part)) {
        const name = withoutStart(
          block.content,
          APPENDIX.exec(textOf(block.content))?.[0].length ?? 0,
        );
        const title = titleOf(following);
        // A template may name the appendix in the contents alone, with its
        // title page right below
        const listed = block.listedAs?.replace(APPENDIX, "").trim();
        if (textOf(name).trim() !== "" || listed)
          formatAppendix(thesis, name, block, listed);
        else if (title) {
          formatAppendix(thesis, title.content, block);
          index = next!;
        } else formatAppendix(thesis, name, block);
        continue;
      }
      formatHeading(thesis, block, part);
    } else if (
      block.type === "paragraph" &&
      APPENDIX_ALONE.test(textOf(block.content).trim())
    ) {
      // «ПРИЛОЖЕНИЕ А» set as text above the heading of the appendix
      const heading =
        following?.type === "heading" && following.level === 1
          ? following
          : undefined;
      const title = heading ?? titleOf(following);
      formatAppendix(thesis, title?.content ?? [], heading);
      if (title) index = next!;
    } else if (designed.has(index)) {
      const page: Block[] = [block];
      while (designed.has(index + 1)) page.push(blocks[++index]!);
      thesis.out.push(
        ...designedPage(thesis, page, thesis.guide.titlePage.size),
      );
    } else if (block.type !== "spacing") {
      thesis.out.push(...formatBlock(thesis, block));
    }
  }
}

/**
 * Where the text starts: the first heading or outline that is not of the
 * assignment. What comes before is the title page and the assignment.
 */
function startOfText(thesis: Thesis, blocks: readonly Block[]): number {
  const start = blocks.findIndex(
    (block) =>
      block.type === "outline" ||
      block.type === "bibliography" ||
      (block.type === "heading" &&
        partOf(thesis, block)?.name !== "assignment"),
  );
  return start < 0 ? 0 : start;
}
