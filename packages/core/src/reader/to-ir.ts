import { IR_VERSION, type Furniture, type IrDocument } from "../ir/types.js";
import type { Journal } from "../diagnostics.js";
import type { Probe, RawDocument, RawNode } from "./raw.js";
import { blocksFromPaged, printedText, readsLess } from "./from-paged.js";
import { drawnBy } from "./from-paged/drawn.js";
import { readingOf, textAreaOf } from "./blocks/drawn.js";
import { printedOf } from "./printed.js";
import { contentsOf, outlineStylesOf } from "./contents.js";
import { keyOf, type PrintedHeadingStyle } from "./heading-layout.js";
import { stylesOf } from "./style.js";
import { blocksOf } from "./blocks/blocks.js";
import {
  withPrintedHeadings,
  withoutLevelStyles,
} from "./blocks/heading-styles.js";
import { linesByPage } from "./blocks/lines.js";
import {
  withoutEmptyPages,
  withPageStarts,
  withPageStyles,
  withBarePages,
  withTops,
} from "./blocks/pages.js";
import { isNode, labelName, wholeText } from "./nodes.js";
import { enumMarkers, pageHeadings, readProbes } from "./probes.js";
import { withQuotes } from "./quotes.js";
import { Queue, matching, type ReadState } from "./state.js";

/** Size of text in points, unless the document sets it. */
const TYPST_SIZE = 11;

/**
 * Converts the raw Typst tree into the typslate IR, noting in `journal`
 * what it could not carry over.
 */
export function toIr(raw: RawDocument, journal?: Journal): IrDocument {
  const probes = raw.probes ?? [];
  const { style, headings } = stylesOf(probes, wholeText);
  const size = style?.body?.size ?? TYPST_SIZE;
  const root = withQuotes(raw.root, probes, size, journal);
  const printed = printedOf(
    root,
    raw.texts ?? [],
    style,
    raw.textsLaidOut === true,
    {
      replaced: replacedIn(root, headings),
      untold: untoldIn(root, probes),
      unseen: unseenIn(probes, raw.textsLaidOut === true),
    },
    enumMarkers(probes),
    pageHeadings(probes),
  );
  const contents = contentsOf(probes, headings, printed);
  const state: ReadState = {
    ...readProbes(probes),
    body: style?.body,
    page: style?.page,
    contents,
    titleCapitals: new Queue(
      contents.titles.map((capitals) =>
        capitals && contents.writtenCapitals.has(1) ? { capitals } : {},
      ),
    ),
    headingStyles: new Queue(headings),
    levelStyles: style?.headings ?? [],
    ...drawnBy(printed, raw.layout?.drawn ?? []),
    lookOf: printed.lookOf,
    looks: printed.looks,
    parts: printed.parts,
    quotes: printed.quotes,
    spacings: printed.spacings,
    pitches: printed.pitches,
    positions: printed.positions,
    prefixes: printed.prefixes,
    labels: printed.labels,
    capHeight:
      style?.body?.lineHeight !== undefined && style.body.size
        ? style.body.lineHeight / style.body.size
        : undefined,
    lines: linesByPage(printed.lines),
    extents: new WeakMap(),
    headingPlaces: new WeakMap(),
    headingLooks: [],
    weakBreaks: new WeakSet(),
    gridsTaken: new Set(),
    pictures: raw.pictures ?? new Map(),
    journal,
  };
  const pages = withoutEmptyPages(
    withPageStarts(state, blocksOf(state, root)),
    state.weakBreaks,
  );
  const setUp = withPageStyles(
    state,
    withBarePages(state, pages, printed.bare),
  );
  const read = withTops(state, setUp.blocks);
  // The first page's own header and footer, none, are then those of the
  // pages before the break
  const furnished = read.some(
    (block) => block.type === "page-break" && block.startsFurniture,
  );
  const withHeadings = withPrintedHeadings(style, state.headingLooks);
  const outline = outlineStylesOf(
    contents.main,
    headings,
    withHeadings,
    contents.writtenCapitals,
  );
  const printedStyle =
    withHeadings && outline ? { ...withHeadings, outline } : withHeadings;
  const evaluated =
    withHeadings === style ? read : withoutLevelStyles(read, printedStyle);
  // Without the layout the plain text of a context block is all there is.
  // Elements of the tree that lose their text are noted where they are read
  const missed = raw.layout
    ? readsLess(
        evaluated,
        printedText(raw.layout),
        [...printed.contexts]
          .filter(([node]) => !state.drawn.has(node))
          .map(([, { text }]) => text),
      )
    : [...printed.contexts.keys()].some(({ kind }) => kind === "context") &&
      readsLess(evaluated, printed.text) &&
      readsLess(root, printed.text);
  const fromLayout = raw.layout !== undefined && missed;
  if (missed && !fromLayout)
    journal?.lost(
      "body-not-read",
      "Most of the body was laid out in a context block, where evaluation " +
        "does not reach it: only the layout adapter reads it",
    );
  if (fromLayout)
    journal?.approximated(
      "read-from-layout",
      "Most of the body was laid out where evaluation does not reach it, so " +
        "it was read from the layout as paragraphs: figures, lists and " +
        "tables in it lose their structure",
    );
  const blocks = fromLayout
    ? blocksFromPaged(raw.layout!, readingOf(state), textAreaOf(state))
    : evaluated;
  for (const element of ["header", "footer"] as const)
    for (const sample of printed.others[element])
      journal?.approximated(
        "page-furniture",
        `the page ${element} changes from page to page: all pages get the ` +
          "one most of them have",
        { element, sample },
      );
  if (printed.recounted)
    journal?.approximated(
      "page-numbers",
      "The document sets its page counter: the DOCX counts the pages from " +
        "the first one",
    );
  const rest = ({ first, ...furniture }: Furniture): Furniture =>
    first === undefined || (furnished && !fromLayout)
      ? furniture
      : { ...furniture, first };
  return {
    version: IR_VERSION,
    blocks,
    meta: { typstVersion: raw.typstVersion, sourcePath: raw.sourcePath },
    ...(printedStyle
      ? {
          style: {
            ...printedStyle,
            ...(setUp.first && !fromLayout ? { firstPage: setUp.first } : {}),
            ...(state.plainLinks ? { plainLinks: true as const } : {}),
          },
        }
      : {}),
    ...(printed.header ? { header: rest(printed.header) } : {}),
    ...(printed.footer ? { footer: rest(printed.footer) } : {}),
  };
}

/**
 * The references whose text no probe told: a show rule of the document
 * prints them itself, as a template that writes `table 1.2` does. The rule
 * may leave out some of them, such as those in footnotes, so all to one
 * target count where fewer are told than there are.
 */
function untoldIn(
  root: RawNode,
  probes: readonly Probe[],
): (node: RawNode) => boolean {
  const left = new Map<string, number>();
  const count = (target: unknown, by: number) => {
    const name = labelName(target) ?? String(target);
    left.set(name, (left.get(name) ?? 0) + by);
  };
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) return value.forEach(visit);
    if (!isNode(value)) return;
    if (value.kind === "ref") count(value.fields.target, 1);
    visit(Object.values(value.fields));
  };
  visit(root);
  for (const { k, target } of probes)
    if (k === "ref" && typeof target === "string") count(target, -1);
  return ({ fields }) => {
    const target = labelName(fields.target);
    return target !== undefined && left.get(target)! > 0;
  };
}

/** Elements the probes tell the text of apart from the rest of the page. */
const APART = new Set(["outline", "bibliography"]);

/**
 * The elements whose text, with the title of them, is left out of what was
 * printed. What a show rule prints in place of one is text as any other.
 */
function unseenIn(
  probes: readonly Probe[],
  laidOut: boolean,
): (node: RawNode) => boolean {
  const told = new Set(probes.map(({ k }) => k));
  return ({ kind }) => !laidOut && APART.has(kind) && told.has(kind);
}

/**
 * The headings of the tree a show rule printed as something else: their
 * text is not looked for on the page.
 */
function replacedIn(
  root: RawNode,
  headings: readonly PrintedHeadingStyle[],
): (node: RawNode) => boolean {
  const replaced = new Set<RawNode>();
  if (!headings.some((heading) => heading.instead)) return () => false;
  const queue = new Queue(headings);
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) return value.forEach(visit);
    if (!isNode(value)) return;
    if (value.kind === "heading") {
      const key = keyOf(wholeText(value.fields.body));
      const heading = queue.take(
        matching(labelName(value.label), (item) => keyOf(item.text) === key),
      );
      if (heading?.instead) replaced.add(value);
      return;
    }
    Object.values(value.fields).forEach(visit);
  };
  visit(root);
  return (node) => replaced.has(node);
}
