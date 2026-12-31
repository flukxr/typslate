/**
 * A document fitted to the pages Typst printed: the model of Word's layout
 * says where Word would put each line, and the document is changed until
 * that is where Typst has it. The text stays as it is.
 */
import type { DocumentLayout } from "@typslate/core";
import type { Library } from "../model/index.ts";
import { withTypstGaps } from "./gaps.js";
import { withTypstLines } from "./lines.js";
import {
  findColumns,
  withColumns,
  withMargins,
  withPageSize,
  withPitch,
} from "./page.js";
import { Viewer, type View } from "./view.js";

export type { View } from "./view.js";

/** Less than this gained is not worth a change to the document. */
const LEAST_GAIN = 0.002;

/** With fewer of Typst's words in it, a document is another one. */
const LEAST_MATCHED = 0.5;

export interface Fitted {
  readonly view: View;
  /** How alike the pages were, and are; see `View.likeness`. */
  readonly before: number;
  readonly after: number;
}

/** Undefined where the document is not the one laid out. */
export function fitPages(
  parts: Readonly<Record<string, string>>,
  pages: DocumentLayout["pages"],
  fonts: Library,
  hyphenate: (word: string, language: string) => number[],
): Fitted | undefined {
  if (pages.length === 0) return undefined;
  const columns = findColumns(pages);
  const viewer = new Viewer(parts, pages, fonts, hyphenate, columns);
  const start = viewer.look(parts["word/document.xml"]!);
  if (start.matched < LEAST_MATCHED) return undefined;

  let view = start;
  const sized = withPageSize(view.xml, pages);
  if (sized !== view.xml) view = viewer.look(sized);
  if (columns && !view.twoColumns) {
    viewer.forget();
    view = viewer.look(withColumns(view, columns));
  }
  view = viewer.look(withMargins(view, pages[0]!.height));
  view = withTypstLines(viewer, view);

  // Lines as far apart as Typst's make most documents more alike, but not
  // those whose paragraphs mix sizes
  const candidates = [
    withTypstGaps(viewer, viewer.look(withPitch(view))),
    withTypstGaps(viewer, view),
  ];
  let best = start;
  for (const candidate of candidates)
    if (candidate.likeness > best.likeness + LEAST_GAIN) best = candidate;
  return { view: best, before: start.likeness, after: best.likeness };
}
