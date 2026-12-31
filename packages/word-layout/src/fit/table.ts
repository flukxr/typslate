/** The paragraphs of a table, each cell a text of its own. */
import type { Block, Paragraph } from "../model/document.ts";
import { twips, withChange, type ParagraphChange } from "./properties.js";
import { tokensOf } from "./text.js";
import { areaOf, type View } from "./view.js";
import { commonWords, normal } from "./words.js";

const TAG = /<(\/?)w:(p|tbl|tr|tc)(?=[\s/>])[^>]*?(\/?)>/g;

interface Element {
  readonly name: string;
  readonly start: number;
  end: number;
  readonly children: Element[];
  /** The paragraph as laid out, where it is one the model has. */
  laidOut?: Paragraph;
}

/** The table's rows, cells and what they hold; a frame is not looked into. */
function readTable(xml: string): Element | undefined {
  const root: Element = { name: "", start: 0, end: xml.length, children: [] };
  const open = [root];
  let framed = 0;
  for (const tag of xml.matchAll(TAG)) {
    const [whole, closing, name, empty] = tag;
    const end = tag.index + whole.length;
    const top = open.at(-1)!;
    if (top.name === "p" && (name !== "p" || !closing || framed > 0)) {
      if (name === "p" && !empty) framed += closing ? -1 : 1;
      continue;
    }
    if (closing) {
      top.end = end;
      open.pop();
      continue;
    }
    const element = { name: name!, start: tag.index, end, children: [] };
    top.children.push(element);
    if (!empty) open.push(element);
  }
  return root.children[0];
}

/** Gives each paragraph of the XML the one the model laid out for it. */
function pair(element: Element, block: Block | undefined, out: Element[]) {
  if (element.name === "p") {
    if (block?.type === "paragraph") element.laidOut = block;
    out.push(element);
  } else if (element.name === "tbl") {
    const rows = block?.type === "table" ? block.rows : [];
    element.children.forEach((row, y) =>
      row.children.forEach((cell, x) =>
        cell.children.forEach((child, index) =>
          pair(child, rows[y]?.cells[x]?.blocks[index], out),
        ),
      ),
    );
  }
}

/** The first line of each paragraph, found by its words. */
function firstLines(
  xml: string,
  paragraphs: readonly Element[],
  view: View,
  lines: readonly number[],
): Map<Element, number> {
  const own = paragraphs.flatMap((paragraph) =>
    tokensOf(xml.slice(paragraph.start, paragraph.end)).map(({ text }) => ({
      text,
      paragraph,
    })),
  );
  const laid = lines.flatMap((line) =>
    view.lines[line]!.text.split(/\s+/).flatMap((word) => {
      const text = normal(word);
      return text ? [{ text, line }] : [];
    }),
  );
  const first = new Map<Element, number>();
  for (const [a, b] of commonWords(
    own.map(({ text }) => text),
    laid.map(({ text }) => text),
  )) {
    const { paragraph } = own[a]!;
    const { line } = laid[b]!;
    first.set(paragraph, Math.min(first.get(paragraph) ?? Infinity, line));
  }
  return first;
}

export interface TableFit {
  /** The table changed, or undefined where nothing was to change. */
  readonly change?: (xml: string) => string;
  /** How far what follows moves, in points. */
  readonly shift: number;
}

/**
 * Moves the text of the table's cells to where Typst has it. `shift` is how
 * far the changes above move the table, on the page `area` it starts on.
 */
export function fitTable(
  view: View,
  index: number,
  area: number,
  shift: number,
): TableFit {
  const { start, end } = view.spans[index]!;
  const xml = view.xml.slice(start, end);
  const table = readTable(xml);
  if (!table) return { shift };
  const paragraphs: Element[] = [];
  pair(table, view.blocks[index], paragraphs);
  const lineOf = firstLines(
    xml,
    paragraphs,
    view,
    view.linesOf.get(index) ?? [],
  );
  const changes = new Map<Element, ParagraphChange>();
  let changed = false;
  const change = (element: Element) => {
    const own = changes.get(element) ?? {};
    changes.set(element, own);
    return own;
  };
  const spaceOf = (element: Element, side: "before" | "after") =>
    changes.get(element)?.[side] ?? element.laidOut?.props[side] ?? 0;

  const need = (element: Element, moved: number): number => {
    const line = lineOf.get(element);
    if (line === undefined || !element.laidOut) return 0;
    const goal = view.goals[line];
    const laid = view.lines[line]!;
    if (!goal || areaOf(laid, view) !== area || areaOf(goal, view) !== area)
      return 0;
    const off = goal.baseline - (laid.baseline + moved);
    return Math.abs(off) > 0.4 && Math.abs(off) < 500 ? off : 0;
  };
  /** Moves a paragraph up by taking space above it; returns how far. */
  const raise = (element: Element, last: Element | undefined, by: number) => {
    let left = twips(by);
    const all = left;
    const take = (from: Element, side: "before" | "after") => {
      const space = spaceOf(from, side);
      const taken = Math.min(left, space);
      if (taken <= 0) return;
      change(from)[side] = space - taken;
      left -= taken;
    };
    take(element, "before");
    if (last?.laidOut) take(last, "after");
    return (all - left) / 20;
  };
  /** The shift at the end of these elements, one under the other. */
  const flow = (elements: readonly Element[], moved: number): number => {
    let last: Element | undefined;
    for (const element of elements) {
      if (element.name === "tbl") {
        // The highest cell of a row moves the next one
        for (const { children } of element.children)
          if (children.length > 0)
            moved = Math.max(
              ...children.map((cell) => flow(cell.children, moved)),
            );
        last = undefined;
        continue;
      }
      if (element.name !== "p") continue;
      const off = need(element, moved);
      if (off > 0) {
        change(element).before = spaceOf(element, "before") + twips(off);
        moved += off;
        changed = true;
      } else if (off < 0) {
        const raised = raise(element, last, -off);
        moved -= raised;
        if (raised > 0) changed = true;
      }
      last = element;
    }
    return moved;
  };
  const moved = flow([table], shift);
  if (!changed) return { shift };
  return {
    shift: moved,
    change: (source) => {
      let out = "";
      let at = 0;
      for (const element of paragraphs) {
        const own = changes.get(element);
        if (!own) continue;
        out +=
          source.slice(at, element.start) +
          withChange(source.slice(element.start, element.end), own);
        at = element.end;
      }
      return out + source.slice(at);
    },
  };
}
