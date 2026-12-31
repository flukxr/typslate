/** The page as Typst has it: its size, columns, margins and line pitch. */
import type { DocumentLayout } from "@typslate/core";
import {
  placeInSection,
  twips,
  withChange,
  withSection,
} from "./properties.js";
import { areaOf, hasPicture, withBlocks, type View } from "./view.js";
import type { Columns } from "./words.js";

type Pages = DocumentLayout["pages"];

/** The document on paper of Typst's size, where all its pages have one. */
export function withPageSize(xml: string, pages: Pages): string {
  const { width, height } = pages[0]!;
  if (
    pages.some(
      (page) =>
        Math.abs(page.width - width) > 1 || Math.abs(page.height - height) > 1,
    )
  )
    return xml;
  return xml.replace(/<w:pgSz\b[^>]*\/>/g, (tag) =>
    Math.abs(Number(/w:w="(\d+)"/.exec(tag)?.[1] ?? 0) - twips(width)) < 30
      ? tag
      : `<w:pgSz w:w="${twips(width)}" w:h="${twips(height)}"${width > height ? ' w:orient="landscape"' : ""}/>`,
  );
}

/** Fewer lines than this in a column are not text in columns. */
const LEAST_LINES = 12;

/** The columns of the text, where Typst set it in two. */
export function findColumns(pages: Pages): Columns | undefined {
  const { width, height } = pages[0]!;
  const middle = width / 2;
  const starts: number[] = [];
  const ends: number[] = [];
  let across = 0;
  let title = 0;
  pages.forEach((page, index) => {
    for (const [y, pieces] of rowsOf(page))
      for (const [from, to] of pieces) {
        if (from < middle - 6 && to > middle + 6) {
          across += 1;
          if (index === 0 && to - from > 40) title = Math.max(title, y);
        } else if (to - from > width / 4) {
          if (to <= middle + 4) ends.push(to);
          else if (from >= middle - 4) starts.push(from);
        }
      }
  });
  if (starts.length < LEAST_LINES || ends.length < LEAST_LINES)
    return undefined;
  if (across > (starts.length + ends.length) * 0.35) return undefined;
  return {
    gap: usual(starts) - usual(ends),
    titleEnd: title > height * 0.6 ? 0 : title,
  };
}

/** The lines of a page by their height, each in pieces with gaps between. */
function rowsOf({ items }: Pages[number]): Map<number, [number, number][]> {
  const rows = new Map<number, [number, number][]>();
  for (const item of items) {
    if (item.t !== "text" || !item.text.trim()) continue;
    const y = Math.round(item.y);
    const row = rows.get(y) ?? [];
    row.push([item.x, item.x + item.w]);
    rows.set(y, row);
  }
  for (const [y, row] of rows) {
    const pieces: [number, number][] = [];
    for (const [from, to] of row.sort(([a], [b]) => a - b)) {
      const last = pieces.at(-1);
      if (last && from - last[1] < 9) last[1] = Math.max(last[1], to);
      else pieces.push([from, to]);
    }
    rows.set(y, pieces);
  }
  return rows;
}

/** The value most common, to half a point. */
function usual(values: readonly number[]): number {
  const counts = new Map<number, number>();
  for (const value of values) {
    const rounded = Math.round(value * 2) / 2;
    counts.set(rounded, (counts.get(rounded) ?? 0) + 1);
  }
  return [...counts].sort(([, a], [, b]) => b - a)[0]![0];
}

/**
 * The document in Typst's two columns. What Typst set across both, at the
 * top of the first page, goes into a section of its own before them.
 */
export function withColumns(view: View, { gap, titleEnd }: Columns): string {
  const { xml, spans, linesOf, words } = view;
  const section =
    /<w:sectPr\b(?:(?!<w:sectPr\b)[\s\S])*<\/w:sectPr>(?=\s*<\/w:body>)/.exec(
      xml,
    );
  if (!section) return xml;
  let title = -1;
  for (const [block, lines] of linesOf) {
    const own = lines.flatMap((line) => words[line]!);
    if (own.length === 0) continue;
    const above = own.filter(
      ({ page, baseline }) => page === 1 && baseline <= titleEnd + 1,
    ).length;
    if (above === 0) break;
    if (above > own.length / 2) title = Math.max(title, block);
  }
  const [, open, properties] =
    /^(<w:sectPr\b[^>]*>)([\s\S]*)<\/w:sectPr>$/.exec(
      section[0]
        .replace(/<w:cols\b[^>]*(?:\/>|>[\s\S]*?<\/w:cols>)/, "")
        .replace(/<w:type\b[^>]*\/>/, ""),
    )!;
  const ends = (own: string) => `${open}${own}</w:sectPr>`;
  let text = placeInSection(
    properties!,
    `<w:cols w:num="2" w:space="${twips(gap)}"/>`,
  );
  if (title >= 0) text = placeInSection(text, '<w:type w:val="continuous"/>');
  const changed =
    xml.slice(0, section.index) +
    ends(text) +
    xml.slice(section.index + section[0].length);
  if (title < 0) return changed;
  const own = ends(placeInSection(properties!, "<w:cols/>"));
  return withBlocks(
    { xml: changed, spans },
    new Map([
      [
        title,
        // An empty paragraph for the section would take a line in Word
        (block) =>
          spans[title]!.kind === "p"
            ? withSection(block, own)
            : `${block}<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/>${own}</w:pPr></w:p>`,
      ],
    ]),
  );
}

const median = (values: readonly number[]) =>
  [...values].sort((a, b) => a - b)[values.length >> 1];

const LEAST_MARGIN = 200;
/** The top margin is off by less than this, or something else is wrong. */
const MOST_SHIFT = 40;

/**
 * The document with its text starting where Typst's does, and with room at
 * the foot of the page for as many lines as Typst put there.
 */
export function withMargins(view: View, height: number): string {
  const { lines, goals, blocks, xml } = view;
  const firstLines = new Map<number, number>();
  lines.forEach((line, index) => {
    const area = areaOf(line, view);
    if (!firstLines.has(area)) firstLines.set(area, index);
  });
  const tops = new Map<number, number>();
  let lowest = 0;
  for (const goal of goals) {
    if (!goal) continue;
    const area = areaOf(goal, view);
    tops.set(area, Math.min(tops.get(area) ?? Infinity, goal.baseline));
    lowest = Math.max(lowest, goal.baseline);
  }
  // Lines that continue a paragraph have no space of its own above them
  const continued: number[] = [];
  const starting: number[] = [0];
  for (const index of firstLines.values()) {
    const goal = goals[index];
    const line = lines[index]!;
    if (!goal || goal.baseline > tops.get(areaOf(goal, view))! + 0.5) continue;
    const off = goal.baseline - line.baseline;
    if (lines[index - 1]?.block === line.block) continued.push(off);
    else {
      const block = blocks[line.block];
      const space = block?.type === "paragraph" ? block.props.before / 20 : 0;
      starting.push(off + space);
    }
  }
  const shift = median(continued) ?? Math.min(...starting);
  const exact = blocks.find(
    (block) => block.type === "paragraph" && block.props.lineRule === "exact",
  );
  const pitch = exact?.type === "paragraph" ? exact.props.line : 240;
  const room = twips(height - lowest) - Math.round(pitch * 0.35);
  return xml.replace(/<w:pgMar\b[^>]*>/g, (tag) =>
    tag
      .replace(/w:top="(\d+)"/, (whole, top: string) =>
        Math.abs(shift) < MOST_SHIFT
          ? `w:top="${Math.max(0, Number(top) + twips(shift))}"`
          : whole,
      )
      .replace(
        /w:bottom="(\d+)"/,
        (_, bottom: string) =>
          `w:bottom="${Math.max(LEAST_MARGIN, Math.min(Number(bottom), room))}"`,
      ),
  );
}

/** The document with its bottom margin less by `by` twips. */
export const withLowerFoot = (xml: string, by: number) =>
  xml.replace(/<w:pgMar\b[^>]*>/g, (tag) =>
    tag.replace(
      /w:bottom="(\d+)"/,
      (_, bottom: string) =>
        `w:bottom="${Math.max(LEAST_MARGIN, Number(bottom) - by)}"`,
    ),
  );

/** Paragraphs with their lines as far apart as Typst set them. */
export function withPitch(view: View): string {
  const changes = new Map<number, (block: string) => string>();
  for (const [index, lines] of view.linesOf) {
    const span = view.spans[index];
    const block = view.blocks[index];
    if (span?.kind !== "p" || block?.type !== "paragraph") continue;
    if (lines.length < 2) continue;
    const source = view.xml.slice(span.start, span.end);
    if (hasPicture(source) || /<m:/.test(source)) continue;
    const words = lines.flatMap((line) => view.words[line]!);
    const steps = words.flatMap((word, at) => {
      const last = words[at - 1];
      if (!last || areaOf(last, view) !== areaOf(word, view)) return [];
      const step = word.baseline - last.baseline;
      return step > 3 ? [step] : [];
    });
    const step = median(steps);
    if (step === undefined || step >= 60) continue;
    const { line, lineRule } = block.props;
    if (lineRule === "exact" && line === twips(step)) continue;
    changes.set(index, (paragraph) =>
      withChange(paragraph, { line: twips(step), lineRule: "exact" }),
    );
  }
  return withBlocks(view, changes);
}
