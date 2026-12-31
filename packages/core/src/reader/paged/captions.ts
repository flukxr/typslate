/** Captions. */
import type { TypstLayoutStart } from "@flukxr/typst-api";
import type { Probe } from "../raw.js";
import type { Collector } from "./collector.js";
import { joinRuns, linesOf, pitchOf, type PagedLine } from "./lines.js";
import { GAP } from "../inlines/normalize.js";
import { REPEATS, UNPRINTED } from "./page-stream.js";
import type { Open, PagedRun } from "./tree.js";

/** Elements that print other text than the tree holds for them. */
const GAPS = new Set(["equation", "footnote"]);

/**
 * What each figure caption printed, as the `caption` probe records it:
 * `caption` with its separator, position and alignment, its text as `ct`,
 * closed by `/caption`. What an equation or the mark of a footnote prints,
 * which the content tree does not hold as text, is a `GAP` in it.
 *
 * The alignment is the one its lines show: Typst centres a caption's block
 * in the figure, so a short caption set to align left still prints in the
 * middle, and a paragraph aligned to its start would not.
 */
export class Captions implements Collector {
  /** Where each figure begun starts: the left edge of where it is laid. */
  private readonly figures = new Map<string, number>();
  private open:
    | {
        id: string;
        fields: TypstLayoutStart["fields"];
        /** Not known for a figure that floats: it is told after its caption. */
        left: number | undefined;
        runs: PagedRun[];
        /** The same with a `GAP` in place of each gap, and the last such. */
        marked: PagedRun[];
        gap?: string | null;
      }
    | undefined;

  constructor(private readonly out: Probe[]) {}

  start(item: TypstLayoutStart, stack: readonly Open[]): void {
    if (item.id === null) return;
    if (item.elem === "figure") this.figures.set(item.id, item.x);
    if (this.open || item.elem !== "caption") return;
    if (stack.some((open) => open.artifact || REPEATS.has(open.elem))) return;
    const figure = [...stack]
      .reverse()
      .find((open) => this.figures.has(open.id));
    const left = figure && this.figures.get(figure.id);
    const { id, fields } = item;
    this.open = { id, fields, left, runs: [], marked: [] };
  }

  text(run: PagedRun, stack: readonly Open[]): void {
    const { open } = this;
    if (!open) return;
    if (!stack.some(({ elem }) => UNPRINTED.has(elem))) open.runs.push(run);
    const gap = stack.find(({ elem }) => GAPS.has(elem));
    if (!gap) open.marked.push(run);
    else if (gap.id !== open.gap) {
      open.gap = gap.id;
      open.marked.push({ ...run, text: GAP });
    }
  }

  end(id?: string): void {
    const open = this.open;
    if (!open || (id !== undefined && id !== open.id)) return;
    const { separator, position, kind, body } = open.fields;
    const text =
      typeof separator === "object" && separator !== null
        ? (separator as { text?: unknown }).text
        : undefined;
    const align = captionAlign(open.runs, open.left);
    const lines = linesOf(open.runs);
    const pitch = pitchOf(lines);
    this.out.push(
      {
        k: "caption",
        ...(typeof kind === "string" ? { kind } : {}),
        ...(body !== undefined ? { body } : {}),
        ...(typeof text === "string" && text !== "" ? { separator: text } : {}),
        ...(typeof position === "string" ? { position } : {}),
        ...(align ? { align } : {}),
        ...(lines.length > 1
          ? { hyphenated: lines.some((line) => line.broken) }
          : {}),
        ...(pitch !== undefined ? { pitch } : {}),
      },
      { k: "ct", s: joinRuns(open.marked, true) },
      { k: "/caption" },
    );
    this.open = undefined;
  }
}

/**
 * How the lines of a caption are aligned, from where they sit: at the
 * figure's left edge or all starting at one place, `start`; all ending at
 * one place, `end`; centred on one another, `center`. A single line away
 * from the left edge sits in the middle of its block, as does one whose
 * figure's edge is not known, since that is where Typst sets captions.
 */
function captionAlign(
  runs: readonly PagedRun[],
  left: number | undefined,
): string | undefined {
  const lines = linesOf(runs);
  const [first, ...rest] = lines;
  if (first === undefined) return undefined;
  const near = (a: number, b: number) => Math.abs(a - b) < 1;
  if (rest.length === 0)
    return left !== undefined && near(first.left, left) ? "start" : "center";
  const middle = (line: { left: number; right: number }) =>
    (line.left + line.right) / 2;
  if (lines.every((line) => near(line.left, first.left))) return "start";
  // Where an open line ends is known to the width of a space
  const last = rest.at(-1)!;
  const slack = (line: PagedLine) =>
    line.open ? Math.max(line.size / 3, 2) : 2;
  if (
    lines.every((line) => Math.abs(middle(line) - middle(last)) < slack(line))
  )
    return "center";
  if (lines.every((line) => near(line.right, first.right))) return "end";
  // A hanging indent: the lines after the first start further in, together
  if (rest.every((line) => near(line.left, rest[0]!.left))) return "start";
  return undefined;
}
