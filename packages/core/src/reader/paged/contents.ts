/** Tables of contents a template prints itself. */
import type { TypstLayoutLink, TypstLayoutStart } from "@flukxr/typst-api";
import type { Probe } from "../raw.js";
import type { Collector, LookedRun } from "./collector.js";
import { joinRuns, linesOf, rightOf, sameLine } from "./lines.js";
import type { Open } from "./tree.js";

/** A row of a table of contents while it is read. */
interface ContentsRow {
  readonly id: string;
  /** The entry of an outline it is of. */
  readonly entry?: OutlineEntry;
  /** Whether the entry is as Typst sets it, not as a template's `link`. */
  readonly plain: boolean;
  to?: string;
  readonly runs: LookedRun[];
  /** Whether a leader, such as dots, was printed after its text. */
  filled?: boolean;
  /** Where the leader ends, and where the page number after it starts. */
  fillEnd?: number;
  numberAt?: number;
}

interface OutlineEntry {
  readonly id: string;
  readonly level?: number;
}

/**
 * The rows of each table of contents, as printed: `contents` with `of`,
 * `outline` for one of Typst's own and `context` for one a template prints
 * itself in a `context` block: text that leads to a heading, a leader and
 * the page. Each row has the id of the element it leads to (`to`), its text
 * without the leader and the page, its look, and its lines. Rows of an
 * outline have the `level` of their entry, and are rows without a leader too,
 * as chapters often are. An outline whose entries are all as Typst sets them
 * has nothing to tell and is left out. `head` is what a `context` block
 * prints above its rows; one that prints text of its own elsewhere is not a
 * table of contents.
 */
export class Contents implements Collector {
  private readonly open: {
    readonly id: string;
    readonly outline: boolean;
    readonly fields: TypstLayoutStart["fields"];
    readonly head: LookedRun[];
    readonly rows: ContentsRow[];
    tail: boolean;
  }[] = [];
  private row: ContentsRow | undefined;
  private entry: OutlineEntry | undefined;

  constructor(private readonly out: Probe[]) {}

  start(item: TypstLayoutStart, stack: readonly Open[]): void {
    if (item.id === null || stack.some((open) => open.artifact)) return;
    if (item.elem === "outline" || item.elem === "context") {
      if (this.row || this.open.some((open) => open.outline)) return;
      this.open.push({
        id: item.id,
        outline: item.elem === "outline",
        fields: item.fields,
        head: [],
        rows: [],
        tail: false,
      });
      return;
    }
    if (this.open.length === 0) return;
    if (item.elem === "entry") {
      const level = Number(item.fields.level);
      this.entry = {
        id: item.id,
        ...(Number.isFinite(level) ? { level } : {}),
      };
    } else if (
      item.elem === "link" ||
      (item.elem === "link-marker" && this.entry)
    ) {
      this.row ??= {
        id: item.id,
        ...(this.entry ? { entry: this.entry } : {}),
        plain: item.elem === "link-marker",
        runs: [],
      };
    } else if (item.elem === "repeat" && this.row) this.row.filled = true;
  }

  text(run: LookedRun, stack: readonly Open[]): void {
    const open = this.open.at(-1);
    if (!open) return;
    const row = this.row;
    if (!row) {
      // What an entry prints beside its link is not above the rows
      if (this.entry) return;
      if (open.rows.length === 0) open.head.push(run);
      else open.tail = true;
    } else if (!row.filled) row.runs.push(run);
    else if (stack.some((element) => element.elem === "repeat"))
      row.fillEnd = run.x + run.width;
    else row.numberAt ??= run.x;
  }

  link(item: TypstLayoutLink): void {
    if (this.row && "id" in item.to) this.row.to ??= item.to.id;
  }

  end(id?: string): void {
    const open = this.open.at(-1);
    if (!open || id === undefined) return;
    const row = this.row;
    if (this.entry?.id === id) this.entry = undefined;
    if (row?.id === id) {
      this.row = undefined;
      const last = open.rows.at(-1);
      if (
        row.to !== undefined &&
        row.runs.length > 0 &&
        (row.filled || row.entry)
      ) {
        // An entry may link its number and its text apart
        if (last && !last.filled && last.entry && last.entry === row.entry)
          joinRows(last, row);
        else open.rows.push(row);
      } else if (row.entry) return;
      else if (open.rows.length === 0) open.head.push(...row.runs);
      else open.tail = true;
      return;
    }
    if (open.id !== id) return;
    this.open.pop();
    this.entry = undefined;
    if (open.rows.every((row) => row.plain) || (!open.outline && open.tail))
      return;
    const { depth, target } = open.fields;
    this.out.push({
      k: "contents",
      of: open.outline ? "outline" : "context",
      ...(typeof depth === "number" ? { depth } : {}),
      ...(typeof target === "string" ? { target } : {}),
      head: linesOf(open.head),
      rows: open.rows.map((row) => {
        const runs = row.filled ? row.runs : withoutPage(row.runs);
        const level = row.entry?.level;
        return {
          to: row.to,
          ...(level !== undefined ? { level } : {}),
          text: joinRuns(runs, true),
          size: runs[0]!.size,
          weight: runs[0]!.weight,
          lines: linesOf(runs),
          ...(row.fillEnd !== undefined && row.numberAt !== undefined
            ? { fillEnd: row.fillEnd, numberAt: row.numberAt }
            : {}),
        };
      }),
    });
  }
}

function joinRows(row: ContentsRow, next: ContentsRow): void {
  row.runs.push(...next.runs);
  if (next.filled) row.filled = true;
  if (next.fillEnd !== undefined) row.fillEnd = next.fillEnd;
  if (next.numberAt !== undefined) row.numberAt = next.numberAt;
}

/**
 * The runs of a row without a leader, less the page number that ends it: a
 * number, Arabic or Roman, on a line of its own or apart from the text. Typst
 * sets a word joiner before one.
 */
function withoutPage(runs: readonly LookedRun[]): readonly LookedRun[] {
  const last = runs.at(-1);
  const before = runs.at(-2);
  if (!last || !before) return runs;
  const number = /^(\u2060?)(?:\P{L}*\p{Nd}\P{L}*|[ivxlcdm]+)$/iu.exec(
    last.text.trim(),
  );
  const apart =
    !sameLine(before, last) || last.x - rightOf(before) > last.size / 2;
  return number && (number[1] || apart) ? runs.slice(0, -1) : runs;
}
