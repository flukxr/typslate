/**
 * The space between blocks: each is moved to where Typst has it, and each
 * page starts with the block Typst starts it with. What a change does to
 * the pages after it shows only in a new layout, so it goes in rounds.
 */
import type { Paragraph } from "../model/document.ts";
import { withLowerFoot } from "./page.js";
import {
  EMPTY_PAGE,
  inNextColumn,
  spaceOnTop,
  startsPage,
  twips,
  withChange,
  type ParagraphChange,
} from "./properties.js";
import { fitTable } from "./table.js";
import {
  areaOf,
  pageOfArea,
  withBlocks,
  type View,
  type Viewer,
} from "./view.js";
import type { PrintedWord } from "./words.js";

const ROUNDS = 160;
/** So many rounds without getting better end the search. */
const IDLE_ROUNDS = 14;
/** Points a block may be off: closer is close enough, farther is a mistake. */
const CLOSE = 0.4;
const FAR = 600;
/** Space taken at once to get a block back to the page before, in twips. */
const PORTION = 600;
/** By how much, in twips, and how often the bottom margin may shrink. */
const FOOT_STEP = 80;
const FOOT_STEPS = 12;
/** The least height of a line Word has. */
const LEAST_LINE = 20;

export function withTypstGaps(viewer: Viewer, from: View): View {
  let best = from;
  let view = from;
  let footSteps = 0;
  for (let round = 0, idle = 0; round < ROUNDS && idle < IDLE_ROUNDS;) {
    const changes = new Round(view, footSteps < FOOT_STEPS);
    let xml = changes.apply();
    if (changes.lowersFoot) {
      footSteps += 1;
      xml = withLowerFoot(xml, FOOT_STEP);
    }
    if (xml === view.xml) break;
    view = viewer.look(xml);
    round += 1;
    idle += 1;
    if (view.likeness > best.likeness + 0.00005) {
      best = view;
      idle = 0;
    }
  }
  return best;
}

type Side = "before" | "after" | "line";

/** The changes one look at the document leads to. */
class Round {
  lowersFoot = false;
  readonly #changes = new Map<number, ParagraphChange>();
  readonly #edits = new Map<number, (block: string) => string>();
  /** What goes before a block, as XML. */
  readonly #inserts = new Map<number, string>();
  /** How far the changes so far move the rest of the page, in points. */
  #shift = 0;
  /** The part of the document the last block starts in. */
  #area: number | undefined;
  /** Where Typst has the last block's end. */
  #last: PrintedWord | undefined;

  constructor(
    readonly view: View,
    readonly footMayShrink: boolean,
  ) {
    for (let index = 0; index < view.spans.length; index += 1)
      if (!this.#block(index)) break;
  }

  apply(): string {
    const edits = new Map(this.#edits);
    const before = (
      index: number,
      edit: (block: string, own: (block: string) => string) => string,
    ) => {
      const own = edits.get(index) ?? ((block: string) => block);
      edits.set(index, (block) => edit(block, own));
    };
    for (const [index, change] of this.#changes)
      before(index, (block, own) => own(withChange(block, change)));
    for (const [index, xml] of this.#inserts)
      before(index, (block, own) => xml + own(block));
    return withBlocks(this.view, edits);
  }

  /** Looks at a block; false when the rest has to wait for a new layout. */
  #block(index: number): boolean {
    const { view } = this;
    const lines = view.linesOf.get(index);
    if (!lines) return true;
    const goals = lines.flatMap((line) => view.goals[line] ?? []);
    if (this.#table(index, lines[0]!, goals)) return true;
    const goal = view.goals[lines[0]!];
    if (!goal) return true;
    const line = view.lines[lines[0]!]!;
    const here = this.#enter(lines[0]!);
    const wanted = areaOf(goal, view);
    if (here < wanted) {
      if (this.#startsArea(wanted) && this.#isParagraph(index)) {
        this.#sendOn(index, here, wanted);
        return false;
      }
    } else if (here > wanted) {
      if (this.#last) {
        this.#bringBack(index, wanted);
        return false;
      }
    } else {
      const off = goal.baseline - (line.baseline + this.#shift);
      if (Math.abs(off) > CLOSE && Math.abs(off) < FAR)
        if (off > 0) this.#lower(index, off, this.#onTop(lines[0]!, wanted));
        else this.#raise(index, -off);
    }
    this.#last = goals.at(-1);
    return true;
  }

  /** The part of the document a line is in; a new one starts unmoved. */
  #enter(line: number): number {
    const area = areaOf(this.view.lines[line]!, this.view);
    if (area !== this.#area) {
      this.#area = area;
      this.#shift = 0;
    }
    return area;
  }

  /** Fits a table by its cells; false where it goes as one block. */
  #table(index: number, line: number, goals: readonly PrintedWord[]): boolean {
    const { view } = this;
    if (view.spans[index]!.kind !== "tbl") return false;
    if (view.blocks[index]?.type !== "table") return false;
    const area = this.#enter(line);
    const { change, shift } = fitTable(view, index, area, this.#shift);
    if (change) {
      this.#edits.set(index, change);
      this.#shift = shift;
    }
    if (!goals[0] || areaOf(goals[0], view) !== area) return false;
    this.#last = goals.at(-1);
    return true;
  }

  /** Whether Typst starts that page or column with the block at hand. */
  #startsArea(area: number): boolean {
    return !this.#last || areaOf(this.#last, this.view) < area;
  }

  /** Whether a line is the first on its page, for Typst and Word both. */
  #onTop(line: number, area: number): boolean {
    const { view } = this;
    const { page, column } = view.lines[line]!;
    const above = view.lines[line - 1];
    return (
      page > 1 &&
      !(view.twoColumns && column > 0) &&
      this.#startsArea(area) &&
      (!above || areaOf(above, view) !== area)
    );
  }

  /** Starts the page, or column, with the block, as Typst does. */
  #sendOn(index: number, here: number, wanted: number): void {
    const { view } = this;
    if (view.twoColumns && pageOfArea(here) === pageOfArea(wanted))
      this.#edits.set(index, inNextColumn);
    // It starts a page already: Typst left one empty before it
    else if (startsPage(this.#source(index)))
      this.#inserts.set(index, EMPTY_PAGE);
    else this.#change(index).pageBreakBefore = true;
  }

  /**
   * Gets a block that came a page late back: a page break it has goes, or
   * the space above it, or else the page gets longer.
   */
  #bringBack(index: number, wanted: number): void {
    const continues = areaOf(this.#last!, this.view) === wanted;
    if (continues && this.#isParagraph(index))
      if (startsPage(this.#source(index))) {
        this.#change(index).pageBreakBefore = false;
        return;
      }
    if (continues && this.#isSpacer(index - 1))
      if (startsPage(this.#source(index - 1))) {
        const spacer = this.#change(index - 1);
        spacer.pageBreakBefore = false;
        spacer.line = LEAST_LINE;
        return;
      }
    if (this.#takeAbove(index, PORTION) === 0 && this.footMayShrink)
      this.lowersFoot = true;
  }

  #lower(index: number, off: number, onTop: boolean): void {
    const by = twips(off);
    if (this.#isParagraph(index)) {
      if (onTop) {
        this.#inserts.set(
          index,
          spaceOnTop(by + (this.#lengthOf(index, "before") ?? 0)),
        );
        this.#change(index).pageBreakBefore = false;
      } else this.#add(index, "before", by);
    } else if (this.#isSpacer(index - 1)) this.#add(index - 1, "line", by);
    else if (this.#isParagraph(index - 1)) this.#add(index - 1, "after", by);
    else return;
    this.#shift += off;
  }

  #raise(index: number, off: number): void {
    this.#shift -= this.#takeAbove(index, twips(off)) / 20;
  }

  /** Takes up to `most` twips of space above a block; returns how many. */
  #takeAbove(index: number, most: number): number {
    let left = most;
    const take = (from: number, side: Side, least = 0) => {
      const now = this.#lengthOf(from, side) ?? 0;
      const taken = Math.min(left, now - least);
      if (taken <= 0) return;
      this.#change(from)[side] = now - taken;
      left -= taken;
    };
    take(index, "before");
    let above = index - 1;
    for (; left > 0 && this.#isSpacer(above); above -= 1) {
      take(above, "line", LEAST_LINE);
      take(above, "before");
      take(above, "after");
    }
    if (left > 0) take(above, "after");
    return most - left;
  }

  #change(index: number): ParagraphChange {
    const change = this.#changes.get(index) ?? {};
    this.#changes.set(index, change);
    return change;
  }

  #add(index: number, side: Side, by: number): void {
    this.#change(index)[side] = (this.#lengthOf(index, side) ?? 0) + by;
  }

  #paragraph(index: number): Paragraph | undefined {
    const block = this.view.blocks[index];
    return block?.type === "paragraph" ? block : undefined;
  }

  #isParagraph(index: number): boolean {
    return this.view.spans[index]?.kind === "p";
  }

  #lengthOf(index: number, side: Side): number | undefined {
    return (
      this.#changes.get(index)?.[side] ?? this.#paragraph(index)?.props[side]
    );
  }

  #source(index: number): string {
    const { start, end } = this.view.spans[index]!;
    return this.view.xml.slice(start, end);
  }

  /** Whether a block is empty space of an exact height. */
  #isSpacer(index: number): boolean {
    const block = this.#paragraph(index);
    return (
      block !== undefined &&
      block.pieces.length === 0 &&
      !block.section &&
      block.props.lineRule === "exact" &&
      !/<w:br\b|<w:drawing/.test(this.#source(index))
    );
  }
}
