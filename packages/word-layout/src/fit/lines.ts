/**
 * Lines broken at the words Typst broke them at: hyphens where Typst has
 * them, then letters set apart, or closer, by twentieths of a point.
 */
import {
  lineStarts,
  withHyphensAt,
  withSpacings,
  type LineStart,
} from "./text.js";
import { hasPicture, withBlocks, type View, type Viewer } from "./view.js";

/** A paragraph with fewer of Typst's words tells nothing of its lines. */
const LEAST_WORDS = 6;
/** The most a whole paragraph is set apart, in twips a letter. */
const PARAGRAPH_REACH = 6;
/** The most one line differs from its paragraph. */
const LINE_REACH = 8;
const LINE_ROUNDS = 90;

export function withTypstLines(viewer: Viewer, from: View): View {
  const hyphenated = withTypstHyphens(viewer, from);
  const { view, spacing } = withParagraphSpacing(viewer, hyphenated);
  return withLineSpacing(viewer, view, spacing);
}

const wordsIn = (view: View, block: number) =>
  view.linesOf.get(block)!.flatMap((line) => view.words[line]!);

const sourceOf = ({ xml, spans }: View, block: number) =>
  xml.slice(spans[block]!.start, spans[block]!.end);

/** The paragraphs of text, by their blocks. */
const paragraphsOf = (view: View) =>
  [...view.linesOf.keys()].filter(
    (block) =>
      view.spans[block]?.kind === "p" &&
      wordsIn(view, block).length >= LEAST_WORDS,
  );

/** Whether each line after the first starts where a line of Typst's does. */
const lineStartsKnown = (view: View, block: number) =>
  view.linesOf
    .get(block)!
    .slice(1)
    .map((line) => view.firstWords.get(line)?.startsLine);

/** Typst's lines of a paragraph, unless its words are strewn about. */
function typstLines(
  viewer: Viewer,
  view: View,
  block: number,
): LineStart[] | undefined {
  const places = wordsIn(view, block).map(({ index }) => index);
  const first = Math.min(...places);
  const last = Math.max(...places);
  if (last - first > places.length * 1.5 + 10) return undefined;
  return lineStarts(sourceOf(view, block), viewer.printed, first, last);
}

function withTypstHyphens(viewer: Viewer, view: View): View {
  const changes = new Map<number, (paragraph: string) => string>();
  for (const block of paragraphsOf(view)) {
    if (hasPicture(sourceOf(view, block))) continue;
    const starts = typstLines(viewer, view, block);
    if (!starts) continue;
    const known = lineStartsKnown(view, block);
    const agrees =
      starts.length === known.length + 1 && known.every((starts) => starts);
    if (agrees) continue;
    const places = starts.flatMap(({ at, hyphen }) => (hyphen ? [at] : []));
    changes.set(block, (paragraph) => withHyphensAt(paragraph, places));
  }
  return changes.size > 0 ? viewer.look(withBlocks(view, changes)) : view;
}

/** How far the lines of a paragraph agree with Typst's: more is better. */
function agreement(view: View, block: number): number {
  const known = lineStartsKnown(view, block);
  const right = known.filter((starts) => starts === true).length;
  const wrong = known.filter((starts) => starts === false).length;
  const lines = wordsIn(view, block).filter(({ startsLine }) => startsLine);
  const [opening] = view.words[view.linesOf.get(block)![0]!]!;
  const wanted = lines.length - (opening?.startsLine ? 1 : 0);
  return right - wrong - Math.max(0, wanted - right) / 2;
}

/** Each paragraph at the letter spacing its lines agree best with. */
function withParagraphSpacing(viewer: Viewer, from: View) {
  const best = new Map<number, { value: number; agreement: number }>();
  for (const block of paragraphsOf(from)) {
    const known = lineStartsKnown(from, block);
    const now = agreement(from, block);
    if (known.includes(false) || now < known.length)
      best.set(block, { value: 0, agreement: now });
  }
  const spacing = new Map<number, number>();
  if (best.size === 0) return { view: from, spacing };
  const spaced = (valueOf: (block: number) => number) =>
    withBlocks(
      from,
      new Map(
        [...best.keys()].flatMap((block) => {
          const value = valueOf(block);
          return value
            ? [
                [
                  block,
                  (paragraph: string) =>
                    withSpacings(paragraph, [{ at: 0, value }]),
                ] as const,
              ]
            : [];
        }),
      ),
    );
  for (let by = 1; by <= PARAGRAPH_REACH; by += 1)
    for (const value of [-by, by]) {
      const view = viewer.look(spaced(() => value));
      for (const [block, { agreement: most }] of best) {
        if (wordsIn(view, block).length < LEAST_WORDS) continue;
        const now = agreement(view, block);
        if (now > most + 0.01) best.set(block, { value, agreement: now });
      }
    }
  for (const [block, { value }] of best) spacing.set(block, value);
  return {
    view: viewer.look(spaced((block) => spacing.get(block)!)),
    spacing,
  };
}

/** A line of Typst's, with the letter spacing tried for it. */
interface Line extends LineStart {
  value: number;
  /** Which way the spacing goes; both ways would go on for ever. */
  way?: number;
  done: boolean;
}

/** Line by line, where the spacing of the paragraph was not enough. */
function withLineSpacing(
  viewer: Viewer,
  from: View,
  spacing: ReadonlyMap<number, number>,
): View {
  const paragraphs = new Map<number, Line[]>();
  for (const block of paragraphsOf(from)) {
    const source = sourceOf(from, block);
    if (/<m:oMath/.test(source) || hasPicture(source)) continue;
    const words = wordsIn(from, block);
    const printedLines = new Set(
      words.map(
        ({ page, column, baseline }) =>
          `${page}:${column}:${Math.round(baseline)}`,
      ),
    ).size;
    const known = lineStartsKnown(from, block);
    if (known.every((starts) => starts) && known.length + 1 >= printedLines)
      continue;
    const starts = typstLines(viewer, from, block);
    if (!starts || starts.length < 2) continue;
    const value = spacing.get(block) ?? 0;
    paragraphs.set(
      block,
      starts.map((start) => ({ ...start, value, done: false })),
    );
  }
  if (paragraphs.size === 0) return from;
  const spaced = () =>
    withBlocks(
      from,
      new Map(
        [...paragraphs].map(([block, lines]) => [
          block,
          (paragraph: string) => withSpacings(paragraph, lines),
        ]),
      ),
    );
  let view = from;
  for (let round = 0; round < LINE_ROUNDS; round += 1) {
    view = viewer.look(spaced());
    let moved = false;
    for (const [block, lines] of paragraphs) {
      const starts = (view.linesOf.get(block) ?? [])
        .flatMap((line) => view.firstWords.get(line)?.index ?? [])
        .sort((a, b) => a - b);
      if (moveLine(lines, starts, spacing.get(block) ?? 0)) moved = true;
    }
    if (!moved) return view;
  }
  return viewer.look(spaced());
}

/**
 * Sets the first line that ends at another word than Typst's one step
 * closer or wider; false when there is nothing to change. The lines after
 * it wait, since they move with it.
 */
function moveLine(
  lines: Line[],
  starts: readonly number[],
  usual: number,
): boolean {
  for (const [index, line] of lines.entries()) {
    const next = lines[index + 1];
    if (!next) return false;
    if (line.done || (index > 0 && !starts.includes(line.word))) continue;
    const ends = starts.find((word) => word > line.word);
    if (ends === next.word) continue;
    const way = ends === undefined || ends > next.word ? 1 : -1;
    if (
      (line.way !== undefined && line.way !== way) ||
      Math.abs(line.value + way - usual) > LINE_REACH
    ) {
      line.done = true;
      line.value = usual;
    } else {
      line.way = way;
      line.value += way;
    }
    return true;
  }
  return false;
}
