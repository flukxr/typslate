/** Headings. */
import type { TypstLayoutStart } from "@flukxr/typst-api";
import type { Probe } from "../raw.js";
import type { Collector, LookedRun } from "./collector.js";
import { linesOf } from "./lines.js";
import { REPEATS } from "./page-stream.js";
import type { Open } from "./tree.js";

export class Headings implements Collector {
  private open:
    | {
        id: string;
        start: TypstLayoutStart;
        runs: LookedRun[];
      }
    | undefined;

  constructor(private readonly out: Probe[]) {}

  start(item: TypstLayoutStart, stack: readonly Open[]): void {
    if (item.id === null || this.open || item.elem !== "heading") return;
    if (stack.some((open) => open.artifact || REPEATS.has(open.elem))) return;
    this.open = { id: item.id, start: item, runs: [] };
  }

  text(run: LookedRun): void {
    this.open?.runs.push(run);
  }

  end(id?: string): void {
    const open = this.open;
    if (!open || (id !== undefined && id !== open.id)) return;
    this.open = undefined;
    const largest = open.runs.reduce<LookedRun | undefined>(
      (best, run) => (best && best.size >= run.size ? best : run),
      undefined,
    );
    if (!largest) return;
    const { fields, x, y } = open.start;
    const level = Number(fields.level ?? fields.depth);
    const body = fields.body as { text?: unknown } | undefined;
    const label = fields.label;
    this.out.push({
      k: "laid-heading",
      id: open.id,
      level: Number.isFinite(level) ? level : 1,
      text: typeof body?.text === "string" ? body.text : "",
      ...(typeof label === "string" && label !== "" ? { label } : {}),
      font: largest.font.toLowerCase(),
      size: largest.size,
      weight: largest.weight,
      x,
      y,
      // A heading does not break across pages: its text is where it begins
      page: open.runs[0]!.page,
      lines: linesOf(open.runs),
    });
  }
}
