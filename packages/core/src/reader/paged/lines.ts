/** Runs of text on lines. */
import type { PagedRun } from "./tree.js";

/**
 * A line of text as printed: where it starts and ends, its baseline `y`, and
 * the size, weight and colour of its largest type. A line that ends in a space is
 * `open`: Typst counts the space in the run's width at some breaks and not
 * at others, so where its ink ends is not known. A `broken` one ends in a
 * hyphen Typst added in a word.
 */
export interface PagedLine {
  text: string;
  readonly page: number;
  y: number;
  left: number;
  right: number;
  size: number;
  weight?: number;
  fill?: string;
  open?: true;
  broken?: true;
}

/** The lines the runs make. */
export function linesOf(
  runs: readonly (PagedRun & {
    readonly weight?: number;
    readonly fill?: string;
  })[],
): PagedLine[] {
  const lines: PagedLine[] = [];
  const texts: PagedRun[][] = [];
  let last: PagedRun | undefined;
  for (const run of runs) {
    const line = lines.at(-1);
    const right = rightOf(run);
    const open = /\s$/u.test(run.text);
    if (line && last && sameLine(last, run)) {
      line.left = Math.min(line.left, run.x);
      if (right >= line.right) {
        line.right = right;
        if (open) line.open = true;
        else delete line.open;
      }
      if (run.size > line.size) {
        line.size = run.size;
        line.y = run.y;
        if (run.weight !== undefined) line.weight = run.weight;
        if (run.fill !== undefined) line.fill = run.fill;
      }
      texts.at(-1)!.push(run);
    } else {
      lines.push({
        text: "",
        page: run.page,
        y: run.y,
        left: run.x,
        right,
        size: run.size,
        ...(run.weight !== undefined ? { weight: run.weight } : {}),
        ...(run.fill !== undefined ? { fill: run.fill } : {}),
        ...(open ? { open } : {}),
      });
      texts.push([run]);
    }
    if (endsBroken(run.text)) lines.at(-1)!.broken = true;
    else if (run.text.trim() !== "") delete lines.at(-1)!.broken;
    last = run;
  }
  lines.forEach((line, index) => {
    line.text = joinRuns(texts[index]!, true);
  });
  return lines;
}

/** Whether a run ends in the hyphen Typst adds where it breaks a word. */
export function endsBroken(text: string): boolean {
  return /\u00ad\s*$/u.test(text);
}

/** The usual distance between the baselines of lines on one page. */
export function pitchOf(
  lines: readonly Pick<PagedLine, "page" | "y">[],
): number | undefined {
  const distances = lines
    .slice(1)
    .flatMap((line, index) =>
      line.page === lines[index]!.page ? [line.y - lines[index]!.y] : [],
    )
    .filter((distance) => distance > 0.5)
    .sort((a, b) => a - b);
  const pitch = distances[distances.length >> 1];
  return pitch === undefined ? undefined : Math.round(pitch * 100) / 100;
}

/** Where the ink of a run ends: without the space after it, if any. */
export function rightOf(run: PagedRun): number {
  const ink = run.text.replace(/[\s\u00ad]+$/u, "");
  return ink.length === run.text.length
    ? run.x + run.width
    : run.x + (run.width * ink.length) / run.text.length;
}

/**
 * The runs joined into text: a space between lines and between runs apart
 * on one line, unless one already ends or begins with one.
 *
 * Typst writes the hyphen it adds where it breaks a word as a soft hyphen,
 * so the halves are joined without it; a hyphen the text holds stays, and
 * joins its halves without a space.
 *
 * Runs of spaces become one; with `keepNoBreak`, a no-break space, such as
 * the one between a reference's supplement and its number, stays as it is.
 */
export function joinRuns(
  runs: readonly PagedRun[],
  keepNoBreak = false,
): string {
  let out = "";
  let previous: PagedRun | undefined;
  for (const run of runs) {
    const broken =
      previous !== undefined &&
      !sameLine(previous, run) &&
      /[-\u2010\u00ad]$/u.test(out);
    if (
      previous &&
      !broken &&
      !/\s$/.test(out) &&
      !/^\s/.test(run.text) &&
      spaced(previous, run)
    )
      out += " ";
    out += run.text;
    previous = run;
  }
  return out
    .replace(/\u00ad/gu, "")
    .replace(keepNoBreak ? /[^\S\u00a0\u202f]+/gu : /\s+/gu, " ")
    .trim();
}

/**
 * Whether two runs sit on one line: on one page, their baselines closer than
 * a superscript or subscript moves one, a little over half the larger size.
 */
export function sameLine(a: PagedRun, b: PagedRun): boolean {
  const large = Math.max(a.size, b.size);
  const small = Math.min(a.size, b.size);
  // Type this much larger, as a chapter's number set above its name, holds no
  // scripts of the smaller size
  const reach = large > small * 2.5 ? small : large * 0.6;
  return a.page === b.page && Math.abs(a.y - b.y) <= reach;
}

/** Whether a run starts a new line, or stands apart from the run before. */
export function spaced(previous: PagedRun, run: PagedRun): boolean {
  return (
    !sameLine(previous, run) ||
    run.x - (previous.x + previous.width) > run.size / 6
  );
}
