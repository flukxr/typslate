/** Floating pictures: reading them from the DOCX, their place on the page and the pieces of lines left for the text. */
import type { Section } from "./document.ts";
import { fromEmu, fromTwips, PART } from "./units.ts";
import { child, children, int, type Node } from "./xml.ts";

export interface Axis { from: string; offset: number; align?: string }
export interface Float {
  /** The number of the paragraph's piece where the anchor stands. */
  at: number;
  width: number; height: number; x: Axis; y: Axis;
  dist: { top: number; bottom: number; left: number; right: number };
  wrap: "square" | "tight" | "top" | "none"; side: string;
  /** Whether it may cover other pictures (allowOverlap). */
  overlap: boolean;
  /** The contour in shares of the picture: 21600 is a whole side. */
  outline?: { x: number; y: number }[];
}
/** A picture's place on the page: x from the left edge of the sheet, y from the top of the text area. */
export interface Placed { float: Float; page: number; column: number; x: number; y: number }
/** A piece of a line free of pictures; its bounds are from the left edge of the column. */
export interface Slot { left: number; right: number }

/** Rule `wrapping-piece`: Word does not use a piece of a line narrower than a quarter of an inch. */
export const NARROWEST = 18 * PART;

export function readFloat(anchor: Node, at: number): Float | undefined {
  const extent = child(anchor, "extent")?.attrs;
  if (!extent) return undefined;
  const emu = (v: string | undefined): number => fromEmu(int(v) ?? 0);
  const kind = anchor.children.find((n) => n.name.startsWith("wrap"));
  const wrap = kind?.name === "wrapSquare" ? "square" : kind?.name === "wrapTopAndBottom" ? "top" : kind && kind.name !== "wrapNone" ? "tight" : "none";
  const axis = (name: string): Axis => {
    const node = child(anchor, name), align = child(node, "align")?.text;
    return { from: node?.attrs.relativeFrom ?? "column", offset: emu(child(node, "posOffset")?.text), ...(align ? { align } : {}) };
  };
  const polygon = child(kind, "wrapPolygon");
  const outline = [child(polygon, "start"), ...children(polygon, "lineTo")].flatMap((n) => (n ? [{ x: int(n.attrs.x) ?? 0, y: int(n.attrs.y) ?? 0 }] : []));
  const a = anchor.attrs;
  return {
    at, width: emu(extent.cx), height: emu(extent.cy), x: axis("positionH"), y: axis("positionV"), wrap, side: kind?.attrs.wrapText ?? "bothSides",
    overlap: a.allowOverlap !== "0" && a.allowOverlap !== "false",
    dist: { top: emu(a.distT), bottom: emu(a.distB), left: emu(a.distL), right: emu(a.distR) }, ...(outline.length > 2 ? { outline } : {}),
  };
}

/** The picture is placed from a paragraph or a line and pushes text aside: a place above the bottom of the page is looked for. */
export const flows = (f: Float): boolean => f.wrap !== "none" && (f.y.from === "paragraph" || f.y.from === "line");

/** Rule `wrapping-overlap`: a wrapped picture that may not cover others like it goes right next to the one in its way, on the right if it fits before `end` (the edge of the sheet, before mode 15 the edge of the text), else on the left (only from mode 15), else under it. */
export function apart(at: { x: number; y: number }, f: Float, others: readonly Placed[], end: number, modern: boolean): { x: number; y: number } {
  let { x, y } = at;
  if (f.wrap === "none") return at;
  for (let round = 0; round < 20; round++) {
    const hit = others.find((o) => o.float.wrap !== "none" && (!f.overlap || !o.float.overlap) && x < o.x + o.float.width && o.x < x + f.width && y < o.y + o.float.height && o.y < y + f.height);
    if (!hit) break;
    if (hit.x + hit.float.width + f.width <= end) x = hit.x + hit.float.width;
    else if (modern && hit.x >= f.width) x = hit.x - f.width;
    else { x = at.x; y = hit.y + hit.float.height; }
  }
  return { x, y };
}

const aligned = (axis: Axis, start: number, room: number, size: number): number =>
  axis.align === "center" ? start + (room - size) / 2 : axis.align === "right" || axis.align === "bottom" || axis.align === "outside" ? start + room - size
    : axis.align ? start : start + axis.offset;

/** `column` is the left edge and width of the column, `above` the height above the text area, `lowest` the place below which the picture does not go, `paragraph` and `line` the tops of the paragraph and the line. */
export function placeFloat(f: Float, s: Section, column: { left: number; width: number }, area: { above: number; height: number; lowest: number }, paragraph: number, line: number): { x: number; y: number } {
  const sheet = fromTwips(s.width), left = fromTwips(s.left), right = sheet - fromTwips(s.right);
  const [start, room] = f.x.from === "page" ? [0, sheet] : f.x.from === "margin" ? [left, right - left] : f.x.from === "leftMargin" || f.x.from === "insideMargin" ? [0, left]
    : f.x.from === "rightMargin" || f.x.from === "outsideMargin" ? [right, sheet - right] : [column.left, column.width];
  // Rule `wrapping-sheet`: sideways a picture stays on the sheet
  const x = Math.max(Math.min(aligned(f.x, start, room, f.width), sheet - f.width), 0);
  const paper = fromTwips(s.height), under = area.height;
  const [top, tall] = f.y.from === "page" ? [-area.above, paper] : f.y.from === "margin" ? [0, under] : f.y.from === "topMargin" || f.y.from === "insideMargin" ? [-area.above, area.above]
    : f.y.from === "bottomMargin" || f.y.from === "outsideMargin" ? [under, paper - area.above - under] : [f.y.from === "line" ? line : paragraph, 0];
  let y = aligned(f.y, top, tall, f.height);
  // Rule `wrapping-bottom`: a picture anchored to a paragraph does not cross the bottom of the text area (before mode 15, of the sheet) but moves up, though not above the paragraph itself
  if (flows(f)) y = Math.max(Math.min(y, area.lowest - f.height), Math.min(y, f.y.from === "line" ? line : paragraph), 0);
  return { x, y };
}

/** The line a place is looked for: `lead` is the spacing in front of it, `next` what that becomes when the picture moves the line, `extra` what the multiplier adds, `first` tells that the paragraph is at the top of the page and its before is dropped. */
export interface Berth { top: number; need: number; lead: number; next: number; extra: number; first: boolean }

/**
 * The edges of a picture, with its margins, across from the line; undefined when it does not touch the line. `until` is the top of the line right under it.
 * Rule `wrapping-before`: the spacing before a paragraph and the picture's margin add up, but at the top of a page the larger holds.
 */
function shadow(p: Placed, row: Berth, modern: boolean): { left: number; right: number; until: number } | undefined {
  const { float: f } = p;
  const at = f.wrap === "tight" ? f.outline?.map((q) => ({ x: p.x + (q.x / 21600) * f.width, y: p.y + (q.y / 21600) * f.height })) : undefined;
  const high = at ? Math.min(...at.map((q) => q.y)) : p.y, low = at ? Math.max(...at.map((q) => q.y)) : p.y + f.height;
  // Before mode 15 the top and bottom margins of a contour have no effect
  const above = at && !modern ? 0 : f.dist.top, below = at && !modern ? 0 : f.dist.bottom;
  // Before mode 15 a rectangular picture touches the line with what the multiplier adds as well
  const bottom = row.top + row.need + (modern || at ? 0 : row.extra), gap = (before: number): number => (row.first ? Math.max(below, before) : below + before), reach = gap(row.lead);
  if (low + reach <= row.top || high - above >= bottom) return undefined;
  const until = low + gap(row.next);
  if (!at) return { left: p.x - f.dist.left, right: p.x + f.width + f.dist.right, until };
  // Rule `wrapping-contour`: the outermost points of the contour within the height of the line count; the margins push it out on every side
  const from = Math.min(Math.max(row.top - reach, high), low), to = Math.max(Math.min(bottom + above, low), high);
  const seen: number[] = [];
  at.forEach((a, i) => {
    const b = at[(i + 1) % at.length]!;
    if (a.y >= from && a.y <= to) seen.push(a.x);
    for (const y of [from, to]) if ((a.y - y) * (b.y - y) < 0) seen.push(a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y));
  });
  return seen.length === 0 ? undefined : { left: Math.min(...seen) - f.dist.left, right: Math.max(...seen) + f.dist.right, until };
}

/**
 * Rule `wrapping`: a picture touches a line when it crosses its height without what the multiplier adds.
 * Returns the free pieces of the column from left to right, and the top of the line if it is moved down.
 */
export function freeSlots(floats: readonly Placed[], row: Berth, column: { left: number; width: number }, modern: boolean): { slots: Slot[]; until: number } {
  const end = column.left + column.width;
  let slots: Slot[] = [{ left: 0, right: column.width }], until = Infinity, steps = false;
  for (const p of floats) {
    if (p.float.wrap === "none") continue;
    const s = shadow(p, row, modern);
    if (!s || s.right <= column.left || s.left >= end) continue;
    // Rule `wrapping-step`: past a picture wrapped by its contour the line goes down in steps of its height with before, past a rectangular one right under it
    steps ||= p.float.wrap === "tight";
    until = Math.min(until, s.until);
    // With equal sides the text goes on the right; a hundredth of a point is slack for rounding
    const side = p.float.side === "largest" ? (s.left - column.left > end - s.right + PART / 100 ? "left" : "right") : p.float.side;
    const from = (p.float.wrap === "top" || side === "right" ? column.left : s.left) - column.left;
    const to = (p.float.wrap === "top" || side === "left" ? end : s.right) - column.left;
    slots = slots.flatMap((q) => [{ left: q.left, right: Math.min(q.right, from) }, { left: Math.max(q.left, to), right: q.right }].filter((k) => k.right > k.left));
  }
  return { slots, until: steps ? row.top - row.lead + row.need + 2 * row.next : until };
}
