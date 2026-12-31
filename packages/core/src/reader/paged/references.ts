/** References, citations and links. */
import type { TypstLayoutStart } from "@flukxr/typst-api";
import type { Probe } from "../raw.js";
import type { Collector, LookedRun } from "./collector.js";
import { joinRuns } from "./lines.js";
import { REPEATS } from "./page-stream.js";
import type { Open, PagedElement, PagedRun } from "./tree.js";

/**
 * Whether links to addresses look like the text around them, as `links`,
 * where there are any: neither coloured nor underlined.
 */
export class LinkLooks implements Collector {
  private readonly open = new Set<string>();
  /** Characters set in each colour. */
  private readonly fills = new Map<string, number>();
  private readonly links = new Set<string>();
  private underlined = false;

  constructor(private readonly out: Probe[]) {}

  start(item: TypstLayoutStart, stack: readonly Open[]): void {
    if (stack.some((open) => open.artifact) || item.id === null) return;
    if (item.elem === "link" && typeof item.fields.dest === "string")
      this.open.add(item.id);
  }

  text(run: LookedRun, stack: readonly Open[]): void {
    this.fills.set(run.fill, (this.fills.get(run.fill) ?? 0) + run.text.length);
    if (!stack.some((open) => this.open.has(open.id))) return;
    this.links.add(run.fill);
    if (stack.some((open) => open.elem === "underline")) this.underlined = true;
  }

  end(id?: string): void {
    if (id !== undefined || this.links.size === 0) return;
    const [body] = [...this.fills].sort(([, a], [, b]) => b - a)[0]!;
    const plain =
      !this.underlined && [...this.links].every((fill) => fill === body);
    this.out.push({ k: "links", plain });
  }
}

/**
 * What each reference and citation printed, as the `ref` and `cite` probes
 * record it: `ref` with its target and its text as `rt`, or `cite` with its
 * key and its text as `t`, closed by `/ref` or `/cite`. A citation that a
 * reference prints belongs to the reference. The outline and bibliography
 * repeat text that is read from them as a whole, and a page's header and
 * footer are not part of the document's content, so none of those count.
 *
 * In a citation style that cites in footnotes, `cited-note` is in between,
 * and the `note` of the `ref` or `cite` is its mark and its footnote.
 */
export class Citations implements Collector {
  constructor(private readonly out: Probe[]) {}

  private open:
    | {
        id: string;
        elem: string;
        key: unknown;
        runs: PagedRun[];
        mark?: PagedElement;
      }
    | undefined;
  /** Where in `out` the record of each mark's citation is. */
  private readonly cited = new Map<PagedElement, number>();

  /** The mark of a footnote, begun last. */
  marked(mark: PagedElement): void {
    if (this.open) this.open.mark ??= mark;
  }

  /** The footnote a mark is of. */
  noted(mark: PagedElement, note: PagedElement): void {
    const at = this.cited.get(mark);
    if (at === undefined) return;
    const children = [mark, note];
    this.out[at] = { ...this.out[at]!, note: { role: "P", children } };
  }

  start(item: TypstLayoutStart, stack: readonly Open[]): void {
    if (this.open || item.id === null) return;
    if (item.elem !== "ref" && item.elem !== "cite") return;
    if (stack.some((open) => open.artifact || REPEATS.has(open.elem))) return;
    const key = item.elem === "ref" ? item.fields.target : item.fields.key;
    this.open = { id: item.id, elem: item.elem, key, runs: [] };
  }

  text(run: PagedRun): void {
    this.open?.runs.push(run);
  }

  end(id?: string): void {
    const open = this.open;
    if (!open || (id !== undefined && id !== open.id)) return;
    const ref = open.elem === "ref";
    if (open.mark) this.cited.set(open.mark, this.out.length);
    this.out.push(
      ref ? { k: "ref", target: open.key } : { k: "cite", key: open.key },
    );
    if (open.mark) this.out.push({ k: "cited-note" });
    if (open.runs.length > 0)
      this.out.push({ k: ref ? "rt" : "t", s: joinRuns(open.runs, true) });
    this.out.push({ k: ref ? "/ref" : "/cite" });
    this.open = undefined;
  }
}
