/** What `context` and `layout` laid out, read from the layout. */
import type { Block } from "../../ir/types.js";
import type { RawNode } from "../raw.js";
import { blocksFromPart, type Reading, type Scope } from "../from-paged.js";
import { formulaOf } from "../formulas.js";
import { joinRuns } from "../paged/lines.js";
import {
  isElement,
  pieceOf,
  textOf,
  type PagedElement,
  type PagedRun,
} from "../paged/tree.js";
import type { PrintedLine, ReadState } from "../state.js";
import { readImage } from "./figures.js";
import { sameEdge } from "./placing.js";
import { pageAt } from "./pages.js";
import { readCode } from "./simple.js";
import { BlockStream } from "./stream.js";

/** Roles of elements the plain text of a `context` block would lose. */
const STRUCTURED = /^(?:H[1-6]|L|Figure|Table|Terms|Code|Picture|TOC)$/;

/** Whether a `context` block laid out more than text in a line. */
export function isStructured(state: ReadState, node: RawNode): boolean {
  const element = state.drawn.get(node);
  if (!element) return false;
  const paragraphs = element.children.filter(
    (part) => isElement(part) && part.role === "P",
  );
  return paragraphs.length > 0 || holdsStructure(element);
}

const holdsStructure = ({ children }: PagedElement): boolean =>
  children.some(
    (part) =>
      isElement(part) &&
      (STRUCTURED.test(part.role) ||
        (part.role === "Formula" && part.node?.fields.block === true) ||
        holdsStructure(part)),
  );

/** How the layout is read where it holds what the content tree does not. */
export const readingOf = (state: ReadState): Reading => ({
  block: (node, number) => {
    const out = new BlockStream(state);
    if (node.kind === "image") readImage(out, node);
    else if (node.kind === "raw") readCode(out, node);
    else {
      if (number) state.equations.take((item) => item.number === number);
      out.blocks.push({
        type: "math-block",
        math: formulaOf(state, node, true),
        ...(number ? { number } : {}),
      });
    }
    return out.blocks[0];
  },
  math: (node) => formulaOf(state, node, true),
  look: (run) => (state.plain ? undefined : state.lookOf(pieceOf(run))),
});

/** A `context` or `layout` block the layout tells all of. */
export function readDrawn(out: BlockStream, node: RawNode): void {
  const { state, blocks } = out;
  const element = state.drawn.get(node)!;
  passPrinted(state, element);
  const area = areaOf(state, element);
  for (const { block, first, last } of blocksFromPart(
    element,
    readingOf(state),
    area,
  )) {
    const from = first && lineOf(state, first);
    const to = last && lineOf(state, last);
    if (to && !state.extents.has(block))
      state.extents.set(block, {
        ...(from ? { first: from, size: first.size } : {}),
        last: to,
      });
    blocks.push(block);
    if (holdsTable(block))
      state.journal?.approximated(
        "read-from-layout",
        `a table ${node.kind} lays out is kept without the widths, the ` +
          "alignment and the fill of its cells",
        { element: node.kind, sample: joinRuns(textOf(element)) },
      );
  }
}

const holdsTable = (block: Block): boolean =>
  block.type === "table" ||
  (block.type === "figure" && block.body.some(holdsTable)) ||
  (block.type === "list" && block.items.some((item) => item.some(holdsTable)));

/** A `layout` block nothing but the printed text tells of. */
export function readLayout(out: BlockStream, node: RawNode): void {
  out.append(node);
  out.flush();
}

/**
 * Passes over what was printed of the lists and figures in an element, so
 * that it is not taken for those of the tree after it.
 */
function passPrinted(state: ReadState, element: PagedElement): void {
  for (const part of element.children) {
    if (!isElement(part) || part.outline) continue;
    if (part.role === "Figure")
      state.figures.take(({ kind }) => kind === part.node?.fields.kind);
    if (part.role === "L") {
      const labels = part.children
        .filter(isElement)
        .flatMap(({ children }) =>
          children.filter(isElement).filter(({ role }) => role === "Lbl"),
        )
        .map((label) => joinRuns(textOf(label), true));
      const { length } = labels;
      const ordered = state.enums.take(
        ({ markers }) => markers.join("\n") === labels.join("\n"),
      );
      if (!ordered)
        state.bullets.take(
          ({ marker, items }) => items === length && marker === labels[0],
        );
      state.lists.take(
        (list) => list.ordered === !!ordered && list.items === length,
      );
    }
    passPrinted(state, part);
  }
}

/** The line of the page a run of text is on. */
const lineOf = (state: ReadState, run: PagedRun): PrintedLine | undefined =>
  (state.lines.get(run.page) ?? []).find(
    ({ baseline, left, right }) =>
      Math.abs(baseline - run.y) < 0.5 &&
      (left === undefined || run.x >= left - 0.5) &&
      (right === undefined || run.x <= right + 0.5),
  );

/** The text area of most pages. */
export const textAreaOf = ({
  page,
}: ReadState): Pick<Scope, "left" | "right"> | undefined =>
  page && {
    left: page.margin.left,
    right: page.width - page.margin.right,
  };

/** The column of an element's text where that begins a line of its own. */
export function linesOf(
  state: ReadState,
  element: PagedElement,
): Pick<Scope, "left" | "right"> | undefined {
  const [first] = textOf(element);
  const area = areaOf(state, element);
  const start = first && lineOf(state, first)?.left;
  if (!area || start === undefined || first!.x > start + 1) return undefined;
  const { within } = state;
  return within === undefined
    ? area
    : { ...area, right: Math.min(area.right, area.left + within) };
}

/** The column an element's text starts in, from edge to edge. */
function areaOf(
  state: ReadState,
  element: PagedElement,
): Pick<Scope, "left" | "right"> | undefined {
  const [first] = textOf(element);
  const line = first && lineOf(state, first);
  const page = first && pageAt(state, first.page);
  if (!line || !page || state.inCell) return undefined;
  const lines = state.lines.get(first.page) ?? [];
  const beside = lines.filter(({ x }) => x > line.x + 1).map(({ x }) => x);
  if (beside.length === 0)
    return { left: line.x, right: page.width - page.margin.right };
  const next = Math.min(...beside);
  const rights = lines
    .filter((other) => sameEdge(other, line) && (other.right ?? 0) <= next)
    .map(({ right }) => right!);
  return { left: line.x, right: Math.max(...rights) };
}
