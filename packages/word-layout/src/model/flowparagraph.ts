/** A paragraph on pages: where it breaks, what holds together and where its pictures go. */
import type { Block, Paragraph } from "./document.ts";
import { fitCount, hyphenSplit, neededLines, splitsKept, widowSplit, WIDOW, type Split } from "./flow.ts";
import { apart, flows, placeFloat, type Float, type Placed } from "./floats.ts";
import type { LineBox } from "./height.ts";
import type { Edge } from "./lines.ts";
import { Again, type Pages } from "./pages.ts";
import { setParagraph, type SetLine } from "./paragraph.ts";
import type { ParaProps } from "./props.ts";
import { setRows, type Row } from "./rows.ts";
import { afterOf, beforeOf, gap, joined, previousOf } from "./spacing.ts";
import { tableHolds } from "./table.ts";
import { fromTwips, PART } from "./units.ts";

export const startsPage = (b: Block): boolean => b.type === "paragraph" && b.props.pageBreakBefore;
const propsAt = (blocks: readonly Block[], i: number): ParaProps | undefined => { const b = blocks[i]; return b?.type === "paragraph" ? b.props : undefined; };

const cache = new WeakMap<Paragraph, Map<number, SetLine[]>>();
/** The lines of a paragraph in a column without pictures. */
function linesOf(pages: Pages, p: Paragraph): SetLine[] {
  let known = cache.get(p);
  if (!known) cache.set(p, (known = new Map()));
  let lines = known.get(pages.width);
  if (!lines) known.set(pages.width, (lines = setParagraph(p, pages.width, pages.context)));
  return lines;
}

/** The height of the lowest line among the paragraphs of a section. */
export function lowestLine(pages: Pages, blocks: readonly Block[]): number {
  return blocks.reduce((low, b) => (b.type === "paragraph" ? linesOf(pages, b).reduce((m, l) => Math.min(m, l.box.height), low) : low), Infinity);
}

const modern = (pages: Pages): boolean => pages.context.settings.mode >= 15;

/** Where the picture would stand in this column. */
function spotFor(pages: Pages, f: Float, paragraph: number, line: number): Placed {
  // Before mode 15 the place of a picture is rounded to a twip
  const whole = (y: number): number => (modern(pages) ? y : fromTwips(Math.round((y / PART) * 20)));
  const spot = placeFloat(f, pages.section, pages.box, { above: pages.areaTop, height: pages.height, lowest: modern(pages) ? pages.height : fromTwips(pages.section.height) - pages.areaTop }, whole(paragraph), whole(line));
  return { float: f, page: pages.page, column: pages.column, ...apart(spot, f, pages.floats, fromTwips(pages.section.width - (modern(pages) ? 0 : pages.section.right)), modern(pages)) };
}

/** Whether the picture already stands in this column. */
const stands = (pages: Pages, f: Float): boolean => { const known = pages.fixed.get(f); return known?.page === pages.page && known.column === pages.column; };

/**
 * Rule `wrapping-place`: a picture is placed once, from the bottom of the paragraph before; the text above that it touches is set again.
 * `done` is how far the page is set already: with an anchor inside a paragraph the rest of it is set too, without the picture.
 */
function place(pages: Pages, f: Float, paragraph: number, line: number, done: number): void {
  const known = pages.fixed.get(f);
  if (stands(pages, f) || (known && pages.moved(f))) return;
  if (known && known.page * 64 + known.column < pages.spot) {
    pages.banned.set(f, known.page * 64 + known.column);
    pages.fixed.delete(f);
    throw new Again();
  }
  const placed = spotFor(pages, f, paragraph, line);
  pages.fixed.set(f, placed);
  pages.floats.push(placed);
  const aside = pages.column > 0 && placed.x - f.dist.left < pages.box.left; // reaches into a column already set
  if (f.wrap !== "none" && (aside || placed.y - f.dist.top < done)) throw new Again();
}

/**
 * Rule `wrapping-bottom`: the picture has no room from `from` to the bottom of the page, and moved up to the bottom it would cover
 * the line with its anchor (whose bottom is `under`; all this from mode 15), or it has nowhere to go from other pictures, or it would push its own anchor out of here.
 */
const refuses = (pages: Pages, f: Float, from: number, under: number, chain = false): boolean => {
  if (f.wrap === "none" || stands(pages, f)) return false;
  const lifted = pages.height - f.height;
  return (modern(pages) && flows(f) && (from > lifted || (from + f.y.offset > lifted && under > lifted) || (!chain && spotFor(pages, f, from, from).y > lifted))) || (pages.banned.get(f) ?? 0) >= pages.spot;
};

/** The pictures whose anchor is in the row, and the top they stand from: for the opening line of a paragraph that is the bottom of the paragraph before, without before. */
function anchored(p: Paragraph, row: Row, before: number, origin: number, top: number): { float: Float; from: number }[] {
  if (p.floats.length === 0) return [];
  const end = before + row.parts.reduce((s, l) => s + l.pieces.length, 0);
  return p.floats.filter((f) => (f.at >= before || before === 0) && (f.at < end || row.end === "last")).map((float) => ({ float, from: float.y.from === "line" && before > 0 ? top : origin }));
}

/** How many rows can be set before the anchor of a picture with no room here comes up. */
function beforeAnchor(pages: Pages, p: Paragraph, rows: readonly Row[], typed: number, origin: number, top: number): number {
  if (p.floats.length === 0) return rows.length;
  for (let i = 0; i < rows.length; i++) {
    if (!(pages.empty && i === 0) && anchored(p, rows[i]!, typed, origin, top).some((a) => refuses(pages, a.float, a.from, top + rows[i]!.box.need))) return i;
    typed += rows[i]!.parts.reduce((s, l) => s + l.pieces.length, 0);
    top += rows[i]!.box.height;
  }
  return rows.length;
}

export function layParagraph(pages: Pages, blocks: readonly Block[], index: number): void {
  const p = blocks[index] as Paragraph;
  const { settings } = pages.context;
  const whole = new Set<number>(); // lines denied a hyphen at the bottom of the page
  let between = gap(pages.previous, p.props, settings);
  const under = pages.y + fromTwips(between.own + between.after - (pages.previous?.after ?? 0)) + (p.floats.length > 0 ? linesOf(pages, p)[0]!.box.need : 0);
  if (!pages.empty && p.floats.some((f) => f.at === 0 && refuses(pages, f, pages.y, under))) {
    pages.nextPage("out-of-room");
    between = gap(pages.previous, p.props, settings);
  }
  // Rule `page-top`: before is dropped on a page Word or a break character started, and from mode 15 also with pageBreakBefore; after a section and at the start of the document it stays
  const dropsBefore = pages.natural && pages.y === pages.regionTop;
  // The spacing after the paragraph before is already in y; between items of a list the automatic spacing is dropped
  let top = pages.y + (dropsBefore ? 0 : fromTwips(between.own + between.after - (pages.previous?.after ?? 0)));
  if (!joined(propsAt(blocks, index - 1), p.props)) top += fromTwips(p.props.borderTop);
  let origin = pages.y; // the top of the paragraph on this page: pictures stand from it
  const lead = top - pages.y;
  for (const f of p.floats) if (f.at === 0 && f.y.from !== "line") place(pages, f, origin, origin, origin);

  const fixed: Edge[] = [];
  const set = (y: number): Row[] => {
    if (pages.floats.length === 0 && whole.size === 0 && fixed.every((e, i) => sameEdge(e, linesOf(pages, p)[i]!.edge)))
      return linesOf(pages, p).slice(fixed.length).map((l) => ({ parts: [l], box: l.box, notes: l.notes, hyphen: l.hyphen, end: l.end }));
    return setRows(p, pages.context, pages.width, { fixed, whole, top: y, lead, dropped: dropsBefore ? fromTwips(between.own) : 0, bottom: pages.reach, column: pages.box, floats: pages.floats });
  };
  let rows = set(top);
  const kept = splitsKept(p.props, rows.length, settings.mode);
  const tail = fromTwips(afterOf(p.props, settings));
  let typed = 0; // how many pieces of the paragraph are set already
  let first = true, ended: Row["end"] = "last";
  while (rows.length > 0) {
    const page = rows.findIndex((r) => r.end === "page" || r.end === "column");
    const count = page < 0 ? rows.length : page + 1;
    const part = rows.slice(0, count), complete = count === rows.length;
    const room = fitCount(part, top, (y, i) => pages.notes.fits(y, part.slice(0, i), part[i]!, complete && i === count - 1 ? tail : 0, pages.reach));
    const fit = Math.min(room, beforeAnchor(pages, p, part, typed, origin, top));
    let split: Split = { at: count, rule: part[count - 1]!.end === "column" ? "column-break" : "page-break" };
    // Rule `section-mark`: an empty paragraph with the end of a section does not start a new page
    const mark = p.section !== undefined && p.pieces.length === 0;
    if (fit < count && !(mark && !pages.empty)) {
      split = fit === 0 ? { at: 0, rule: "out-of-room" } : widowSplit(fit, count, p.props, p.props.keepLines && first);
      if (settings.bottomHyphen === "word" && split.at > 0 && part[split.at - 1]!.hyphen) {
        const last = fixed.length + part.slice(0, split.at).reduce((s, r) => s + r.parts.length, 0) - 1;
        if (!whole.has(last)) { whole.add(last); rows = set(top); continue; }
      }
      if (settings.bottomHyphen === "line") split = hyphenSplit(split, part, 0, p.props, first);
      if (split.at === 0 && pages.empty) { split = { at: Math.max(fit, 1), rule: "out-of-room" }; pages.forced ||= pages.limit?.page === pages.page; } // taller than a page
    } else if (first && kept && complete && tailBreaks(pages, blocks, index, top, part)) {
      split = { at: count - (p.props.widowControl ? WIDOW : 1), rule: "keep-next-tail" };
    }
    for (const row of part.slice(0, split.at)) {
      for (const a of anchored(p, row, typed, origin, top)) place(pages, a.float, origin, a.from, Infinity);
      typed += row.parts.reduce((s, l) => s + l.pieces.length, 0);
      pages.putRow(row, top, index);
      top += row.box.height;
      pages.notes.add(row, top, pages.reach);
      pages.empty = false;
      fixed.push(...row.parts.map((l) => l.edge));
      ended = row.end;
    }
    rows = rows.slice(split.at);
    if (split.at > 0) { first = false; pages.y = top; }
    if (rows.length > 0 || ended === "page" || ended === "column") {
      const width = pages.width, crowded = pages.floats.length > 0;
      const alone = settings.mode < 15 && fixed.length === 1 && split.rule === "page-break" && part[0]!.parts[0]!.pieces.every((x) => x.kind === "page");
      pages.nextPage(split.rule);
      origin = pages.y;
      // Before mode 15 a paragraph that starts with a break counts as started on the new page as a whole: with its before
      top = pages.y + (alone ? fromTwips(beforeOf(p.props, settings)) : first && !pages.natural ? fromTwips(between.own) : 0);
      if (rows.length > 0 && (crowded || pages.floats.length > 0 || pages.width !== width)) rows = set(top);
    }
  }
  // Rule `page-break`: the paragraph mark and its after stayed on the page before
  if (ended === "page" || ended === "column") { pages.previous = undefined; return; }
  if (!joined(p.props, propsAt(blocks, index + 1))) top += fromTwips(p.props.borderBottom);
  pages.y = top + tail;
  pages.lowest = Math.max(pages.lowest, pages.y);
  pages.previous = previousOf(p.props, settings);
}
const sameEdge = (a: Edge, b: Edge | undefined): boolean => a.start === b?.start && a.width === b.width;

/** The rows of a paragraph if it starts at `y`, with its pictures; undefined when a picture has no room there. */
function trial(pages: Pages, p: Paragraph, y: number, lead: number): readonly { box: LineBox; hyphen: boolean }[] | undefined {
  const own = p.floats.filter((f) => f.at === 0 && f.wrap !== "none" && !stands(pages, f));
  if (own.length === 0 && pages.floats.length === 0) return linesOf(pages, p);
  if (own.some((f) => refuses(pages, f, y, y + lead + linesOf(pages, p)[0]!.box.need, true))) return undefined;
  const floats = [...pages.floats, ...own.map((f) => spotFor(pages, f, y, y))];
  return setRows(p, pages.context, pages.width, { fixed: [], whole: new Set(), top: y + lead, lead, dropped: 0, bottom: pages.reach, column: pages.box, floats });
}

/** Rule `keep-next`: whether a chain of keepNext with the start of the paragraph or table after it does not fit. */
export function chainBreaks(pages: Pages, blocks: readonly Block[], index: number, startY = pages.y): boolean {
  const { settings } = pages.context;
  let y = startY;
  let previous = pages.previous;
  for (let at = index; at < Math.min(blocks.length, pages.until); at++) {
    const block = blocks[at]!;
    if (block.type === "table") return !tableHolds(pages, block, y, blocks[at + 1]);
    if (at > index && block.props.pageBreakBefore) return false;
    const under = propsAt(blocks, at - 1);
    const between = gap(previous, block.props, settings);
    const lines = trial(pages, block, y, fromTwips(between.own + between.after - (previous?.after ?? 0)));
    if (!lines) return true;
    y += fromTwips(between.own + between.after - (previous?.after ?? 0) + (joined(under, block.props) ? 0 : block.props.borderTop));
    if (at > index && under && !joined(under, block.props)) y += fromTwips(under.borderBottom);
    const splits = splitsKept(block.props, lines.length, settings.mode);
    const needed = block.props.keepNext && !splits ? lines.length : neededLines(block.props, lines.length);
    for (let i = 0; i < needed; i++) {
      if (y + lines[i]!.box.need > pages.bottom) return true;
      y += lines[i]!.box.height;
    }
    // try A: the last line that fits ends with a hyphen, so the paragraph moves on whole
    if (settings.bottomHyphen === "line" && block.props.widowControl && needed === WIDOW && needed < lines.length && lines[needed - 1]!.hyphen && y + lines[needed]!.box.need > pages.bottom) return true;
    if (!block.props.keepNext || splits) return false;
    y += fromTwips(afterOf(block.props, settings));
    previous = previousOf(block.props, settings);
  }
  return false;
}

/** A keepNext paragraph fits whole, but the next one has no room: the tail moves to the new page. */
function tailBreaks(pages: Pages, blocks: readonly Block[], index: number, top: number, rows: readonly Row[]): boolean {
  const p = blocks[index] as Paragraph;
  const { settings } = pages.context;
  const y = top + rows.reduce((sum, l) => sum + l.box.height, 0) + fromTwips(afterOf(p.props, settings));
  const saved = pages.previous;
  pages.previous = previousOf(p.props, settings);
  const breaks = index + 1 < Math.min(blocks.length, pages.until) && !startsPage(blocks[index + 1]!) && chainBreaks(pages, blocks, index + 1, y);
  pages.previous = saved;
  return breaks;
}
