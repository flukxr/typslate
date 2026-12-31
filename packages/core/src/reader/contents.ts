import type {
  DocumentStyle,
  ListedIn,
  OutlineEntryStyle,
} from "../ir/types.js";
import type { PagedLine } from "./paged/lines.js";
import type { Printed } from "./printed.js";
import type { Probe, RawNode } from "./raw.js";
import { core, type PrintedHeadingStyle } from "./heading-layout.js";

/**
 * A row of a table of contents as Typst printed it: the heading it leads
 * to, its text without the leader and the page, and its lines.
 */
export interface ContentsRow {
  readonly to: string;
  readonly level?: number;
  readonly text: string;
  readonly size: number;
  readonly weight: number;
  readonly lines: readonly PagedLine[];
  /** Where the leader ends and the page number starts. */
  readonly fillEnd?: number;
  readonly numberAt?: number;
}

/** A table of contents a template prints itself, in a `context` block. */
export interface OwnContents {
  /** Lines printed above its rows, such as its title. */
  readonly head: readonly PagedLine[];
  /** Distance from the last of those to the first row; 0 without any. */
  readonly gap: number;
  readonly list: string;
}

export interface PrintedContents {
  /** The rows of the document's outlines of headings, by heading. */
  readonly main: ReadonlyMap<string, ContentsRow>;
  /** Deepest level those list, when set. */
  readonly depth?: number;
  /** Tables of contents a template prints itself, by their `context`. */
  readonly own: ReadonlyMap<RawNode, OwnContents>;
  /**
   * Levels whose headings are written in capitals where they are printed in
   * them, rather than set so by a style: not all are, or the table of
   * contents lists them so too.
   */
  readonly writtenCapitals: ReadonlySet<number>;
  /** Whether the title of each of the document's outlines is in capitals. */
  readonly titles: readonly boolean[];
  /** The entries of each heading in those, by heading. */
  readonly listedIn: ReadonlyMap<string, readonly ListedIn[]>;
}

/** Letters of the lists of `own`; Word's own and typslate's come before. */
const LISTS = "DEGHIJKLMNOPQRSTUVWXYZ";

/**
 * The tables of contents the layout tells of (`contents` records), with the
 * headings they list. Without a layout there are none.
 */
export function contentsOf(
  probes: readonly Probe[],
  headings: readonly PrintedHeadingStyle[],
  printed: Printed,
): PrintedContents {
  const known = new Set(headings.flatMap((heading) => heading.id ?? []));
  const main = new Map<string, ContentsRow>();
  const own = new Map<RawNode, OwnContents>();
  const listedIn = new Map<string, ListedIn[]>();
  const titles: boolean[] = [];
  let depth: number | undefined;
  for (const probe of probes) {
    if (probe.k !== "contents") continue;
    if (probe.of === "outline") {
      const title = (probe.head as readonly PagedLine[])
        .map((line) => line.text)
        .join(" ");
      titles.push(title !== "" && title === title.toLocaleUpperCase());
    }
    const rows = (probe.rows as readonly ContentsRow[]).filter((row) =>
      known.has(row.to),
    );
    if (rows.length === 0) continue;
    if (probe.of === "outline") {
      for (const row of rows) if (!main.has(row.to)) main.set(row.to, row);
      if (typeof probe.depth === "number")
        depth = Math.max(depth ?? 0, probe.depth);
      continue;
    }
    const list = LISTS[own.size];
    const node = contextOf(printed, rows, own);
    if (list === undefined || !node) continue;
    const head = probe.head as readonly PagedLine[];
    const last = head.at(-1);
    const first = rows[0]!.lines[0]!;
    own.set(node, {
      head,
      gap: last && last.page === first.page ? first.y - last.y : 0,
      list,
    });
    // Rows further in are of deeper levels
    const edges = [...new Set(rows.map(startOf))].sort((a, b) => a - b);
    for (const row of rows)
      listedIn.set(row.to, [
        ...(listedIn.get(row.to) ?? []),
        { list, text: row.text, level: edges.indexOf(startOf(row)) + 1 },
      ]);
  }
  const writtenCapitals = new Set(
    headings
      .filter(({ capitals, id, style }) => {
        if (!capitals) return false;
        const row = id === undefined ? undefined : main.get(id)?.text;
        return (
          (row !== undefined && row === row.toLocaleUpperCase()) ||
          headings.some(
            (other) =>
              other.style.level === style.level && other.capitals === false,
          )
        );
      })
      .map(({ style }) => style.level),
  );
  return {
    main,
    own,
    writtenCapitals,
    titles,
    listedIn,
    ...(depth !== undefined ? { depth } : {}),
  };
}

const startOf = (row: ContentsRow) => Math.round(row.lines[0]!.left);

/** The first `context` block not taken yet that printed all of `rows`. */
function contextOf(
  printed: Printed,
  rows: readonly ContentsRow[],
  taken: ReadonlyMap<RawNode, OwnContents>,
): RawNode | undefined {
  for (const [node, context] of printed.contexts) {
    if (node.kind !== "context") continue;
    const text = core(context.text);
    if (!taken.has(node) && rows.every((row) => text.includes(core(row.text))))
      return node;
  }
  return undefined;
}

/**
 * The look of the entries of the main table of contents, by level from the
 * first; undefined where the layout does not tell.
 */
export function outlineStylesOf(
  rows: ReadonlyMap<string, ContentsRow>,
  headings: readonly PrintedHeadingStyle[],
  style: DocumentStyle | undefined,
  writtenCapitals: ReadonlySet<number>,
): readonly OutlineEntryStyle[] | undefined {
  const page = style?.page;
  if (!page || rows.size === 0) return undefined;
  const byLevel = new Map<
    number,
    { row: ContentsRow; heading: PrintedHeadingStyle }[]
  >();
  for (const heading of headings) {
    const row = heading.id === undefined ? undefined : rows.get(heading.id);
    if (!row) continue;
    const level = row.level ?? heading.style.level;
    byLevel.set(level, [...(byLevel.get(level) ?? []), { row, heading }]);
  }
  const deepest = Math.max(...byLevel.keys());
  const right = page.width - page.margin.right;
  const out: OutlineEntryStyle[] = [];
  for (let level = 1; level <= deepest; level++) {
    const entries = byLevel.get(level);
    if (!entries) {
      out.push(out.at(-1) ?? {});
      continue;
    }
    const first = entries[0]!.row;
    const wrapped = entries.find(({ row }) => row.lines.length > 1)?.row;
    const hanging = wrapped
      ? wrapped.lines[1]!.left - wrapped.lines[0]!.left
      : 0;
    // A page number apart from the leader stands in a column of its own
    const column = entries.find(
      ({ row }) =>
        row.fillEnd !== undefined && row.numberAt! - row.fillEnd > row.size / 2,
    )?.row;
    const cased = entries.filter(
      ({ heading }) => heading.text !== heading.text.toLocaleUpperCase(),
    );
    const caps = cased.filter(
      ({ row }) => row.text === row.text.toLocaleUpperCase(),
    );
    const round = (value: number) => Math.round(value * 100) / 100;
    out.push({
      size: first.size,
      weight: first.weight,
      indent: round(Math.max(first.lines[0]!.left - page.margin.left, 0)),
      ...(hanging > 0.5 ? { hanging: round(hanging) } : {}),
      ...(column ? { right: round(right - column.fillEnd!) } : {}),
      ...(caps.length * 2 > cased.length && !writtenCapitals.has(level)
        ? { caps: true as const }
        : {}),
      hyphenate: entries.some(({ row }) =>
        row.lines.some((line) => line.broken),
      ),
    });
  }
  return out;
}
