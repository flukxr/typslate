/** Lays blocks out over pages and columns. */
import type { Block, Doc, Section, Table } from "./document.ts";
import { type Context, type SetLine } from "./paragraph.ts";
import { type Previous } from "./spacing.ts";
import type { PageRuleId } from "./flow.ts";
import { flatten, total } from "./flat.ts";
import { layTable } from "./table.ts";
import { NoteArea } from "./notes.ts";
import { fromTwips, toPt } from "./units.ts";
import { balance, columnLeft } from "./columns.ts";
import type { Float, Placed } from "./floats.ts";
import type { Row } from "./rows.ts";
import { chainBreaks, layParagraph, lowestLine, startsPage } from "./flowparagraph.ts";

export interface OutLine {
  page: number; line: number; text: string;
  /** The baseline from the top of the page and the start of the line from the left edge of the sheet, pt. */
  baseline: number; x: number;
  /** The number of the column, from zero. */
  column: number;
  rule: string; block: number; hyphen: boolean;
  /** Set on the last line of a page: why the page ended here. */
  pageRule?: PageRuleId;
}

/** These breaks start a new page, the others the next column. */
const WHOLE_PAGE: ReadonlySet<PageRuleId> = new Set(["page-break", "page-break-before", "section"]);
/** A picture took room above what is already set: the layout starts all over, and the picture stays where it stood. */
export class Again extends Error {}

/** What is known about the pictures after earlier passes. */
interface Memory { fixed: Map<Float, Placed>; moves: Map<Float, number>; banned: Map<Float, number> }
const remember = (): Memory => ({ fixed: new Map(), moves: new Map(), banned: new Map() });

export class Pages {
  readonly out: OutLine[] = [];
  page = 1;
  /** The number printed on the page: it decides which pages are even. */
  number = 1;
  /** The place from the top of the text area, and the height of that area. */
  y = 0;
  height = 0;
  empty = true;
  /** The spacing before the paragraph that starts a page is dropped (rule `page-top`). */
  natural = false;
  previous: Previous | undefined;
  section: Section;
  notes: NoteArea;
  column = 0;
  /** Where the columns of the section start and how far the longest reached. */
  regionTop = 0;
  lowest = 0;
  /** The height the columns of page `page` are levelled to. */
  limit: { page: number; height: number } | undefined;
  /** The number of the block that ends the section with columns: keep with next does not look past it. */
  until = Infinity;
  /** A line was set though it did not fit the height of levelling. */
  forced = false;
  /** The pictures of this page and the places found in earlier passes. */
  floats: Placed[] = [];
  readonly fixed: Map<Float, Placed>;
  /** The column (`spot`) from which a picture pushed out its own anchor: it does not go there or earlier again. */
  readonly banned: Map<Float, number>;
  readonly doc: Doc;
  readonly context: Context;
  private lineNumber = 0;

  constructor(doc: Doc, sections: Section[], context: Context, memory: Memory = remember()) {
    this.doc = doc; this.context = context;
    this.fixed = memory.fixed; this.moves = memory.moves; this.banned = memory.banned;
    this.section = sections[0]!;
    this.number = this.section.pageStart ?? 1;
    this.measure(true);
    this.notes = new NoteArea(doc, context, this.width);
    this.recall();
  }

  /** The width of the column, twips. */
  get width(): number { return this.section.columns[Math.min(this.column, this.section.columns.length - 1)]!.width; }
  get left(): number { return this.section.left + this.section.gutter + columnLeft(this.section.columns, this.column); }
  /** The column in parts of a point: the left edge from the edge of the sheet, and the width. */
  get box(): { left: number; width: number } { return { left: fromTwips(this.left), width: fromTwips(this.width) }; }
  /** How far text can go, footnotes aside. */
  get reach(): number { return this.limit && this.limit.page === this.page ? Math.min(this.height, this.limit.height) : this.height; }
  /** The lower bound of text with the footnotes. */
  get bottom(): number { return this.reach - this.notes.height; }
  get areaTop(): number { return this.top; }

  /** How much height the text of the section took on the last page, all columns together. */
  filled(): number { return this.column * (this.reach - this.regionTop) + this.y - this.regionTop; }

  nextPage(rule: PageRuleId, natural = true): void {
    const last = this.out[this.out.length - 1];
    if (last && last.page === this.page) last.pageRule = rule;
    this.lowest = Math.max(this.lowest, this.y);
    this.lineNumber = 0;
    if (!WHOLE_PAGE.has(rule) && this.column + 1 < this.section.columns.length) {
      // Rule `column-before`: before is dropped only if the columns start from the top of the page; otherwise the after of the paragraph before is taken off it
      this.column++;
      this.y = this.regionTop; this.empty = this.regionTop === 0;
      this.natural = natural && this.regionTop === 0;
      if (this.natural) this.previous = undefined;
    } else {
      this.page++; this.number++;
      this.measure(this.fresh);
      this.fresh = false;
      this.column = 0; this.regionTop = 0; this.lowest = 0;
      this.y = 0; this.empty = true;
      this.recall();
      this.natural = natural;
      if (natural) this.previous = undefined;
    }
    this.notes.nextPage(this.height);
  }

  /** The number of the column in the document. */
  get spot(): number { return this.page * 64 + this.column; }
  /** The picture has moved from page to page too often: it stays where it was found. */
  moved(f: Float): boolean { const n = (this.moves.get(f) ?? 0) + 1; this.moves.set(f, n); return n > 3; }
  private readonly moves: Map<Float, number>;

  private recall(): void { this.floats = [...this.fixed.values()].filter((p) => p.page === this.page); }

  /** The rows of a table are worked out once for each column width. */
  tableRows<T>(table: Table, make: () => T[]): T[] {
    const key = this.width;
    let known = this.tables.get(table);
    if (!known) this.tables.set(table, (known = new Map()));
    let rows = known.get(key) as T[] | undefined;
    if (!rows) known.set(key, (rows = make()));
    return rows;
  }
  private readonly tables = new Map<Table, Map<number, unknown[]>>();
  /** Whether the start of a block fits if it stands at `y`; set by paginate. */
  startsAt: (block: Block, y: number) => boolean = () => true;

  startSection(next: Section): void {
    this.section = next;
    // Rule `section-parity`: even and odd numbers alternate, so a section with oddPage or evenPage and, with separate
    // headers for even pages, also a section with a starting number of its own skips an empty page when it has to
    let first = next.pageStart ?? this.number + 1;
    if ((next.start === "oddPage" && first % 2 === 0) || (next.start === "evenPage" && first % 2 === 1)) first++;
    const strict = next.start === "oddPage" || next.start === "evenPage" || this.context.settings.evenHeaders;
    const skip = strict && (first - this.number) % 2 === 0;
    this.number = first - 1;
    this.fresh = true;
    if (skip) { const last = this.out[this.out.length - 1]; if (last && last.page === this.page) last.pageRule = "section"; this.page++; }
    this.nextPage("section", false);
  }

  /** Rule `section-continuous`: a new section starts under the longest column of the one before. */
  continueSection(next: Section): void {
    this.y = Math.max(this.y, this.lowest);
    this.section = next;
    this.column = 0;
    this.regionTop = this.y; this.lowest = this.y;
  }
  private fresh = false;
  private top = 0;

  /** Rule `header-footer`: text starts below the top margin when the header is taller than it; the same at the bottom. */
  private measure(first: boolean): void {
    const s = this.section;
    const kind = first && s.titlePage ? "first" : this.context.settings.evenHeaders && this.number % 2 === 0 ? "even" : "default";
    const room = (blocks: Block[] | undefined, gap: number, margin: number): number =>
      Math.max(fromTwips(margin), blocks ? fromTwips(gap) + total(flatten(blocks, s.width - s.left - s.right - s.gutter, this.context)) : 0);
    this.top = room(s.headers[kind], s.headerGap, s.top);
    this.height = fromTwips(s.height) - this.top - room(s.footers[kind], s.footerGap, s.bottom);
  }

  /** Remembers the state; the function returned brings it back. */
  save(): () => void {
    const { page, number, y, height, empty, natural, previous, section, column, regionTop, lowest, lineNumber, top, fresh } = this;
    const count = this.out.length, last = this.out[count - 1], lastRule = last?.pageRule, floats = [...this.floats], notes = this.notes.save();
    return () => {
      Object.assign(this, { page, number, y, height, empty, natural, previous, section, column, regionTop, lowest, lineNumber, top, fresh, floats: [...floats] });
      this.out.length = count;
      if (last) { if (lastRule) last.pageRule = lastRule; else delete last.pageRule; }
      notes();
    };
  }

  put(line: SetLine, top: number, block: number, baseline = line.box.baseline): void {
    const text = line.pieces.map((p) => (p.kind === "break" || p.kind === "page" || p.kind === "column" ? "" : p.ch)).join("").replace(/\u00AD/g, "").replace(/\s+$/, "");
    this.out.push({
      page: this.page, line: ++this.lineNumber, text: line.hyphen ? `${text}-` : text,
      baseline: round(toPt(this.top + top + baseline)), x: round(toPt(fromTwips(this.left) + line.edge.start + (line.pushed ?? 0))), column: this.column,
      rule: line.rule, block, hyphen: line.hyphen,
    });
  }
  putRow(row: Row, top: number, block: number): void {
    for (const line of row.parts) if (line.pieces.length > 0 || row.parts.length === 1) this.put(line, top, block, row.box.baseline);
  }
}

const round = (x: number): number => Math.round(x * 1000) / 1000;
const sameSheet = (a: Section, b: Section): boolean => a.width === b.width && a.height === b.height;

export function paginate(doc: Doc, context: Context): OutLine[] {
  const memory = remember();
  for (let round = 0; ; round++) {
    try { return pass(doc, context, memory); } catch (e) { if (!(e instanceof Again) || round > 4000) throw e; }
  }
}

function pass(doc: Doc, context: Context, memory: Memory): OutLine[] {
  const { blocks } = doc;
  const sections = [...blocks.flatMap((b) => (b.type === "paragraph" && b.section ? [b.section] : [])), doc.section];
  const pages = new Pages(doc, sections, context, memory);
  pages.startsAt = (block, y) => startsPage(block) || !chainBreaks(pages, [block], 0, y);
  let from = 0;
  sections.forEach((section, i) => {
    let to = from;
    while (to < blocks.length) { const b = blocks[to++]!; if (b.type === "paragraph" && b.section) break; }
    if (i > 0) { if (section.start === "continuous" && sameSheet(section, pages.section)) pages.continueSection(section); else pages.startSection(section); }
    const start = from, next = sections[i + 1];
    const run = (): void => layBlocks(pages, blocks, start, to);
    pages.until = section.columns.length > 1 ? to : Infinity;
    if (section.columns.length > 1 && next?.start === "continuous" && sameSheet(section, next) && context.settings.balance) balance(pages, lowestLine(pages, blocks.slice(start, to)), run); else run();
    from = to;
  });
  return pages.out;
}

function layBlocks(pages: Pages, blocks: readonly Block[], from: number, to: number): void {
  const { settings } = pages.context;
  let chained = from > 0 && keeps(blocks[from - 1]);
  for (let index = from; index < to; index++) {
    const block = blocks[index]!;
    if (block.type === "table") {
      layTable(pages, block, index, blocks[index + 1]);
      chained = false;
      continue;
    }
    if (block.props.pageBreakBefore && !pages.empty) pages.nextPage("page-break-before", settings.mode >= 15);
    if (block.props.keepNext && !chained && !pages.empty && chainBreaks(pages, blocks, index)) pages.nextPage("keep-next");
    chained = block.props.keepNext;
    layParagraph(pages, blocks, index);
  }
}
const keeps = (b: Block | undefined): boolean => b?.type === "paragraph" && b.props.keepNext;
