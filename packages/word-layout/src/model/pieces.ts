/** The text of a paragraph as a chain of pieces: characters with their widths, spaces, tabs, objects, breaks. */
import type { Library } from "./library.ts";
import type { Font } from "./font.ts";
import type { RunProps } from "./props.ts";
import { slotOf } from "./slots.ts";
import { fromTwips, PART } from "./units.ts";

export type Kind = "char" | "space" | "tab" | "break" | "page" | "column" | "object" | "math" | "note";
export interface Piece {
  kind: Kind; ch: string; width: number; run?: RunProps; font?: Font;
  /** The size of the glyph in half-points: scripts and small capitals are smaller than the text. */
  halfPoints?: number;
  /** The height of an object in the line: above and below the baseline. */
  ascent?: number; descent?: number;
  note?: string;
  /** A character from a substitute font: the top and bottom of its line in parts per half-point of size. */
  lent?: { top: number; bottom: number };
  /** A piece of the number of a list: it raises the top of the line but does not lower its bottom. */
  label?: boolean;
  /** The character is set in the font `w:eastAsia`. */
  east?: boolean;
  /** The gap in front of the character unless it starts the line (rule `east-gap`). */
  gap?: number;
  /** The line can break after this piece of a formula. */
  breakAfter?: boolean;
}

/** Rule `script-size`: the size of a script by OS/2 of the font; about 0.65 for Times New Roman, Arial and the like. */
export const SCRIPT_SHARE = 0.65;

export const scriptHalfPoints = (hp: number): number => Math.max(1, Math.round(hp * SCRIPT_SHARE));

/** Characters without width: the soft hyphen and control characters (rule `invisible-characters`). */
const HOLLOW = new Set(["\u00AD", "\u200B", "\u200C", "\u200D", "\u2060", "\uFEFF"]);

/** The width of a character with the scale and spacing of the run. The hyphen gets them too (rule `hyphen-spacing`). */
export const stretched = (own: number, run: RunProps): number => Math.floor((own * run.scale) / 100) + fromTwips(run.spacing);

/** Rule `small-caps`: in small capitals small letters and the space are set at round(0.8·size) in half-points, signs and digits at the full size. */
export function charPieces(text: string, run: RunProps, fonts: Library): Piece[] {
  const out: Piece[] = [];
  const base = run.script === "baseline" ? run.halfPoints : scriptHalfPoints(run.halfPoints);
  for (const raw of run.caps || run.smallCaps ? [...text].flatMap((c) => [...c.toUpperCase()].map((u) => [u, c !== u || c === " "] as const)) : [...text].map((c) => [c, false] as const)) {
    const [ch, lowered] = raw;
    const halfPoints = lowered && run.smallCaps && !run.caps ? Math.round(base * 0.8) : base;
    const spot = ch.codePointAt(0)!, slot = slotOf(spot, run), font = fonts.faceFor(spot === 0x2011 ? 0x2d : spot, run[slot], run.bold, run.italic);
    if (HOLLOW.has(ch)) { out.push({ kind: "char", ch, width: 0, run, font, halfPoints }); continue; }
    const code = ch === "\u2011" && !font.has(0x2011) ? 0x2d : spot;
    // Rule `maths-fallback`: the font lacks the character, so the width comes from Cambria Math, which has nearly all the signs of formulas
    const math = font.has(code) ? undefined : fonts.math();
    const own = math?.has(code) ? Math.floor((math.advance(code) * halfPoints * PART) / (2 * math.unitsPerEm)) : font.advance(code, halfPoints);
    const width = stretched(own, run);
    out.push({ kind: ch === " " || ch === "\u3000" ? "space" : "char", ch, width, run, font, halfPoints, ...(slot === "eastFont" ? { east: true } : {}), ...(math?.has(code) ? { lent: { top: (math.ascent * PART) / (2 * math.unitsPerEm), bottom: (math.descent * PART) / (2 * math.unitsPerEm) } } : {}) });
  }
  return out;
}

/**
 * Rule `kerning`: with `w:kern` not above the size, neighbouring characters of the same font and size shift
 * by the pairs of the font; the space takes part in pairs too. Without `w:kern` and at 0 pairs have no effect.
 */
export function kernPieces(pieces: Piece[]): Piece[] {
  for (let i = 0; i + 1 < pieces.length; i++) {
    const a = pieces[i]!, b = pieces[i + 1]!;
    const need = a.run?.kern ?? 0;
    if (need === 0 || !a.font || a.font !== b.font || a.halfPoints !== b.halfPoints || a.run!.halfPoints < need || !b.run?.kern) continue;
    if ((a.kind !== "char" && a.kind !== "space") || (b.kind !== "char" && b.kind !== "space") || !a.ch || !b.ch) continue;
    const by = a.font.kern(a.ch.codePointAt(0)!, b.ch.codePointAt(0)!, a.halfPoints!);
    if (by !== 0) pieces[i] = { ...a, width: a.width + Math.floor((by * a.run!.scale) / 100) };
  }
  return pieces;
}
