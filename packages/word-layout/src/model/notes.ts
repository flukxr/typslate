/** Footnotes at the bottom of a page (rules `footnote-area`, `footnote-place`, `footnote-split`). */
import type { Doc } from "./document.ts";
import { flatten, pieceOf, total, type FlatLine } from "./flat.ts";
import { extentOf } from "./height.ts";
import type { Context } from "./paragraph.ts";
import type { Row } from "./rows.ts";
import { halfUp } from "./units.ts";

export class NoteArea {
  /** The room footnotes take on the current page, with the separator. */
  height = 0;
  /** A footnote went on to the next page: the text of this page has ended. */
  closed = false;
  private carried: FlatLine[] = [];
  private readonly separator: number;
  private readonly cache = new Map<string, FlatLine[]>();
  private readonly doc: Doc;
  private readonly context: Context;
  private readonly width: number;

  constructor(doc: Doc, context: Context, width: number) {
    this.doc = doc; this.context = context; this.width = width;
    this.separator = doc.separator ? total(flatten(doc.separator, width, context)) : this.defaultSeparator();
  }

  /** Without a separator of its own Word puts one single line of the style Normal without spacing. */
  private defaultSeparator(): number {
    const run = this.doc.normalRun;
    const e = extentOf(this.context.fonts.face(run.font, run.bold, run.italic), run.halfPoints);
    return halfUp(e.top + e.bottom);
  }

  private linesOf(id: string): FlatLine[] {
    let lines = this.cache.get(id);
    if (!lines) this.cache.set(id, (lines = flatten(this.doc.notes.get(id) ?? [], this.width, this.context)));
    return lines;
  }

  /**
   * Whether the line `line` standing at `y` fits when the lines `before` of the same paragraph
   * were set on this page in front of it. `after` is the spacing after the last line of the paragraph.
   */
  fits(y: number, before: readonly Row[], line: Row, after: number, height: number): boolean {
    if (this.closed) return false;
    const earlier = before.flatMap((l) => l.notes);
    const own = line.notes;
    const bare = earlier.length === 0 && own.length === 0;
    // Before mode 15 a line without footnotes of its own and above those of others makes do with the single height
    if (bare && (this.height === 0 || this.context.settings.mode < 15)) return y + line.box.need <= height - this.height;
    const ids = [...earlier, ...own];
    const whole = ids.reduce((s, id) => s + total(this.linesOf(id)), 0);
    const base = this.height + (this.height === 0 && ids.length > 0 ? this.separator : 0);
    const need = y + line.box.height + after + base;
    if (need + whole <= height) return true;
    const last = own[own.length - 1];
    if (last === undefined) return false;
    const rest = whole - total(this.linesOf(last));
    return pieceOf(this.linesOf(last), height - need - rest) > 0;
  }

  save(): () => void {
    const { height, closed, carried } = this;
    return () => { this.height = height; this.closed = closed; this.carried = carried; };
  }

  /** A line was set on the page, with its bottom at `bottom`. */
  add(line: Row, bottom: number, height: number): void {
    for (const id of line.notes) {
      const lines = this.linesOf(id);
      if (this.height === 0) this.height = this.separator;
      const room = height - bottom - this.height;
      if (total(lines) <= room) { this.height += total(lines); continue; }
      const count = pieceOf(lines, room);
      this.height += total(lines.slice(0, count));
      this.carried = [...this.carried, ...lines.slice(count)];
      this.closed = true;
    }
  }

  /** How much room the new footnotes of a table row take: it holds them whole. */
  extra(ids: readonly string[]): number {
    if (ids.length === 0) return 0;
    return (this.height === 0 ? this.separator : 0) + ids.reduce((s, id) => s + total(this.linesOf(id)), 0);
  }
  addWhole(ids: readonly string[]): void { this.height += this.extra(ids); }

  nextPage(height: number): void {
    this.closed = false;
    this.height = 0;
    if (this.carried.length === 0) return;
    const count = Math.max(1, pieceOf(this.carried, height - this.separator));
    this.height = this.separator + total(this.carried.slice(0, count));
    this.carried = this.carried.slice(count);
    this.closed = this.carried.length > 0;
  }
}
