/**
 * The layout Typst printed, as the layout adapter reports it through
 * typst-api's `layout()`: every piece of text with its place on the page,
 * and where each element Typst can locate begins and ends.
 *
 * That holds what evaluation cannot see, such as content a `context` block
 * lays out, and where each line landed. The elements are gathered into a
 * tree by the standard structure roles a tagged PDF uses (`P`, `H1`, `L`,
 * `TD`, ...); an element of no such role passes its content to its parent.
 */
import type { TypstLayout, TypstLayoutStart } from "@flukxr/typst-api";
import type { PrintedText, Probe } from "./raw.js";
import { DrawnElements } from "./paged/drawn.js";
import { Bibliographies } from "./paged/bibliographies.js";
import { Captions } from "./paged/captions.js";
import type { Collector } from "./paged/collector.js";
import { Contents } from "./paged/contents.js";
import { FormulaBodies } from "./paged/formulas.js";
import { Headings } from "./paged/headings.js";
import { joinRuns } from "./paged/lines.js";
import { EnumMarkers, Lists } from "./paged/lists.js";
import { numberPages, PageStream } from "./paged/page-stream.js";
import { RawBlocks } from "./paged/raw-blocks.js";
import { Citations, LinkLooks } from "./paged/references.js";
import {
  elementOf,
  isElement,
  markerOf,
  rowsOf,
  textOf,
  type Building,
  type Open,
  type PagedElement,
  type PagedLayout,
  type PagedPage,
  type PagedRun,
} from "./paged/tree.js";

/** The `sub` or `super` text stands in; the mark of a footnote is its own. */
function scriptIn(stack: readonly Open[]): Pick<PagedRun, "script"> {
  const elem = [...stack].reverse().find(({ elem }) => SCRIPTS.has(elem))?.elem;
  return elem === undefined || stack.at(-1)?.into.role === "Lbl"
    ? {}
    : { script: elem as "sub" | "super" };
}

const SCRIPTS: ReadonlySet<string> = new Set(["sub", "super"]);

/** Code in a line, and the address of the link, that text stands in. */
function heldIn(stack: readonly Open[]): Pick<PagedRun, "code" | "url"> {
  const url = [...stack].reverse().find((open) => open.url !== undefined)?.url;
  return {
    ...(stack.some((open) => open.element?.role === "Span")
      ? { code: true }
      : {}),
    ...(url !== undefined ? { url } : {}),
  };
}

/** What a link leads to a place in the document by, not to an address. */
const PLACE = /^(?:<.+>|location\(.*\))$/s;

/** The address a link leads to. */
function addressOf({ elem, fields }: TypstLayoutStart): { url?: string } {
  const { dest } = fields;
  return elem === "link" && typeof dest === "string" && !PLACE.test(dest)
    ? { url: dest }
    : {};
}

/** The mark a footnote starts with. */
function numberOf({ children: [head] }: PagedElement): string | undefined {
  return head && isElement(head) ? joinRuns(textOf(head)) : undefined;
}

/** The pages and structure of a layout from typst-api's `layout()`. */
export function pagedLayout(layout: TypstLayout): PagedLayout {
  const root: Building = { role: "Document", children: [] };
  const stack: Open[] = [];
  const pages: PagedPage[] = [];
  // Footnote marks in the text and their entries at the foot of the page, in
  // order: each entry goes right after its mark, as a tagged PDF has it
  const marks: { parent: Building; mark: Building }[] = [];
  const notes: Building[] = [];
  const tables: Building[] = [];
  const texts: PrintedText[] = [];
  const probes: Probe[] = [];
  // Each picture element, by its id
  const images = new Map<string, Building>();
  const drawn = new DrawnElements();
  const citations = new Citations(probes);
  const collectors: Collector[] = [
    citations,
    new EnumMarkers(probes),
    new Captions(probes),
    new Bibliographies(probes),
    new Headings(probes),
    new RawBlocks(probes),
    new Lists(probes),
    new Contents(probes),
    new LinkLooks(probes),
    new FormulaBodies(probes),
  ];

  layout.pages.forEach((page, index) => {
    const number = index + 1;
    const artifacts: PagedRun[] = [];
    const stream = new PageStream(number, page.width);
    for (const item of page.items) {
      const top = stack.at(-1);
      const into = top?.into ?? root;
      const artifact = top?.artifact ?? false;
      if (item.t === "text") {
        if (item.text === "") continue;
        const run: PagedRun = {
          text: item.text,
          page: number,
          x: item.x,
          y: item.y,
          width: item.w,
          size: item.size,
          ...scriptIn(stack),
          ...heldIn(stack),
          looks: {
            wt: item.weight,
            it: item.style !== "normal",
            fill: item.fill.startsWith("#") ? item.fill.toLowerCase() : null,
          },
        };
        if (artifact) artifacts.push(run);
        else {
          into.children.push(run);
          const looked = {
            ...run,
            font: item.font,
            weight: item.weight,
            fill: item.fill,
          };
          for (const collector of collectors) collector.text(looked, stack);
        }
        stream.text(item, stack);
      } else if (item.t === "image") {
        // The size Typst gave a picture of the document, in the order of
        // the tree; one a page's header or footer repeats is left out
        const picture = top && !artifact ? images.get(top.id) : undefined;
        if (picture?.node) {
          const { kind, fields } = picture.node;
          probes.push({
            k: "image-at",
            source: fields.source,
            x: item.x,
            y: item.y,
            w: item.w,
            h: item.h,
            page: number,
          });
          const size = { width: `${item.w}pt`, height: `${item.h}pt` };
          picture.node = { kind, fields: { ...fields, ...size } };
        }
      } else if (item.t === "shape") {
        if (!artifact)
          for (const collector of collectors) collector.shape?.(item, number);
      } else if (item.t === "link") {
        if (!artifact)
          for (const collector of collectors) collector.link?.(item);
      } else if (item.t === "end") {
        // Ends of elements inside it that never came close with it
        for (let at = stack.length - 1; at >= 0; at--) {
          if (stack[at]!.id !== item.id) continue;
          for (const open of stack.slice(at).reverse()) {
            stream.end(open);
            drawn.end(open);
            for (const collector of collectors) collector.end(open.id);
          }
          stack.length = at;
          break;
        }
      } else if (item.t === "start" && item.id !== null) {
        stream.start(item, stack);
        for (const collector of collectors) collector.start(item, stack);
        const { id, elem } = item;
        if (artifact || elem === "artifact") {
          const kind = top?.furniture ?? item.fields.kind;
          stack.push({
            id,
            elem,
            into,
            artifact: true,
            ...(typeof kind === "string" ? { furniture: kind } : {}),
          });
          continue;
        }
        if (elem === "pdf-marker-tag") {
          stack.push({ id, elem, into: markerOf(top, into), artifact });
          continue;
        }
        const element = elementOf(item);
        if (element === undefined) {
          const open = { id, elem, into, artifact };
          drawn.start(open);
          stack.push(open);
          continue;
        }
        if (elem === "image" && typeof item.fields.source === "string")
          images.set(id, element);
        if (elem === "equation")
          element.at = { page: number, x: item.x, y: item.y };
        if (element.role === "Note") notes.push(element);
        else into.children.push(element);
        if (item.elem === "footnote") {
          marks.push({ parent: into, mark: element });
          citations.marked(element);
        }
        if (element.role === "Table") tables.push(element);
        stack.push({
          id,
          elem,
          into: element,
          element,
          artifact,
          ...addressOf(item),
          ...(element.role === "L" ? { label: true } : {}),
        });
      }
    }
    pages.push({ width: page.width, height: page.height, artifacts });
    texts.push(...stream.finish());
  });
  numberPages(texts);

  // A note in a note is set after the notes of the text around that one, so
  // the number they are printed with tells whose each is
  const left = new Set(notes);
  marks.forEach(({ parent, mark }) => {
    const number = joinRuns(textOf(mark));
    const note =
      [...left].find((other) => numberOf(other) === number) ?? [...left][0];
    if (!note) return;
    left.delete(note);
    const at = parent.children.indexOf(mark) + 1;
    parent.children.splice(at, 0, note);
    drawn.moved(parent, at);
    citations.noted(mark, note);
  });
  const drawnParts = drawn.finish(root);
  for (const table of tables) table.children = rowsOf(table.children);
  for (const collector of collectors) collector.end();
  return { pages, root, texts, drawn: drawnParts, probes };
}
