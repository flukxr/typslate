/** The records of the probes, sorted by what they are about. */
import type { PageStyle } from "../ir/types.js";
import type { Probe } from "./raw.js";
import { Captions } from "./captions.js";
import { Formulas } from "./formulas.js";
import { alignOf } from "./layout.js";
import { ALIGNMENTS, colorOf, pageStyleOf } from "./style.js";
import { bibliographyOf } from "./bibliography.js";
import { contentText, isNode, labelName, wholeText } from "./nodes.js";
import { keyOf } from "./heading-layout.js";
import { GAP } from "./inlines/normalize.js";
import type { PagedElement } from "./paged/tree.js";
import type { PageHeading } from "./printed/running-headings.js";
import {
  Queue,
  type Numbered,
  type ParagraphAt,
  type PlacedAt,
  type ReadState,
  type PrintedBullets,
  type PrintedEnum,
  type PrintedCaption,
  type PrintedReference,
  type CellAt,
  type LaidOutGrid,
  type LaidOutImage,
  type LaidOutRaw,
  type LaidOutList,
  type FormattedBibliography,
} from "./state.js";

function numberedOf(value: unknown): Numbered {
  const item = (value ?? {}) as Record<string, unknown>;
  const number = item.number == null ? "" : contentText(item.number);
  return {
    ...(number ? { number } : {}),
    ...(typeof item.label === "string" ? { label: item.label } : {}),
  };
}

/**
 * The numbers of `items` as Typst printed them, beside each numbered item.
 * A numbering that reads its context, such as the chapter an equation is
 * in, prints only there: displayed by the probe after the document, it
 * comes out empty.
 */
function printedNumbers(
  items: readonly unknown[],
  printed: readonly string[],
): Numbered[] {
  const numbered = (item: unknown) =>
    (item as { numbered?: unknown } | null)?.numbered === true;
  if (items.filter(numbered).length !== printed.length)
    return items.map(numberedOf);
  let next = 0;
  return items.map((item) => {
    if (!numbered(item)) return numberedOf(item);
    const number = printed[next++];
    return number ? { ...numberedOf(item), number } : numberedOf(item);
  });
}

function pageOf(value: unknown): { page?: string } {
  const page = (value as { page?: unknown } | null)?.page;
  return typeof page === "string" && page !== "" ? { page } : {};
}

function placeOf(value: unknown): { at?: PlacedAt } {
  const { at, y } = (value ?? {}) as { at?: unknown; y?: unknown };
  return typeof at === "number" && typeof y === "number"
    ? { at: { page: at, baseline: y } }
    : {};
}

export function arrayField(probe: Probe, name: string): readonly unknown[] {
  const value = probe[name];
  return Array.isArray(value) ? value : [];
}

/** Records between `index` and the record closing it, and that record's index. */
function span(
  probes: readonly Probe[],
  index: number,
  close: string,
): { records: readonly Probe[]; end: number } {
  const end = probes.findIndex((other, at) => at > index && other.k === close);
  const stop = end === -1 ? probes.length : end;
  return { records: probes.slice(index + 1, stop), end: stop };
}

/** Text of the records of one kind, such as `rt` or `t`. */
function textOf(records: readonly Probe[], kind: string): string {
  return records
    .filter((record) => record.k === kind && typeof record.s === "string")
    .map((record) => record.s as string)
    .join("");
}

/** What a caption printed, a `GAP` for all between `gap` and `/gap`. */
function captionTextOf(records: readonly Probe[]): string {
  let text = "";
  let inside = 0;
  for (const { k, s } of records) {
    if (k === "gap" && inside++ === 0) text += GAP;
    else if (k === "/gap") inside--;
    else if (k === "ct" && inside === 0 && typeof s === "string") text += s;
  }
  return text;
}

function enqueue(
  map: Map<string, PrintedReference[]>,
  key: unknown,
  printed: PrintedReference,
) {
  if (typeof key !== "string") return;
  const name = labelName(key) ?? key;
  map.set(name, [...(map.get(name) ?? []), printed]);
}

/** Where a paragraph was laid out, from its `par-style` probe. */
function paragraphAt(probe: Probe): ParagraphAt | undefined {
  const at = probe.at as
    { page?: unknown; x?: unknown; y?: unknown } | null | undefined;
  if (
    typeof at?.page !== "number" ||
    typeof at.x !== "number" ||
    typeof at.y !== "number"
  )
    return undefined;
  const align = ALIGNMENTS.find((item) => item === probe.align);
  return {
    page: at.page,
    x: at.x,
    y: at.y,
    ...(typeof probe.indent === "number"
      ? { firstLineIndent: probe.indent }
      : {}),
    ...(typeof probe["indent-all"] === "boolean"
      ? { indentAll: probe["indent-all"] }
      : {}),
    ...(typeof probe.justify === "boolean" ? { justify: probe.justify } : {}),
    ...(typeof probe.leading === "number" ? { leading: probe.leading } : {}),
    ...(align ? { align } : {}),
    ...(typeof probe.hyphenate === "boolean"
      ? { hyphenate: probe.hyphenate }
      : {}),
    ...(typeof probe.tracking === "number" ? { tracking: probe.tracking } : {}),
  };
}

/** The headings of the document, by the pages they are on. */
export function pageHeadings(probes: readonly Probe[]): PageHeading[] {
  const numbers = probes.find((probe) => probe.k === "numbers");
  return (numbers ? arrayField(numbers, "headings") : []).flatMap((item) => {
    const { at, level, body } = (item ?? {}) as Record<string, unknown>;
    const text = wholeText(body).replace(/\s+/gu, " ").trim();
    const { number } = numberedOf(item);
    return typeof at === "number" && typeof level === "number" && text !== ""
      ? [{ page: at, level, text, ...(number ? { number } : {}) }]
      : [];
  });
}

/** The markers the enums of the document printed. */
export function enumMarkers(probes: readonly Probe[]): Set<string> {
  return new Set(
    probes.flatMap((probe) =>
      probe.k === "enum"
        ? arrayField(probe, "markers").map((marker) =>
            contentText(marker).trim(),
          )
        : [],
    ),
  );
}

export function readProbes(
  probes: readonly Probe[],
): Omit<
  ReadState,
  | "body"
  | "page"
  | "contents"
  | "titleCapitals"
  | "headingStyles"
  | "levelStyles"
  | "contexts"
  | "drawn"
  | "lookOf"
  | "looks"
  | "parts"
  | "quotes"
  | "spacings"
  | "pitches"
  | "positions"
  | "prefixes"
  | "labels"
  | "capHeight"
  | "lines"
  | "extents"
  | "headingPlaces"
  | "headingLooks"
  | "weakBreaks"
  | "gridsTaken"
  | "pictures"
  | "journal"
> {
  const captions: PrintedCaption[] = [];
  const enums: PrintedEnum[] = [];
  const bullets: PrintedBullets[] = [];
  /** What each numbered equation printed as its number, in order. */
  const equationNumbers: string[] = [];
  const paragraphs: ParagraphAt[] = [];
  const pageStyles = new Map<number, PageStyle>();
  const cells: CellAt[] = [];
  const grids: LaidOutGrid[] = [];
  const images: LaidOutImage[] = [];
  const raws: LaidOutRaw[] = [];
  const lists: LaidOutList[] = [];
  const outlines: { depth?: number; leading?: number }[] = [];
  /** Places of the figures Typst may divide between pages, from 1. */
  const breakable = new Set<unknown>();
  let numbers: Probe | undefined;
  const state = {
    refs: new Map<string, PrintedReference[]>(),
    cites: new Map<string, PrintedReference[]>(),
    bibliographies: [] as FormattedBibliography[],
  };
  /** The text of a reference or citation at `index`; where it ends. */
  const readReference = (index: number): number => {
    const { k, target, key, note } = probes[index]!;
    if (k !== "ref" && k !== "cite") return index;
    // A citation a reference prints is part of it, not one of its own
    const { records, end } = span(probes, index, `/${k}`);
    const printed = {
      text: textOf(records, k === "ref" ? "rt" : "t"),
      ...(records.some((record) => record.k === "cited-note")
        ? { note: (note as PagedElement | undefined) ?? null }
        : {}),
    };
    if (k === "ref") enqueue(state.refs, target, printed);
    else enqueue(state.cites, key, printed);
    return end;
  };
  for (let index = 0; index < probes.length; index++) {
    const probe = probes[index]!;
    switch (probe.k) {
      // The outline repeats heading bodies; the references in them are not
      // in the content tree a second time
      case "outline":
        outlines.push({
          ...(typeof probe.depth === "number" ? { depth: probe.depth } : {}),
          ...(typeof probe.leading === "number"
            ? { leading: probe.leading }
            : {}),
        });
        index = span(probes, index, "/outline").end;
        break;
      case "ref":
      case "cite":
        index = readReference(index);
        break;
      case "bibliography": {
        const { records, end } = span(probes, index, "/bibliography");
        state.bibliographies.push(bibliographyOf(records));
        index = end;
        break;
      }
      case "caption": {
        const { records, end } = span(probes, index, "/caption");
        for (let at = index + 1; at < end; at++) at = readReference(at);
        const separator =
          probe.separator == null ? "" : contentText(probe.separator);
        const align = ALIGNMENTS.find((item) => item === probe.align);
        captions.push({
          text: captionTextOf(records),
          ...(typeof probe.kind === "string" ? { kind: probe.kind } : {}),
          ...(probe.body !== undefined
            ? { key: keyOf(wholeText(probe.body)) }
            : {}),
          ...(separator ? { separator } : {}),
          ...(probe.position === "top" || probe.position === "bottom"
            ? { position: probe.position }
            : {}),
          ...(align ? { align } : {}),
          ...(typeof probe.pitch === "number" ? { pitch: probe.pitch } : {}),
          ...(typeof probe.hyphenated === "boolean"
            ? { hyphenated: probe.hyphenated }
            : {}),
        });
        index = end;
        break;
      }
      case "enum":
        enums.push({
          markers: arrayField(probe, "markers").map(contentText),
          ...(typeof probe.pattern === "string"
            ? { pattern: probe.pattern }
            : {}),
          numbers: arrayField(probe, "numbers").map(Number),
          full: probe.full === true,
        });
        break;
      case "list":
        bullets.push({
          marker: contentText(probe.marker),
          items: Number(probe.items),
        });
        break;
      case "equation-number": {
        const { records, end } = span(probes, index, "/equation-number");
        equationNumbers.push(textOf(records, "et"));
        index = end;
        break;
      }
      case "par-style": {
        const at = paragraphAt(probe);
        if (at) paragraphs.push(at);
        const page = pageStyleOf(probe.page);
        if (at && page) pageStyles.set(at.page, page);
        break;
      }
      case "page-at": {
        const { page: number } = probe.at as { page?: unknown };
        const page = pageStyleOf(probe.page);
        if (page && typeof number === "number") pageStyles.set(number, page);
        break;
      }
      case "cell-at": {
        const at = paragraphAt(probe);
        const around = ALIGNMENTS.find((item) => item === probe.around);
        const fill = colorOf(probe.fill);
        if (at && typeof probe.x === "number" && typeof probe.y === "number")
          cells.push({
            ...at,
            column: probe.x,
            row: probe.y,
            set: alignOf(probe.align),
            ...(around ? { around } : {}),
            ...(fill ? { fill } : {}),
          });
        break;
      }
      case "raw-at":
        raws.push({
          ...(typeof probe.pitch === "number" ? { pitch: probe.pitch } : {}),
          ...(typeof probe.page === "number" && typeof probe.y === "number"
            ? { first: { page: probe.page, y: probe.y } }
            : {}),
          ...(typeof probe.lastPage === "number" &&
          typeof probe.lastY === "number"
            ? { last: { page: probe.lastPage, y: probe.lastY } }
            : {}),
          ...(typeof probe.frame === "boolean" ? { frame: probe.frame } : {}),
          ...(typeof probe.fill === "string" || probe.fill === null
            ? { fill: probe.fill }
            : {}),
        });
        break;
      case "list-at":
        lists.push({
          ordered: probe.ordered === true,
          ...(typeof probe.items === "number" ? { items: probe.items } : {}),
          ...(typeof probe.marker === "number" ? { marker: probe.marker } : {}),
          ...(typeof probe.text === "number" ? { text: probe.text } : {}),
          ...(typeof probe.page === "number" && typeof probe.y === "number"
            ? { at: { page: probe.page, y: probe.y } }
            : {}),
        });
        break;
      case "image-at":
        if (
          typeof probe.source === "string" &&
          typeof probe.w === "number" &&
          typeof probe.h === "number"
        )
          images.push({
            source: probe.source,
            width: probe.w,
            height: probe.h,
            ...(typeof probe.x === "number" ? { x: probe.x } : {}),
            ...(typeof probe.page === "number" && typeof probe.y === "number"
              ? { at: { page: probe.page, y: probe.y } }
              : {}),
          });
        break;
      case "grid-at": {
        const at = paragraphAt(probe);
        if (at && typeof probe.kind === "string" && typeof probe.n === "number")
          grids.push({
            ...at,
            kind: probe.kind,
            columns: probe.columns,
            children: probe.n,
            inset: probe.inset,
            bare: probe.bare === true,
          });
        break;
      }
      case "figure":
        if (probe.breakable === true) breakable.add(probe.n);
        break;
      case "numbers":
        numbers = probe;
        break;
    }
  }
  return {
    ...state,
    paragraphs,
    pageStyles,
    plainLinks: probes.some(
      (probe) => probe.k === "links" && probe.plain === true,
    ),
    cells,
    captions: new Captions(captions),
    grids,
    enums: new Queue(enums),
    bullets: new Queue(bullets),
    headings: new Queue(
      (numbers ? arrayField(numbers, "headings") : []).map((item) => ({
        ...numberedOf(item),
        ...pageOf(item),
        ...placeOf(item),
        key: keyOf(wholeText((item as { body?: unknown } | null)?.body)),
      })),
    ),
    equations: new Queue(
      printedNumbers(
        numbers ? arrayField(numbers, "equations") : [],
        equationNumbers,
      ),
    ),
    formulas: new Formulas(
      probes
        .filter((probe) => probe.k === "formula")
        .map((probe) => probe.body)
        .filter(isNode),
    ),
    images: new Queue(images),
    raws: new Queue(raws),
    lists: new Queue(lists),
    bibliographyPages: new Queue(
      (numbers ? arrayField(numbers, "bibliography-pages") : []).map(
        contentText,
      ),
    ),
    outlineTitles: new Queue(
      (numbers ? arrayField(numbers, "outline-titles") : []).map(contentText),
    ),
    outlines: new Queue(outlines),
    figures: new Queue(
      (numbers ? arrayField(numbers, "figures") : []).map((item, index) => ({
        kind: String((item as { kind?: unknown } | null)?.kind ?? ""),
        ...pageOf(item),
        ...numberedOf(item),
        numbered: (item as { numbered?: unknown } | null)?.numbered === true,
        breakable: breakable.has(index + 1),
      })),
    ),
  };
}
