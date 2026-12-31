/** Bibliographies. */
import type { TypstLayoutStart } from "@flukxr/typst-api";
import type { Probe } from "../raw.js";
import type { Collector } from "./collector.js";
import { sameLine, spaced } from "./lines.js";
import type { Open, PagedRun } from "./tree.js";

/**
 * What each bibliography printed, as the `bibliography` probe records it:
 * its title between `heading` and `/heading`; each entry begun by `cell`
 * with its column (a numbered style lays entries out as grid rows, the label
 * in the first column) or by `block` (other styles); its text as `t`; and
 * its links, emphasis and strong text between `link`, `emph` or `strong`
 * and their closing records. All of it between `bibliography` and
 * `/bibliography`.
 *
 * In other styles, the bibliography holds one marker for its list of
 * entries, and that one marker for each entry.
 */
export class Bibliographies implements Collector {
  private open:
    | {
        id: string;
        depth: number;
        records: Probe[];
        /** Elements whose end closes a record, by id: their closing record. */
        closes: Map<string, Probe>;
        /** The last run of the entry being read, and what it added. */
        last?: PagedRun | undefined;
        tail?: string;
        /** The link being read, and its text so far. */
        link?: { id: string; dest: string; text: string } | undefined;
      }
    | undefined;

  constructor(private readonly out: Probe[]) {}

  start(item: TypstLayoutStart, stack: readonly Open[]): void {
    if (item.id === null) return;
    const open = this.open;
    if (!open) {
      if (item.elem === "bibliography" && !stack.some((o) => o.artifact))
        this.open = {
          id: item.id,
          depth: stack.length,
          records: [],
          closes: new Map(),
        };
      return;
    }
    const depth = stack.length - open.depth;
    switch (item.elem) {
      case "heading":
        // A heading a show rule prints inside the title is part of it
        if (![...open.closes.values()].some((close) => close.k === "/heading"))
          this.begin(item.id, { k: "heading" }, "/heading");
        break;
      case "cell":
        open.last = undefined;
        open.records.push({ k: "cell", x: item.fields.x, y: item.fields.y });
        break;
      case "link": {
        const { dest } = item.fields;
        const address = typeof dest === "string" ? dest : null;
        this.begin(item.id, { k: "link", dest: address }, "/link");
        if (address !== null)
          open.link = { id: item.id, dest: address, text: "" };
        break;
      }
      case "emph":
      case "strong":
        this.begin(item.id, { k: item.elem }, `/${item.elem}`);
        break;
      case "pdf-marker-tag":
        // An entry's marker, inside the marker of the list of entries
        if (depth === 2 && stack.at(-1)?.elem === "pdf-marker-tag") {
          open.last = undefined;
          open.records.push({ k: "block" });
        }
        break;
    }
  }

  private begin(id: string, record: Probe, close: string): void {
    this.open!.records.push(record);
    this.open!.closes.set(id, { k: close });
  }

  text(run: PagedRun): void {
    const open = this.open;
    if (!open) return;
    let text = run.text.replace(/\u00ad/gu, "");
    const last = open.last;
    open.last = run;
    if (text === "") return;
    // Lines of an entry are joined with a space, unless a word was broken or
    // a long URL or DOI broke, as after a slash or a zero-width space
    const before = open.tail ?? "";
    if (
      last &&
      spaced(last, run) &&
      !/[\s\u200b/]$/u.test(before) &&
      !/^\s/u.test(text) &&
      !(open.link && breaksIn(open.link, text)) &&
      !(!sameLine(last, run) && /[-\u2010\u00ad]$/u.test(last.text))
    )
      text = ` ${text}`;
    if (open.link) open.link.text += text;
    open.records.push({ k: "t", s: text });
    open.tail = text;
  }

  end(id?: string): void {
    const open = this.open;
    if (!open) return;
    if (id !== undefined && id !== open.id) {
      if (open.link?.id === id) open.link = undefined;
      const close = open.closes.get(id);
      if (close) {
        open.records.push(close);
        open.closes.delete(id);
      }
      return;
    }
    this.out.push({ k: "bibliography" }, ...open.records, {
      k: "/bibliography",
    });
    this.open = undefined;
  }
}

/** Whether the address a link prints goes on with `text` on the next line. */
const breaksIn = (link: { dest: string; text: string }, text: string) =>
  link.text !== "" &&
  link.dest.includes((link.text + text).replace(/[\u200b\s]+/gu, ""));
