/** Raw blocks. */
import type { TypstLayoutShape, TypstLayoutStart } from "@flukxr/typst-api";
import type { Probe } from "../raw.js";
import type { Collector, LookedRun } from "./collector.js";
import { REPEATS } from "./page-stream.js";
import type { Open, PagedRun } from "./tree.js";

/**
 * How each heading was printed, for those the `heading-style` probe does not
 * reach, such as headings a template's show rule replaces with content of
 * its own: `laid-heading` with its level, body text and label, the font,
 * size and weight of its largest text, where its block begins (`x`, `y`,
 * and the `page` of its text) and the left and right ends of its lines. The page's margins tell
 * the rest, as the probe's settings would.
 *
 * Headings of the outline and bibliography, of a page's header and footer,
 * and a heading a show rule prints inside another are left out.
 */
/**
 * The distance between the baselines of each raw block's lines, in the
 * order of the tree: `raw-at` with its `pitch`, left out when the block has
 * a single line on its page, and where its first line (`page`, `y`) and its
 * last (`lastPage`, `lastY`) are set; `frame` tells whether a line is drawn
 * around it, and `fill` the colour behind it, `null` with none. Blocks the
 * outline, bibliography or a page's header and footer repeat are left out.
 */
export class RawBlocks implements Collector {
  private open: { id: string; runs: PagedRun[] } | undefined;
  /** The rectangles drawn so far on the last page that has any. */
  private boxes: { page: number; items: TypstLayoutShape[] } = {
    page: 0,
    items: [],
  };

  constructor(private readonly out: Probe[]) {}

  start(item: TypstLayoutStart, stack: readonly Open[]): void {
    if (item.id === null || this.open || item.elem !== "raw") return;
    if (item.fields.block !== true) return;
    if (stack.some((open) => open.artifact || REPEATS.has(open.elem))) return;
    this.open = { id: item.id, runs: [] };
  }

  text(run: LookedRun): void {
    this.open?.runs.push(run);
  }

  shape(item: TypstLayoutShape, page: number): void {
    if (item.kind !== "rect") return;
    if (this.boxes.page !== page) {
      // A block that breaks across pages is boxed on its first
      if (this.open && this.open.runs.length > 0) return;
      this.boxes = { page, items: [] };
    }
    this.boxes.items.push(item);
  }

  /** The boxes drawn close around the code whose first line is `runs`'s. */
  private around(runs: readonly PagedRun[]): TypstLayoutShape[] {
    const first = runs[0];
    if (!first || this.boxes.page !== first.page) return [];
    const last = runs.filter((run) => run.page === first.page).at(-1)!;
    const reach = first.size * 4;
    return this.boxes.items.filter(
      (box) =>
        box.x <= first.x + 0.1 &&
        box.x2 >= first.x &&
        box.y < first.y &&
        box.y > first.y - reach &&
        box.y2 > last.y - 0.1 &&
        box.y2 < last.y + reach,
    );
  }

  end(id?: string): void {
    const open = this.open;
    if (!open || (id !== undefined && id !== open.id)) return;
    this.open = undefined;
    const page = open.runs[0]?.page;
    const boxes = this.around(open.runs);
    const fill = boxes
      .map((box) => box.fill)
      .find((fill) => fill !== null && /^#[0-9a-f]{6}$/i.test(fill));
    const baselines = [
      ...new Set(
        open.runs
          .filter((run) => run.page === page)
          .map((run) => Math.round(run.y * 100) / 100),
      ),
    ].sort((a, b) => a - b);
    const distances = baselines
      .slice(1)
      .map((baseline, index) => baseline - baselines[index]!)
      .filter((distance) => distance > 0.5)
      .sort((a, b) => a - b);
    const pitch = distances[distances.length >> 1];
    const last = open.runs.at(-1);
    this.out.push({
      k: "raw-at",
      ...(pitch !== undefined ? { pitch: Math.round(pitch * 100) / 100 } : {}),
      ...(page !== undefined && baselines[0] !== undefined
        ? { page, y: baselines[0] }
        : {}),
      ...(last ? { lastPage: last.page, lastY: last.y } : {}),
      ...(page !== undefined
        ? {
            frame: boxes.some((box) => box.stroke !== null),
            fill: fill ?? null,
          }
        : {}),
    });
  }
}
