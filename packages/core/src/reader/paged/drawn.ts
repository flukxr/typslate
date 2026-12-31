/** What `layout` and `context` elements laid out. */
import { REACH, letters, type Place } from "../printed/around.js";
import { DRAWING } from "../printed/match-tree.js";
import { prefixOf } from "./caption-prefix.js";
import {
  isElement,
  textOf,
  type Building,
  type Drawn,
  type Open,
  type PagedElement,
  type PagedPart,
  type PagedRun,
} from "./tree.js";

/** Elements whose text the content tree does not hold as text. */
const APART: ReadonlySet<string> = new Set([
  "Bibliography",
  "Formula",
  "Lbl",
  "Reference",
  "TOC",
]);

const HEADING = /^H[1-6]$/;

const PLACES: ReadonlyMap<string, Place> = new Map([
  ["Caption", "caption"],
  ["LI", "item"],
  ["Note", "footnote"],
  ["TD", "cell"],
  ["TH", "cell"],
  ...[1, 2, 3, 4, 5, 6].map((level) => [`H${level}`, "heading"] as const),
]);

/** A number printed in front of a heading, which the tree does not hold. */
const NUMBERED = /\d\P{L}*$/u;

/** The most runs a name printed in front of a figure's text is in. */
const LONGEST_LEAD = 20;

interface Found {
  readonly id: string;
  readonly kind: string;
  /** The one it is a part of. */
  readonly outer: Found | undefined;
  /** What holds what it laid out, from the part at `from` up to `to`. */
  readonly into: Building;
  from: number;
  to: number;
}

/** Parts of an element from the one at `from` up to `to`. */
interface Range {
  readonly element: PagedElement;
  readonly from: number;
  readonly to: number;
  /** Whether they are the body and the caption of a figure that floats. */
  readonly floats?: boolean;
  /** Whether the caption is the first of them. */
  readonly isTop?: boolean;
}

const allOf = (element: PagedElement): Range => ({
  element,
  from: 0,
  to: element.children.length,
});

/** Gathers what each of these elements put into the structure. */
export class DrawnElements {
  private readonly found: Found[] = [];
  /** The last one begun and not ended. */
  private open: Found | undefined;

  start({ id, elem, into }: Open): void {
    if (!DRAWING.has(elem)) return;
    const from = into.children.length;
    this.open = { id, kind: elem, outer: this.open, into, from, to: from };
    this.found.push(this.open);
  }

  end({ id }: Open): void {
    if (this.open?.id !== id) return;
    this.open.to = this.open.into.children.length;
    this.open = this.open.outer;
  }

  /** A part has been put into `into` at `at`: a footnote after its mark. */
  moved(into: Building, at: number): void {
    for (const found of this.found) {
      if (found.into !== into) continue;
      // One right after what an element laid out ends in its mark
      if (at <= found.to && at > found.from) found.to++;
      else if (at <= found.from) {
        found.from++;
        found.to++;
      }
    }
  }

  /**
   * All of them, each after those that are a part of it, in the order of the
   * content tree but for the figures: these come last, as `aroundIn` has them.
   */
  finish(root: PagedElement): Drawn[] {
    const held = new Map<PagedElement, Found[]>();
    for (const found of this.found) {
      const others = held.get(found.into);
      if (others) others.push(found);
      else held.set(found.into, [found]);
    }
    const out: Drawn[] = [];
    const places = new Map<Found, number>();
    let inFigure = false;
    for (let level = [allOf(root)]; level.length > 0; inFigure = true) {
      const figures: Range[] = [];
      for (const range of level) {
        const flow = new Flow(held, inFigure);
        flow.visit(range);
        figures.push(...flow.figuresInOrder());
        for (const { found, inside, from, to, place, lead } of flow.ended) {
          const { kind, into } = found;
          places.set(found, out.length);
          out.push({
            kind,
            element: {
              role: "Div",
              children: into.children.slice(found.from, found.to),
            },
            around: {
              before: flow.text.slice(Math.max(0, from - REACH), from),
              after: flow.text.slice(to, to + REACH),
              place,
            },
            lead: inFigure ? lead : [],
            inside,
          });
        }
      }
      level = figures;
    }
    for (const [found, index] of places) {
      let { outer } = found;
      while (outer && !places.has(outer)) outer = outer.outer;
      if (outer) out[index] = { ...out[index]!, outer: places.get(outer)! };
    }
    return out;
  }
}

/** One of them in the text of the figure or of the document it is in. */
interface Ended {
  readonly found: Found;
  /** How many of those before it are a part of it. */
  readonly inside: number;
  /** Where in the text it begins and ends. */
  readonly from: number;
  readonly to: number;
  readonly place: Place | undefined;
  readonly lead: readonly PagedRun[];
}

/** The text of an element with those in it, without the figures in it. */
class Flow {
  readonly ended: Ended[] = [];
  text = "";
  private readonly figures: Range[] = [];
  /** What figures that float printed, which is not in their elements. */
  private readonly floats: Range[] = [];
  private readonly runs: PagedRun[] = [];
  /** Characters to come that the tree does not hold, such as a number. */
  private skipped = 0;

  constructor(
    private readonly held: ReadonlyMap<PagedElement, readonly Found[]>,
    private readonly inFigure: boolean,
  ) {}

  /** The figures in it, those that float where they are written. */
  figuresInOrder(): Range[] {
    const floats = [...this.floats];
    const figures = this.figures.flatMap((figure) =>
      figure.to > 0 ? [figure] : floats.splice(0, 1),
    );
    return [...figures, ...floats];
  }

  visit(range: Range, outer?: Place): void {
    const { element, from, to } = range;
    const { children, role } = element;
    const place = PLACES.get(role) ?? outer;
    if (role === "Caption") this.skipped = prefixOf(element, textIn(element));
    const held = this.held.get(element) ?? [];
    const floats = this.inFigure ? [] : floatsIn(element, held);
    const own = held.filter((found) =>
      range.floats
        ? isIn(found, range)
        : !floats.some((float) => isIn(found, float)),
    );
    const begun: { found: Found; end: () => void }[] = [];
    let next = 0;
    // Ends those up to the last that `found` is a part of
    const endTo = (found: Found | undefined): void => {
      while (begun.length > 0 && begun.at(-1)!.found !== found)
        begun.pop()!.end();
    };
    const captions: PagedElement[] = [];
    for (let index = from; index <= to; index++) {
      for (; own[next] && own[next]!.from <= index; next++) {
        const found = own[next]!;
        endTo(begun.find((other) => other.found === found.outer)?.found);
        begun.push({ found, end: this.begin(found, place) });
      }
      while (begun.length > 0 && begun.at(-1)!.found.to <= index)
        begun.pop()!.end();
      const float = floats.find((other) => other.from === index);
      if (float) {
        this.floats.push(float);
        index = float.to - 1;
        continue;
      }
      const child = index < to ? children[index] : undefined;
      if (!child) continue;
      if (!isElement(child)) {
        const isNumber =
          HEADING.test(role) &&
          index === 0 &&
          children.length > 1 &&
          NUMBERED.test(child.text);
        this.add(child, isNumber);
      } else if (child.role === "Figure") this.figures.push(allOf(child));
      // The tree has it after the rest of its figure, wherever it is printed
      else if (child.role === "Caption" && (role === "Figure" || range.floats))
        captions.push(child);
      else if (!APART.has(child.role)) this.visit(allOf(child), place);
    }
    for (const caption of captions) this.visit(allOf(caption), place);
  }

  private begin(found: Found, place: Place | undefined): () => void {
    const before = this.ended.length;
    const from = this.text.length;
    const lead = this.runs.length <= LONGEST_LEAD ? [...this.runs] : [];
    return () =>
      this.ended.push({
        found,
        inside: this.ended.length - before,
        from,
        to: this.text.length,
        place,
        lead,
      });
  }

  private add(run: PagedRun, isNumber: boolean): void {
    const cut = Math.min(this.skipped, run.text.length);
    this.skipped -= cut;
    if (!isNumber) this.text += letters(run.text.slice(cut));
    this.runs.push(run);
  }
}

/**
 * Whether it is a part of a range and not all of it. One that laid out
 * nothing, such as a drawing with no text, stands before or after a caption.
 */
const isIn = (found: Found, { from, to, isTop }: Range): boolean =>
  found.from >= from &&
  found.to <= to &&
  found.to - found.from < to - from &&
  (isTop ? found.from > from : found.from < to);

/** Whether it is a cell of a grid, which has no element around them. */
const isCell = (part: PagedPart | undefined): boolean =>
  part !== undefined && isElement(part) && part.role === "TD";

/** How far a caption is from the text of its figure at most, by its size. */
const CLOSE = 3;

/**
 * The body and the caption of each figure in an element that floats: Typst
 * prints them apart from the figure, one beside the other. The body is what
 * one of these elements laid out there, or the one part there if any: a
 * drawing prints none.
 */
function floatsIn(element: PagedElement, held: readonly Found[]): Range[] {
  const { children, role } = element;
  if (role === "Figure") return [];
  return children.flatMap((caption, at) => {
    if (!isElement(caption) || caption.role !== "Caption") return [];
    const isTop = caption.node?.fields.position === "top";
    const drawn = held.find(({ from, to }) =>
      isTop ? from === at + 1 && to > from : to === at && from < at,
    );
    const float = { element, from: at, to: at + 1, floats: true, isTop };
    if (drawn)
      return [
        { ...float, ...(isTop ? { to: drawn.to } : { from: drawn.from }) },
      ];
    const body = children[isTop ? at + 1 : at - 1];
    // A paragraph may be one of the text around the figure
    const isBody =
      body &&
      isElement(body) &&
      body.role !== "Caption" &&
      (body.role !== "P" || isBeside(body, caption, isTop));
    if (!isBody) return [float];
    const step = isTop ? 1 : -1;
    let end = at + step;
    while (isCell(children[end]) && isCell(children[end + step])) end += step;
    return [isTop ? { ...float, to: end + 1 } : { ...float, from: end }];
  });
}

function isBeside(
  body: PagedElement,
  caption: PagedElement,
  isTop: boolean,
): boolean {
  const [above, below] = isTop ? [caption, body] : [body, caption];
  const last = textOf(above).at(-1);
  const next = textOf(below)[0];
  return (
    last !== undefined &&
    last.page === next?.page &&
    Math.abs(next.y - last.y) < CLOSE * next.size
  );
}

const textIn = (element: PagedElement): string =>
  textOf(element)
    .map(({ text }) => text)
    .join("");
