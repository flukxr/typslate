/** The height of a line and the room it needs at the bottom of a page. */
import { singleLine, type Font } from "./font.ts";
import type { Piece } from "./pieces.ts";
import type { LineRule, RunProps } from "./props.ts";
import { PART, fromTwips, halfUp } from "./units.ts";

export interface Extent { top: number; bottom: number }
export interface LineBox {
  /** The step to the next line. */
  height: number;
  /** How much room above the edge of the page the line really needs: what the multiplier adds is not needed. */
  need: number;
  baseline: number;
}

/** Rule `single-line-height`: the top and bottom of a single line of the font in 1/4096 pt. */
export function extentOf(font: Font, halfPoints: number): Extent {
  const s = singleLine(font.vertical);
  const scaled = (units: number): number => (units * halfPoints * PART) / (2 * s.unitsPerEm);
  return { top: scaled(s.top), bottom: scaled(s.bottom) };
}

/** The share of an exact spacing above the baseline (rule `spacing-exact`). */
export const EXACT_ABOVE = 4 / 5;

export function lineBox(
  pieces: readonly Piece[],
  mark: { font: Font; run: RunProps },
  spacing: { line: number; lineRule: LineRule },
): LineBox {
  if (spacing.lineRule === "exact") {
    const h = fromTwips(spacing.line);
    return { height: h, need: h, baseline: h * EXACT_ABOVE };
  }
  // Spaces and tabs give the height only when the line holds nothing else
  const text = pieces.filter((p) => p.font && p.kind === "char");
  const maths = pieces.filter((p) => p.kind === "math");
  const objects = pieces.filter((p) => p.kind === "object");
  // Rule `number-height`: the number of a list raises the top of the line but does not lower its bottom
  const own = text.filter((p) => !p.label), label = text.filter((p) => p.label);
  const body: Extent[] = own.length > 0 ? unique(own) : [extentOf(mark.font, mark.run.halfPoints)];
  // Rule `formula-multiplier`: a line of Cambria Math takes part in the line as text, and the multiplier acts on it too
  for (const p of maths) if (p.lent && p.halfPoints) body.push({ top: p.lent.top * p.halfPoints, bottom: p.lent.bottom * p.halfPoints });
  const plainBottom = Math.max(...body.map((f) => f.bottom));
  const faces: Extent[] = [...body, ...unique(label).map((f) => ({ top: f.top, bottom: Math.min(f.bottom, plainBottom) }))];
  const plainTop = Math.max(...faces.map((f) => f.top));
  const largest = Math.max(...body.map((f) => f.top + f.bottom));
  // Rule `raised-text`: raised and lowered text (w:position) spreads the line once
  const shifted = own.length > 0 ? own.map((p) => shift(p)) : [{ top: plainTop, bottom: plainBottom }];
  // Rule `formula-height`: a formula spreads the line up and down, and the multiplier does not act on what it adds
  const top = Math.max(plainTop, ...shifted.map((f) => f.top), ...maths.map((p) => p.ascent ?? 0));
  const bottom = Math.max(plainBottom, ...shifted.map((f) => f.bottom), ...maths.map((p) => p.descent ?? 0));
  const single = plainTop + plainBottom;
  const extra = top - plainTop + (bottom - plainBottom);

  // Rule `inline-object`: an object stands on the baseline; the bottom of the text stays under it, if there is text
  const objectTop = Math.max(0, ...objects.map((o) => o.ascent ?? 0));
  const objectBottom = Math.max(0, ...objects.map((o) => o.descent ?? 0));
  const alone = objects.length > 0 && text.length === 0;
  const room = objects.length === 0 ? 0 : objectTop + Math.max(objectBottom, alone ? 0 : bottom);
  const excess = Math.max(0, room - (top + bottom));
  const natural = single + extra + excess;

  if (spacing.lineRule === "atLeast") {
    const h = Math.max(fromTwips(spacing.line), halfUp(natural));
    const under = alone && excess > 0 ? objectBottom : bottom;
    return { height: h, need: h, baseline: h - under };
  }
  const n = spacing.line;
  // Rule `mixed-height`: a multiplier above 1 multiplies the tallest line of a single font,
  // and the difference between it and the common top and bottom is added once
  const once = n > 240 ? single - largest : 0;
  const height = halfUp(((single - once) * n) / 240) + halfUp(once + extra + excess);
  const need = n < 240 && excess === 0 ? height : natural;
  const baseline = n < 240 && excess === 0 ? height - halfUp((bottom * n) / 240) : excess > 0 && alone ? objectTop : Math.max(top, objectTop);
  return { height, need, baseline };
}

function unique(text: readonly Piece[]): Extent[] {
  const seen = new Map<string, Extent>();
  for (const p of text) {
    const hp = p.run!.halfPoints; // a script stands in a line of the full size and does not change it
    if (p.lent) seen.set(`${hp}:lent`, { top: p.lent.top * hp, bottom: p.lent.bottom * hp });
    const v = p.font!.vertical;
    const key = `${hp}:${v.unitsPerEm}:${v.hhea.ascent}:${v.hhea.descent}:${v.win.ascent}:${v.hhea.lineGap}`;
    if (!seen.has(key)) seen.set(key, extentOf(p.font!, hp));
  }
  return [...seen.values()];
}

function shift(p: Piece): Extent {
  const e = extentOf(p.font!, p.run!.halfPoints);
  const by = (p.run!.position * PART) / 2;
  return { top: e.top + by, bottom: e.bottom - by };
}
