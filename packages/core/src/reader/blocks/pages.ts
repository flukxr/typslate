/** Page breaks, and the setup of the pages between them. */
import type { Block, PageBreak, PageStyle } from "../../ir/types.js";
import type { ReadState } from "../state.js";
import { pitchOfBody } from "./lines.js";
import { isBelowText, withExtent } from "./placing.js";

/**
 * The blocks without the weak page breaks Typst skips: one at the start of
 * the document or right after another break, where the page is still empty,
 * and one at the end, after which nothing starts a page.
 */
export function withoutEmptyPages(
  blocks: readonly Block[],
  weak: WeakSet<Block>,
): Block[] {
  const out: Block[] = [];
  for (const block of blocks) {
    const empty = out.length === 0 || out.at(-1)!.type === "page-break";
    if (weak.has(block) && empty) continue;
    out.push(block);
  }
  while (out.length > 0 && weak.has(out.at(-1)!)) out.pop();
  return out;
}

/** Lines of body text a page has room for below a heading it could hold. */
const ROOM = 4;

/** How much of the text area of page `number` is below its last line. */
function roomOn(state: ReadState, number: number): number {
  const page = pageAt(state, number);
  if (!page) return 0;
  const bottom = page.height - page.margin.bottom;
  const last = (state.lines.get(number) ?? [])
    .map(({ baseline }) => baseline)
    .filter((baseline) => baseline > page.margin.top && baseline <= bottom);
  return last.length === 0 ? 0 : bottom - Math.max(...last);
}

/**
 * The blocks with a page break before the headings of each level that a show
 * rule starts a page for, below a space or a number of its own: before most
 * of them the page had room for more. A level where some stand below other
 * text is one of them only where few do, as a template lets the title of an
 * appendix.
 */
export function withPageStarts(
  state: ReadState,
  blocks: readonly Block[],
): readonly Block[] {
  const pitch = pitchOfBody(state);
  if (pitch === undefined) return blocks;
  const levels = new Map<
    number,
    { starts: { index: number; below: boolean }[]; roomy: number; on: number }
  >();
  const known = new Set(
    state.levelStyles.flatMap(({ level, startsPage }) =>
      startsPage ? [level] : [],
    ),
  );
  blocks.forEach((block, index) => {
    if (block.type !== "heading" || known.has(block.level)) return;
    const at =
      state.extents.get(block)?.first ?? state.headingPlaces.get(block);
    if (!at) return;
    // What a show rule prints above the heading comes before it as text
    let start = index;
    for (; start > 0; start--) {
      const above = blocks[start - 1]!;
      if (above.type !== "paragraph" || !above.keepWithNext) break;
      if (state.extents.get(above)?.first?.page !== at.page) break;
    }
    let before = start - 1;
    while (before >= 0 && blocks[before]!.type === "spacing") before--;
    if (before < 0) return;
    const other = blocks[before]!;
    const last =
      state.extents.get(other)?.last.page ??
      state.headingPlaces.get(other)?.page;
    const first = state.extents.get(blocks[start]!)?.first ?? at;
    // Text above it is a show rule's where the last block ends on another
    // page; where that is not known the other headings tell
    const below = last === undefined && isBelowText(state, first);
    if (other.type === "page-break") return;
    const level = levels.get(block.level) ?? { starts: [], roomy: 0, on: 0 };
    levels.set(block.level, level);
    if (last === at.page) {
      level.on++;
      return;
    }
    level.starts.push({ index: start, below });
    const top = pageAt(state, at.page)?.margin.top ?? 0;
    const room = roomOn(state, at.page - 1);
    if (!below && room > at.baseline - top + ROOM * pitch) level.roomy++;
  });
  const starting = [...levels].filter(
    ([, { starts, roomy, on }]) =>
      roomy * 2 >= starts.length && (on === 0 || roomy > Math.max(on * 2, 2)),
  );
  const starts = new Set(
    starting.flatMap(([, { starts, on }]) =>
      starts.flatMap(({ index, below }) => (on > 0 && below ? [] : [index])),
    ),
  );
  // The title of a contents or a bibliography is a heading of the first
  // level; lists of figures and of tables may share a page
  const titles = starting.some(([level]) => level === 1);
  return blocks.flatMap((block, index) => {
    const isTitle =
      titles &&
      (block.type === "bibliography" ||
        (block.type === "outline" && !block.figures)) &&
      block.title;
    if (!starts.has(index) && !isTitle) return [block];
    const pageBreak: Block = { type: "page-break" };
    state.weakBreaks.add(pageBreak);
    return [pageBreak, block];
  });
}

/**
 * The blocks with the page break after which the first header and footer are
 * printed marked, when `bare` pages before it have neither.
 */
export function withBarePages(
  state: ReadState,
  blocks: readonly Block[],
  bare: number | undefined,
): readonly Block[] {
  return bare === undefined
    ? blocks
    : (breakAfter(state, blocks, bare, { startsFurniture: true }) ?? blocks);
}

/** Size and margins closer than this, in points, are the same. */
const PAGE_TOLERANCE = 0.5;

function samePage(a: PageStyle, b: PageStyle): boolean {
  const sizes = ({ width, height, margin }: PageStyle) => [
    width,
    height,
    margin.top,
    margin.right,
    margin.bottom,
    margin.left,
  ];
  const others = sizes(b);
  return sizes(a).every(
    (size, index) => Math.abs(size - others[index]!) < PAGE_TOLERANCE,
  );
}

/** Size and margins of page `page`, or those of most pages. */
export function pageAt(state: ReadState, page: number): PageStyle | undefined {
  return state.pageStyles.get(page) ?? state.page;
}

/**
 * The blocks with the size and margins of the pages at each break that
 * changes them, and those of the first pages where most have others. All
 * pages are left with one setup where such a break cannot be found.
 */
export function withPageStyles(
  state: ReadState,
  blocks: readonly Block[],
): { blocks: readonly Block[]; first?: PageStyle } {
  const most = state.page;
  const pages = [...state.pageStyles].sort(([a], [b]) => a - b);
  if (!most || pages.every(([, page]) => samePage(page, most)))
    return { blocks };
  let out = blocks;
  let before = pages[0]![1];
  for (const [number, page] of pages) {
    if (samePage(page, before)) continue;
    const next = breakAfter(state, out, number - 1, { page });
    if (!next) {
      state.journal?.approximated(
        "page-setup",
        "Pages with a size or margins of their own are given those of the " +
          "others: where they start could not be told",
      );
      return { blocks };
    }
    out = next;
    before = page;
  }
  const first = pages[0]![1];
  return { blocks: out, ...(samePage(first, most) ? {} : { first }) };
}

/**
 * The blocks with `fields` given to the page break after page `bare`: the
 * one before the first block of the next page, added where a heading that
 * starts that page makes it. Undefined where it is not known.
 */
function breakAfter(
  state: ReadState,
  blocks: readonly Block[],
  bare: number,
  fields: Omit<PageBreak, "type">,
): readonly Block[] | undefined {
  // Breaks between the last block known to be on those pages and the first
  // known to be after them
  let breaks: number[] = [];
  let after: { index: number; page: number } | undefined;
  for (const [index, block] of blocks.entries()) {
    if (block.type === "page-break") breaks.push(index);
    const page = state.extents.get(block)?.first?.page;
    if (page === undefined) continue;
    if (page > bare) {
      after = { index, page };
      break;
    }
    breaks = [];
  }
  if (!after) return undefined;
  const heading = blocks[after.index]!;
  if (breaks.length === 0) {
    const starts =
      heading.type === "heading" &&
      after.page === bare + 1 &&
      state.levelStyles.find((style) => style.level === heading.level)
        ?.startsPage === true &&
      heading.style?.startsPage !== false;
    if (!starts) return undefined;
    return [
      ...blocks.slice(0, after.index),
      { type: "page-break", ...fields },
      ...blocks.slice(after.index),
    ];
  }
  const at = breaks.at(bare - after.page) ?? breaks[0]!;
  return blocks.map((block, index) =>
    index === at ? { ...(block as PageBreak), ...fields } : block,
  );
}

/**
 * The blocks with where the first of each page that starts at a break, or
 * with the document, is set.
 */
export function withTops(state: ReadState, blocks: readonly Block[]): Block[] {
  let starts = true;
  return blocks.map((block) => {
    if (block.type === "spacing") return block;
    const here =
      starts ||
      (block.type === "heading" &&
        block.style?.startsPage !== false &&
        state.levelStyles.find((style) => style.level === block.level)
          ?.startsPage === true);
    starts = block.type === "page-break";
    const first = state.extents.get(block)?.first;
    const top = first && pageAt(state, first.page)?.margin.top;
    if (!here || !first || top === undefined || block.gapBefore !== undefined)
      return block;
    if (isBelowText(state, first) || first.baseline < top) return block;
    return withExtent(state, block, {
      fromTop: Math.round((first.baseline - top) * 100) / 100,
    });
  });
}
