/** The lines of a paragraph in their place on the page: next to a picture a line splits into pieces, under it the line moves down. */
import type { Paragraph } from "./document.ts";
import { freeSlots, NARROWEST, type Placed } from "./floats.ts";
import type { LineBox } from "./height.ts";
import type { Edge } from "./lines.ts";
import { setParagraph, type Context, type SetLine } from "./paragraph.ts";
import { fromTwips } from "./units.ts";

/** One row on the page. Usually it is one line, next to a picture several pieces on a common baseline. */
export interface Row { parts: SetLine[]; box: LineBox; notes: string[]; hyphen: boolean; end: SetLine["end"] }

const asRow = (line: SetLine): Row => ({ parts: [line], box: line.box, notes: line.notes, hyphen: line.hyphen, end: line.end });

export interface Place {
  /** How many lines are set already, and where their edges were. */
  fixed: readonly Edge[]; whole: ReadonlySet<number>;
  /** The top of the next line to set and the lower edge of the page; `lead` is the spacing above the paragraph's opening line, `dropped` the spacing dropped at the top of the page. */
  top: number; bottom: number; lead: number; dropped: number;
  column: { left: number; width: number };
  floats: readonly Placed[];
}

/** The free places for the line `index` that starts at `top`: edges with the paragraph's indents. */
function edgesAt(p: Paragraph, index: number, place: Place, top: number, need: number, extra: number, modern: boolean): { edges: Edge[]; top: number; until: number } {
  const left = fromTwips(p.props.left), right = place.column.width - fromTwips(p.props.right);
  const full = (s: { left: number; right: number }): boolean => s.left === 0 && s.right === place.column.width;
  // Rule `wrapping-before`: for the opening line of a paragraph the spacing in front of it counts too; under a picture the before dropped at the top of the page comes back as well
  let lead = index === 0 ? Math.max(place.lead, 0) : 0;
  const next = index === 0 ? Math.max(place.lead + place.dropped, 0) : 0;
  let y = top;
  for (;;) {
    const { slots, until } = freeSlots(place.floats, { top: y, need, lead, next, extra, first: place.dropped > 0 }, place.column, modern);
    const edges: Edge[] = [];
    for (const s of slots) {
      // Rule `wrapping-indent`: the indent counts from the larger of the picture's edge and the paragraph's indent; the indent of the opening line goes to the leftmost piece in use
      const start = Math.max(s.left, Math.max(s.left, left) + (index + edges.length === 0 ? fromTwips(p.props.firstLine) : 0));
      const width = Math.min(s.right, right) - start;
      if (width >= NARROWEST || full(s)) edges.push({ start, width, beside: !full(s) && (modern || slots.length > 1), push: s.left === 0 || !modern ? 0 : s.right === place.column.width ? 1 : 0.5 });
    }
    if (edges.length > 0 || until === Infinity || until <= y) return { edges, top: y, until };
    lead = next;
    y = until;
  }
}

/** The rows from line number `fixed.length` on. */
export function setRows(p: Paragraph, context: Context, width: number, place: Place): Row[] {
  const from = place.fixed.length, modern = context.settings.mode >= 15;
  const edges: Edge[] = [...place.fixed];
  const set = (): SetLine[] => setParagraph(p, width, context, place.whole, edges);
  let lines = set();
  if (place.floats.every((f) => f.float.wrap === "none")) return lines.slice(from).map(asRow);
  const rows: Row[] = [];
  let y = place.top, at = from;
  while (at < lines.length && y < place.bottom) {
    // Before mode 15 a rectangular picture touches the line with what the multiplier adds as well
    const extra = modern ? 0 : Math.max(lines[at]!.box.height - lines[at]!.box.need, 0);
    let need = lines[at]!.box.need, parts: SetLine[] = [], top = y, from = y;
    for (let round = 0; round < 60; round++) {
      const free = edgesAt(p, at, place, from, need, extra, modern);
      top = free.top;
      edges.length = at;
      edges.push(...free.edges);
      lines = set();
      parts = lines.slice(at, at + Math.max(free.edges.length, 1));
      // No piece held even a word: the row goes down under the picture
      if (parts.every((l) => l.rule === "wrapping") && free.until > top && free.until < Infinity) { from = modern ? free.until : top + need; continue; }
      const own = Math.max(...parts.filter((l) => l.pieces.length > 0 || parts.length === 1).map((l) => l.box.need));
      if (own === need) break;
      need = own;
    }
    const stop = parts.findIndex((l) => l.end !== "wrap");
    if (stop >= 0) parts = parts.slice(0, stop + 1);
    const used = parts.filter((l) => l.pieces.length > 0), full = used.length > 0 ? used : parts;
    const skip = top - y, tallest = full.reduce((a, b) => (b.box.baseline > a.box.baseline ? b : a)), last = parts[parts.length - 1]!;
    const box = { height: Math.max(...full.map((l) => l.box.height)) + skip, need: Math.max(...full.map((l) => l.box.need)) + skip, baseline: tallest.box.baseline + skip };
    rows.push({ parts, box, notes: parts.flatMap((l) => l.notes), hyphen: last.hyphen, end: last.end });
    y += box.height;
    at += parts.length;
    edges.length = at;
  }
  return [...rows, ...lines.slice(at).map(asRow)];
}
