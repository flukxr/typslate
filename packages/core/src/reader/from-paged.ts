/**
 * Blocks built from the structure of the document as Typst laid it out, for
 * documents whose content evaluation cannot see: a template that lays the
 * whole body out in a `context` block leaves the content tree empty.
 *
 * The tree gives the kind of each block and its text as printed, with its
 * look; a figure comes out as what it holds and the text of its caption.
 */
import type {
  Block,
  Inline,
  List,
  MathNode,
  Paragraph,
  Table,
  TableCell,
} from "../ir/types.js";
import type { Look } from "./printed/looks.js";
import type { RawNode } from "./raw.js";
import {
  isElement,
  textOf,
  type PagedElement,
  type PagedLayout,
  type PagedPart,
  type PagedRun,
} from "./paged/tree.js";
import { prefixOf } from "./paged/caption-prefix.js";
import { joinRuns, rightOf } from "./paged/lines.js";
import {
  codeOf,
  formulaRun,
  INLINE,
  isInlineFormula,
  paragraphs,
} from "./from-paged/text.js";

/** A block with the first and last text it printed, to place it by. */
export interface Laid {
  readonly block: Block;
  readonly first?: PagedRun;
  readonly last?: PagedRun;
}

/** What the reader makes of what the layout holds as the content tree does. */
export interface Reading {
  /** The block of a picture, of code or of a formula with its number. */
  readonly block: (node: RawNode, number?: string) => Block | undefined;
  readonly math: (node: RawNode) => MathNode;
  /** How text looks, where it is set apart from the body text. */
  readonly look: (run: PagedRun) => Look | undefined;
}

/** Where text is read: its area, leftmost to rightmost, and its footnotes. */
export interface Scope {
  readonly left: number;
  readonly right: number;
  /** Footnotes by the run of text they follow. */
  readonly notes: Map<PagedRun, Inline[]>;
  /** Set where lines may be narrower than the area, as in a part of a page. */
  readonly narrow?: true;
  /** Set for text in a line with other text, whose lines are not its own. */
  readonly inline?: true;
  readonly reading?: Reading | undefined;
}

/**
 * Whether `read`, blocks or nodes of the tree, holds less than half the
 * letters and digits printed outside headers and footers: evaluation missed
 * most of the body. Outlines repeat what the body holds, so their text is
 * not to be in `text`. What a `context` block printed counts as missed when
 * it is a large share of the page's text, as a template that lays the whole
 * body out in one prints: the blocks hold it as plain text, without the
 * structure the layout has. Small blocks inside a structure the tree holds,
 * such as the entries of a CV, are read well enough.
 */
export function readsLess(
  read: readonly Block[] | RawNode,
  text: string,
  contexts: readonly string[] = [],
): boolean {
  const printed = letters(text);
  const large = contexts
    .map(letters)
    .filter((count) => count >= printed * LARGE_CONTEXT);
  const held =
    letters(textsOf(read).join(" ")) - large.reduce((a, b) => a + b, 0);
  return printed > 0 && held < printed / 2;
}

/** The text printed outside headers, footers and outlines. */
export const printedText = (layout: PagedLayout): string =>
  joinRuns(bodyTextOf(layout.root));

/** The runs of an element, without those of the outlines in it. */
function bodyTextOf(element: PagedElement): PagedRun[] {
  return element.children.flatMap((part) =>
    !isElement(part) ? [part] : part.outline ? [] : bodyTextOf(part),
  );
}

/** Share of the page's text a context block must print to count as missed. */
const LARGE_CONTEXT = 0.25;

function letters(text: string): number {
  return text.match(/[\p{L}\p{N}]/gu)?.length ?? 0;
}

/** Every piece of text a value holds, at any depth. */
function textsOf(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(textsOf);
  if (typeof value !== "object" || value === null) return [];
  return Object.entries(value).flatMap(([key, item]) =>
    typeof item === "string" ? (key === "text" ? [item] : []) : textsOf(item),
  );
}

export function blocksFromPaged(
  layout: PagedLayout,
  reading?: Reading,
  /** The text area of the pages, where it is known. */
  area?: Pick<Scope, "left" | "right">,
): Block[] {
  const { root } = layout;
  const scope = { ...scopeOf(textOf(root)), ...area, reading };
  return placed(blocksOf(root, scope));
}

/** The blocks of a part of the document, in an area of the page if known. */
export function blocksFromPart(
  part: PagedElement,
  reading: Reading,
  area?: Pick<Scope, "left" | "right">,
): Laid[] {
  const scope = { ...scopeOf(textOf(part)), ...area };
  return blocksOf(part, { ...scope, narrow: true, reading });
}

/**
 * The text of a part of the document that stands in a line with other text,
 * with the spaces at its edges. The lines are its own where their `area` is
 * given: a break in them that Typst was told to make is kept.
 */
export function inlinesFromPart(
  part: PagedElement,
  reading: Reading,
  area?: Pick<Scope, "left" | "right">,
): Inline[] {
  const runs = textOf(part);
  const scope: Scope = {
    ...scopeOf(runs),
    reading,
    ...(area ? { ...area, narrow: true } : { inline: true }),
  };
  const content = containerOf(part, scope, false).flatMap(({ block }) =>
    block.type === "paragraph" ? block.content : [],
  );
  const space: Inline[] = [{ type: "text", text: " " }];
  return [
    ...(/^\s/u.test(runs[0]?.text ?? "") ? space : []),
    ...content,
    ...(/\s$/u.test(runs.at(-1)?.text ?? "") ? space : []),
  ];
}

function scopeOf(
  runs: readonly PagedRun[],
  notes: Map<PagedRun, Inline[]> = new Map(),
): Scope {
  let left = Infinity;
  let right = -Infinity;
  for (const run of runs) {
    left = Math.min(left, run.x);
    right = Math.max(right, rightOf(run));
  }
  return { left, right, notes };
}

const HEADING = /^H([1-6])$/;

/** The number of a formula, as it is printed beside it. */
const NUMBER = /^\([\p{L}\p{N}.–-]{1,9}\)$/u;

function blocksOf(element: PagedElement, scope: Scope): Laid[] {
  const runs = textOf(element);
  const heading = HEADING.exec(element.role);
  if (heading) {
    const line = inlineRuns(element, scope);
    const content = plainWithNotes(line, scope);
    return content.length > 0
      ? [laid({ type: "heading", level: Number(heading[1]), content }, line)]
      : [];
  }
  switch (element.role) {
    case "P":
    case "Caption":
    case "BibEntry":
    case "Note":
    case "TOCI":
    case "Lbl":
      return containerOf(element, scope, false);
    case "Figure":
      return scope.reading
        ? figureOf(element, scope)
        : containerOf(element, scope);
    case "Code": {
      const block = element.node && scope.reading?.block(element.node);
      if (block) return [laid(block, runs)];
      const text = codeOf(runs);
      return text.trim() ? [laid({ type: "code-block", text }, runs)] : [];
    }
    case "Picture": {
      const block = element.node && scope.reading?.block(element.node);
      return block ? [{ block }] : [];
    }
    case "Formula": {
      const text = joinRuns(runs);
      const number = NUMBER.exec(runs.at(-1)?.text.trim() ?? "")?.[0];
      const block = element.node && scope.reading?.block(element.node, number);
      if (block) return [laid(block, runs)];
      return text
        ? [laid({ type: "unsupported", kind: "equation", text }, runs)]
        : [];
    }
    case "TOC": {
      // Typst prints the title as a heading above the entries
      const title = element.children.find(
        (part) => isElement(part) && HEADING.test(part.role),
      );
      const text = title && isElement(title) ? joinRuns(textOf(title)) : "";
      return [
        {
          block: {
            type: "outline",
            ...(text ? { title: [{ type: "text", text }] } : {}),
          },
        },
      ];
    }
    case "L":
      return listOf(element, scope);
    case "Table":
      return tableOf(element, scope);
    default:
      return containerOf(element, scope);
  }
}

/**
 * Blocks inside an element of no kind of its own, such as `Div`: its own text
 * comes out as paragraphs, split where a wide gap or a page break parts it.
 */
function containerOf(
  element: PagedElement,
  scope: Scope,
  split = true,
): Laid[] {
  const out: Laid[] = [];
  let loose: PagedRun[] = [];
  const flush = (): void => {
    out.push(...paragraphs(loose, scope, split));
    loose = [];
  };
  const parts = element.children;
  for (let index = 0; index < parts.length; index++) {
    const taken = addInline(loose, parts, index, scope);
    index += Math.max(0, taken - 1);
    const part = parts[index]!;
    if (taken > 0 || !isElement(part)) continue;
    // In a block of text every element is part of the text, but for a picture
    if (scope.reading && part.role === "Picture") {
      flush();
      out.push(...blocksOf(part, scope));
    } else if (!split || INLINE.has(part.role) || part.role === "Lbl")
      loose.push(...inlineRuns(part, scope));
    else {
      flush();
      out.push(...blocksOf(part, scope));
    }
  }
  flush();
  return out;
}

/**
 * Adds a part of an element to a line where it is one in any: text, a formula
 * as one run, a footnote. Tells how many of the parts that took.
 */
function addInline(
  line: PagedRun[],
  parts: readonly PagedPart[],
  index: number,
  scope: Scope,
): number {
  const part = parts[index]!;
  const next = parts[index + 1];
  if (!isElement(part)) line.push(part);
  else if (part.role === "Note") footnote(line, part, [], scope);
  else if (
    part.role === "Lbl" &&
    next &&
    isElement(next) &&
    next.role === "Note"
  ) {
    footnote(line, next, textOf(part), scope);
    return 2;
  } else if (scope.reading && isInlineFormula(part))
    line.push(formulaRun(part, line.at(-1)));
  else return 0;
  return 1;
}

/** The text in an element of a line, each formula of it as one run. */
function inlineRuns(element: PagedElement, scope: Scope): PagedRun[] {
  const out: PagedRun[] = [];
  const add = ({ children }: PagedElement): void => {
    for (let index = 0; index < children.length;) {
      const taken = addInline(out, children, index, scope);
      const part = children[index]!;
      if (taken === 0 && isElement(part)) add(part);
      index += Math.max(1, taken);
    }
  };
  add(element);
  return out;
}

/** The text of runs without their look, and the footnotes in it. */
function plainWithNotes(runs: readonly PagedRun[], scope: Scope): Inline[] {
  const text = joinRuns(runs);
  const out: Inline[] = [];
  let from = 0;
  const upTo = (to: number): void => {
    if (to > from) out.push({ type: "text", text: text.slice(from, to) });
    from = Math.max(from, to);
  };
  runs.forEach((run, index) => {
    const notes = scope.notes.get(run);
    if (!notes) return;
    upTo(joinRuns(runs.slice(0, index + 1)).length);
    out.push(...notes);
  });
  upTo(text.length);
  return out;
}

/**
 * A footnote, kept on the text it follows. Typst tags its mark in the text
 * as `Lbl` and its entry at the foot of the page as `Note`, the entry's own
 * mark first; writers number footnotes themselves, so both marks go.
 */
function footnote(
  loose: PagedRun[],
  note: PagedElement,
  mark: readonly PagedRun[],
  scope: Scope,
): void {
  const [head, ...rest] = note.children;
  const marked =
    head !== undefined &&
    isElement(head) &&
    (mark.length > 0
      ? joinRuns(textOf(head)) === joinRuns(mark)
      : joinRuns(textOf(head)).length <= 3);
  const own = { role: "Div", children: marked ? rest : note.children };
  const runs = textOf(own);
  const text = joinRuns(runs);
  if (!text) return;
  // One that nothing is in front of stands on a run of no text
  if (loose.length === 0)
    loose.push({ ...(mark[0] ?? runs[0]!), text: "", width: 0 });
  const after = loose.at(-1)!;
  const notes = scope.notes.get(after) ?? [];
  const content: Inline[] = scope.reading
    ? inlinesFromPart(own, scope.reading)
    : [{ type: "text", text }];
  notes.push({ type: "footnote", content });
  scope.notes.set(after, notes);
}

/** A figure: what it holds, and its caption with the number apart. */
function figureOf(element: PagedElement, scope: Scope): Laid[] {
  const isCaption = (part: PagedPart): part is PagedElement =>
    isElement(part) && part.role === "Caption";
  const caption = element.children.find(isCaption);
  const kind = element.node?.fields.kind;
  if (!caption || typeof kind !== "string") return containerOf(element, scope);
  const rest = element.children.filter((part) => part !== caption);
  const body = placed(containerOf({ ...element, children: rest }, scope));
  const { prefix, content, align } = captionOf(caption, scope);
  const { position } = caption.node?.fields ?? {};
  const figure: Block = {
    type: "figure",
    body,
    ...(content.length > 0 ? { caption: content } : {}),
    ...(prefix ? { captionPrefix: prefix } : {}),
    ...(position === "top" || position === "bottom"
      ? { captionPosition: position }
      : {}),
    ...(align ? { captionAlign: align } : {}),
    kind,
  };
  return [laid(figure, textOf(element))];
}

/** A caption without what Typst prints in front of it, such as its number. */
function captionOf(
  caption: PagedElement,
  scope: Scope,
): Pick<Paragraph, "content" | "align"> & { readonly prefix?: string } {
  const runs = inlineRuns(caption, scope);
  const read = (
    runs: readonly PagedRun[],
  ): Pick<Paragraph, "content" | "align"> =>
    paragraphs(runs, { ...scope, narrow: true }, false).flatMap(({ block }) =>
      block.type === "paragraph" ? [block] : [],
    )[0] ?? { content: [] };
  const { align } = read(runs);
  const text = runs.map((run) => run.text).join("");
  const end = prefixOf(caption, text);
  return {
    ...(end > 0 ? { prefix: text.slice(0, end).replace(/\s+/gu, " ") } : {}),
    content: read(runsAfter(runs, end, scope)).content,
    ...(align ? { align } : {}),
  };
}

/** The runs without the first `count` characters of their text. */
function runsAfter(
  runs: readonly PagedRun[],
  count: number,
  { notes }: Scope,
): PagedRun[] {
  let left = count;
  return runs.flatMap((run) => {
    const cut = Math.min(left, run.text.length);
    left -= cut;
    if (cut === 0) return [run];
    if (cut === run.text.length) return [];
    const share = (run.width * cut) / run.text.length;
    const rest = {
      ...run,
      text: run.text.slice(cut),
      x: run.x + share,
      width: run.width - share,
    };
    const own = notes.get(run);
    if (own) notes.set(rest, own);
    return [rest];
  });
}

function listOf(element: PagedElement, scope: Scope): Laid[] {
  const items: Laid[][] = [];
  const labels: string[] = [];
  for (const part of element.children) {
    if (!isElement(part) || part.role !== "LI") continue;
    const item: Laid[] = [];
    for (const child of part.children) {
      if (!isElement(child)) item.push(...paragraphs([child], scope, false));
      else if (child.role === "Lbl") labels.push(joinRuns(textOf(child)));
      else if (child.role === "LBody") item.push(...containerOf(child, scope));
      else item.push(...blocksOf(child, scope));
    }
    if (labels.length < items.length + 1) labels.push("");
    items.push(item);
  }
  if (items.length === 0) return containerOf(element, scope);
  // Each item's first block is placed after the item before it
  const blocks = placed(items.flat());
  let start = 0;
  const ordered = labels.some((label) => /[\p{L}\p{N}]/u.test(label));
  const bullet = labels[0];
  const list: List = {
    type: "list",
    ordered,
    ...(ordered ? { markers: labels } : {}),
    ...(!ordered && bullet && labels.every((label) => label === bullet)
      ? { marker: bullet }
      : {}),
    items: items.map((item) => blocks.slice(start, (start += item.length))),
  };
  return [laid(list, textOf(element))];
}

function tableOf(element: PagedElement, scope: Scope): Laid[] {
  const rows: TableCell[][] = [];
  const collect = (part: PagedElement): void => {
    for (const child of part.children) {
      if (!isElement(child)) continue;
      if (child.role === "TR") rows.push(cellsOf(child, scope));
      else if (["THead", "TBody", "TFoot"].includes(child.role)) collect(child);
    }
  };
  collect(element);
  if (rows.length === 0) return containerOf(element, scope);
  const columns = Math.max(
    ...rows.map((row) =>
      row.reduce((sum, cell) => sum + (cell.colspan ?? 1), 0),
    ),
  );
  const table: Table = { type: "table", columns, rows };
  return [laid(table, textOf(element))];
}

/** Cells, each read within the area its own text takes. */
function cellsOf(row: PagedElement, scope: Scope): TableCell[] {
  return row.children.filter(isElement).map((cell) => ({
    content: placed(
      containerOf(cell, {
        ...scopeOf(textOf(cell), scope.notes),
        reading: scope.reading,
      }),
    ),
    ...(cell.colSpan ? { colspan: cell.colSpan } : {}),
    ...(cell.rowSpan ? { rowspan: cell.rowSpan } : {}),
  }));
}

export function laid(block: Block, runs: readonly PagedRun[]): Laid {
  const first = runs[0];
  const last = runs.at(-1);
  return {
    block,
    ...(first ? { first } : {}),
    ...(last ? { last } : {}),
  };
}

/**
 * The blocks with the gap from the last baseline of the block before to their
 * first, where both printed text on the same page.
 */
function placed(entries: readonly Laid[]): Block[] {
  return entries.map((entry, index) => {
    const before = entries[index - 1]?.last;
    const first = entry.first;
    if (!before || !first || before.page !== first.page) return entry.block;
    const gap = Math.round((first.y - before.y) * 100) / 100;
    return gap > 0 ? { ...entry.block, gapBefore: gap } : entry.block;
  });
}
