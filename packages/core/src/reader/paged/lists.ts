/** Lists and the markers of their items. */
import type { TypstLayoutStart } from "@flukxr/typst-api";
import type { Probe } from "../raw.js";
import type { Collector } from "./collector.js";
import { joinRuns } from "./lines.js";
import { REPEATS } from "./page-stream.js";
import type { Open, PagedRun } from "./tree.js";

/** Whether it is a footnote, set at the foot of the page, after its lists. */
const inNote = ({ element }: Open): boolean => element?.role === "Note";

/**
 * The markers each enum printed, as the `enum` probe records them: `enum`
 * with its items' labels as `markers`, in the order the enums begin, an
 * outer one before those nested in it. In a list, markers alternate between
 * an item's label and its body, and a nested enum begins in a body.
 */
export class EnumMarkers implements Collector {
  /** The markers of each enum begun, by its id. */
  private readonly enums = new Map<string, string[]>();
  private label: { id: string; into: string[]; runs: PagedRun[] } | undefined;

  constructor(private readonly out: Probe[]) {}

  start(item: TypstLayoutStart, stack: readonly Open[]): void {
    if (item.id === null || stack.some((open) => open.artifact || inNote(open)))
      return;
    if (item.elem === "enum") {
      const markers: string[] = [];
      this.enums.set(item.id, markers);
      this.out.push({ k: "enum", markers });
      return;
    }
    const top = stack.at(-1);
    const into = top && this.enums.get(top.id);
    // Called before the marker is placed: `label` tells what it begins
    if (item.elem === "pdf-marker-tag" && into && (top.label ?? true))
      this.label = { id: item.id, into, runs: [] };
  }

  text(run: PagedRun): void {
    this.label?.runs.push(run);
  }

  end(id?: string): void {
    if (!this.label || (id !== undefined && this.label.id !== id)) return;
    this.label.into.push(joinRuns(this.label.runs, true));
    this.label = undefined;
  }
}

/**
 * Where each list stands: `list-at` with whether it is ordered, and where
 * the marker (`marker`) and the text (`text`) of its first item start, on
 * the line at `page` and `y`, and how many `items` it has. In the order the
 * lists begin, an outer one before those nested in it.
 */
export class Lists implements Collector {
  /** The record of each list begun, by its id. */
  private readonly lists = new Map<string, Record<string, unknown>>();
  /** The markers of the items' labels, by their id: their list's record. */
  private readonly labels = new Map<string, Record<string, unknown>>();

  constructor(private readonly out: Probe[]) {}

  start(item: TypstLayoutStart, stack: readonly Open[]): void {
    if (item.id === null) return;
    if (
      stack.some(
        (open) => open.artifact || REPEATS.has(open.elem) || inNote(open),
      )
    )
      return;
    if (item.elem === "enum" || item.elem === "list") {
      const record = { k: "list-at", ordered: item.elem === "enum", items: 0 };
      this.lists.set(item.id, record);
      this.out.push(record);
      return;
    }
    const top = stack.at(-1);
    const list = top && this.lists.get(top.id);
    if (item.elem === "pdf-marker-tag" && list && (top.label ?? true)) {
      this.labels.set(item.id, list);
      list.items = Number(list.items) + 1;
    }
  }

  text(run: PagedRun, stack: readonly Open[]): void {
    let record: Record<string, unknown> | undefined;
    let label = false;
    for (const open of stack) {
      if (this.labels.has(open.id)) label = true;
      const list = this.lists.get(open.id);
      if (!list) continue;
      record = list;
      label = false;
    }
    if (!record || run.text.trim() === "") return;
    if (label && record.marker === undefined)
      Object.assign(record, { marker: run.x, page: run.page, y: run.y });
    else if (!label && record.text === undefined && record.y === run.y)
      record.text = run.x;
  }

  end(): void {}
}
