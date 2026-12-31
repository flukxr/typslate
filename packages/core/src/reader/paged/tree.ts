/** The structure of a layout: its elements, with the text in them. */
import type { TypstLayoutStart } from "@flukxr/typst-api";
import type { PrintedText, Probe, RawNode } from "../raw.js";
import type { Around } from "../printed/around.js";
import { formulaIn } from "./formulas.js";

/** A piece of text on one line, as printed. Lengths in points, `y` from the top. */
export interface PagedRun {
  readonly text: string;
  readonly page: number;
  readonly x: number;
  /** Baseline, from the top of the page. */
  readonly y: number;
  readonly width: number;
  /** Font size. */
  readonly size: number;
  /** Whether `sub` or `super` holds it, outside the mark of a footnote. */
  readonly script?: "sub" | "super";
  /** Weight, slant and colour, as the record of the printed text has them. */
  readonly looks?: Pick<PrintedText, "wt" | "it" | "fill">;
  /** Address of the link it is in. */
  readonly url?: string;
  /** Set for code in a line. */
  readonly code?: true;
  /** The formula in a line of text all of it stands for. */
  readonly formula?: RawNode;
}

/** A structure element, by its standard role (`P`, `H1`, `LI`, `TD`, ...). */
export interface PagedElement {
  readonly role: string;
  readonly children: readonly PagedPart[];
  readonly colSpan?: number;
  readonly rowSpan?: number;
  /** Set on an outline: it repeats text the document holds elsewhere. */
  readonly outline?: true;
  /** What the layout tells of it, in the form the content tree has it. */
  readonly node?: RawNode;
  /** Where a formula in a line of text starts, on the line's baseline. */
  readonly at?: Pick<PagedRun, "page" | "x" | "y">;
}

export type PagedPart = PagedElement | PagedRun;

export interface PagedPage {
  readonly width: number;
  readonly height: number;
  /** Text outside the document's flow, such as headers and page numbers. */
  readonly artifacts: readonly PagedRun[];
}

/**
 * What a `layout` or `context` element laid out, which the content tree does
 * not hold.
 */
export interface Drawn {
  readonly kind: string;
  /** The elements and text it laid out, as those of one element. */
  readonly element: PagedElement;
  /** The text before and after it. */
  readonly around: Around;
  /** In a figure, the text in front of it there, if that is short. */
  readonly lead: readonly PagedRun[];
  /** How many of those right before it are a part of it. */
  readonly inside: number;
  /** The place among all of the one it is a part of. */
  readonly outer?: number;
}

export interface PagedLayout {
  readonly pages: readonly PagedPage[];
  /** The document's structure, pages joined. */
  readonly root: PagedElement;
  /**
   * Every run of text in the order Typst laid it out, with records of where
   * lines, headings and text to skip begin, as the probes would print them:
   * see `PrintedText`.
   */
  readonly texts: readonly PrintedText[];
  /** Those in no other of them, in the order of the content tree. */
  readonly drawn: readonly Drawn[];
  /**
   * What each reference and citation printed, as the probes would record it:
   * see `Citations`.
   */
  readonly probes: readonly Probe[];
}

export function isElement(part: PagedPart): part is PagedElement {
  return "role" in part;
}

/** An element while it is built; `y` is a table cell's row. */
export interface Building {
  role: string;
  children: PagedPart[];
  colSpan?: number;
  rowSpan?: number;
  x?: number;
  y?: number;
  outline?: true;
  node?: RawNode;
  at?: Pick<PagedRun, "page" | "x" | "y">;
}

/** An element that has begun and not ended. */
export interface Open {
  readonly id: string;
  /** Typst element name. */
  readonly elem: string;
  /** For an artifact and what it holds: its kind, `header` or `footer`. */
  readonly furniture?: string;
  /** Where its content goes: its own element, or its parent's. */
  readonly into: Building;
  /** Its own element, when it has a role. */
  readonly element?: Building;
  /** Whether it is outside the flow: a page header, footer or decoration. */
  readonly artifact: boolean;
  /** For a link: the address it leads to. */
  readonly url?: string;
  /** For a list: whether its next marker is an item's label. */
  label?: boolean;
}

/** Roles by Typst element, for elements that are one structure element. */
const ROLES: Readonly<Record<string, string>> = {
  par: "P",
  strong: "Strong",
  emph: "Em",
  link: "Link",
  ref: "Reference",
  quote: "Quote",
  figure: "Figure",
  caption: "Caption",
  equation: "Formula",
  image: "Picture",
  bibliography: "Bibliography",
  list: "L",
  enum: "L",
  terms: "Terms",
  table: "Table",
  footnote: "Lbl",
};

/** What is kept of the fields of an element, by its name. */
const FIELDS: Readonly<Record<string, readonly string[]>> = {
  image: ["source", "alt"],
  raw: ["text", "lang", "block"],
  figure: ["kind"],
  caption: ["supplement", "separator", "position"],
};

function nodeOf(start: TypstLayoutStart): RawNode | undefined {
  if (start.elem === "equation") return formulaIn(start);
  const kept = FIELDS[start.elem]?.filter((key) => start.fields[key] != null);
  return (
    kept && {
      kind: start.elem,
      fields: Object.fromEntries(kept.map((key) => [key, start.fields[key]])),
    }
  );
}

function roleOf(start: TypstLayoutStart): string | undefined {
  const fields = start.fields;
  switch (start.elem) {
    case "heading": {
      const level = Number(fields.level ?? fields.depth);
      return `H${Number.isFinite(level) ? Math.min(6, Math.max(1, level)) : 1}`;
    }
    case "raw":
      return fields.block === true ? "Code" : "Span";
    case "entry":
      // A `footnote.entry` holds its note; an `outline.entry` is one line
      return "note" in fields ? "Note" : "TOCI";
    case "cell":
      return "TD";
    case "outline":
      // Only an outline of headings is a table of contents; one of figures
      // or tables is read as the text it prints
      return fields.target === "heading" ? "TOC" : "Div";
    default:
      return ROLES[start.elem];
  }
}

/**
 * Where the content of a marker goes. In a list, markers alternate between
 * an item's label, which begins the item, and its body; the first marker of
 * a footnote entry is its mark. Elsewhere a marker adds nothing.
 */
export function markerOf(parent: Open | undefined, into: Building): Building {
  const owner = parent?.element;
  if (parent && owner?.role === "L") {
    const label = parent.label ?? true;
    parent.label = !label;
    const item = owner.children.at(-1) as Building | undefined;
    if (label || item === undefined) {
      const lbl: Building = { role: "Lbl", children: [] };
      owner.children.push({ role: "LI", children: [lbl] });
      return lbl;
    }
    const body: Building = { role: "LBody", children: [] };
    item.children.push(body);
    return body;
  }
  // A term and its description are one text
  if (owner?.role === "Terms") {
    const item: Building = { role: "P", children: [] };
    owner.children.push(item);
    return item;
  }
  if (owner?.role === "Note" && owner.children.length === 0) {
    const lbl: Building = { role: "Lbl", children: [] };
    owner.children.push(lbl);
    return lbl;
  }
  return into;
}

/** The element a start opens; undefined when its content is its parent's. */
export function elementOf(start: TypstLayoutStart): Building | undefined {
  const role = roleOf(start);
  if (role === undefined) return undefined;
  const node = nodeOf(start);
  const element: Building = { role, children: [], ...(node ? { node } : {}) };
  if (role === "TD") {
    const colSpan = Number(start.fields.colspan);
    const rowSpan = Number(start.fields.rowspan);
    const x = Number(start.fields.x);
    const y = Number(start.fields.y);
    if (colSpan > 1) element.colSpan = colSpan;
    if (rowSpan > 1) element.rowSpan = rowSpan;
    if (Number.isFinite(x)) element.x = x;
    if (Number.isFinite(y)) element.y = y;
  }
  if (start.elem === "outline") element.outline = true;
  return element;
}

/** A table's cells, wherever they were nested, gathered into rows. */
export function rowsOf(children: readonly PagedPart[]): PagedPart[] {
  const cells: Building[] = [];
  const collect = (parts: readonly PagedPart[]): void => {
    for (const part of parts) {
      if (!isElement(part)) continue;
      if (part.role === "TD") cells.push(part as Building);
      else collect(part.children);
    }
  };
  collect(children);
  const rows = new Map<number, Map<number, Building>>();
  cells.forEach((cell, index) => {
    const { x = index, y = index } = cell;
    delete cell.x;
    delete cell.y;
    const row = rows.get(y) ?? new Map<number, Building>();
    rows.set(y, row);
    // A header is laid out again on each page the table runs onto
    if (!row.has(x)) row.set(x, cell);
  });
  const inOrder = <T>(items: ReadonlyMap<number, T>): [number, T][] =>
    [...items].sort(([a], [b]) => a - b);
  return inOrder(rows).map(([, row]) => ({
    role: "TR",
    children: inOrder(row).map(([, cell]) => cell),
  }));
}

/** A run in the form of the record of printed text. */
export const pieceOf = ({
  looks,
  size,
  text,
  page,
  x,
  y,
}: PagedRun): PrintedText => ({
  k: "t",
  s: text,
  z: size,
  page,
  x,
  y,
  ...looks,
});

/** The text runs of an element, in the order of the structure tree. */
export function textOf(element: PagedElement): PagedRun[] {
  return element.children.flatMap((part) =>
    isElement(part) ? textOf(part) : [part],
  );
}
