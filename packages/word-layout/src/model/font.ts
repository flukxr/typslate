/** The tables of a font that layout depends on: head, hhea, hmtx, cmap, OS/2, kern or GPOS. */
import { readPairs, type Pairs } from "./kern.ts";
import { PART } from "./units.ts";

export interface Vertical {
  unitsPerEm: number;
  hhea: { ascent: number; descent: number; lineGap: number };
  win: { ascent: number; descent: number };
  typo: { ascent: number; descent: number; lineGap: number };
  useTypo: boolean;
}

/** The heights of a single line in font units. */
export interface SingleLine { unitsPerEm: number; top: number; bottom: number }

/**
 * Rule `single-line-height`. The height is the larger of the hhea and win lines, and with the flag
 * USE_TYPO_METRICS the typo line. The top comes from hhea with its lineGap or, when winAscent
 * is larger than hhea.ascent (Calibri, Consolas), from win; the rest is under the baseline.
 */
export function singleLine(v: Vertical): SingleLine {
  if (v.useTypo) {
    const bottom = Math.abs(v.typo.descent);
    return { unitsPerEm: v.unitsPerEm, top: v.typo.ascent + Math.max(v.typo.lineGap, 0), bottom };
  }
  const gap = Math.max(v.hhea.lineGap, 0);
  const hhea = v.hhea.ascent + Math.abs(v.hhea.descent) + gap;
  const win = v.win.ascent + v.win.descent;
  const top = v.hhea.ascent >= v.win.ascent ? v.hhea.ascent + gap : v.win.ascent + Math.max(0, hhea - win);
  return { unitsPerEm: v.unitsPerEm, top, bottom: Math.max(hhea, win) - top };
}

export class Font {
  readonly vertical: Vertical;
  private readonly advances: Uint16Array;
  private readonly glyphs: Map<number, number>;
  private readonly pairs: Pairs;
  /** The em of the file itself: widths go by it even when the heights are given from another font. */
  private readonly widthEm: number;

  /** `index` is the number of the font in a .ttc collection. */
  constructor(data: Uint8Array, vertical?: Partial<Vertical>, index = 0) {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const base = view.getUint32(0) === 0x74746366 ? view.getUint32(12 + 4 * index) : 0; // ttcf
    const tables = new Map<string, number>();
    for (let i = 0; i < view.getUint16(base + 4); i++) {
      const at = base + 12 + i * 16;
      tables.set(String.fromCharCode(...data.subarray(at, at + 4)), view.getUint32(at + 8));
    }
    const at = (tag: string): number => {
      const found = tables.get(tag);
      if (found === undefined) throw new Error(`the font has no table ${tag}`);
      return found;
    };
    const hhea = at("hhea"), os2 = at("OS/2"), hmtx = at("hmtx");
    this.widthEm = view.getUint16(at("head") + 18);
    this.vertical = {
      unitsPerEm: this.widthEm,
      hhea: { ascent: view.getInt16(hhea + 4), descent: view.getInt16(hhea + 6), lineGap: view.getInt16(hhea + 8) },
      typo: { ascent: view.getInt16(os2 + 68), descent: view.getInt16(os2 + 70), lineGap: view.getInt16(os2 + 72) },
      win: { ascent: view.getUint16(os2 + 74), descent: view.getUint16(os2 + 76) },
      useTypo: (view.getUint16(os2 + 62) & 128) !== 0,
      ...vertical,
    };
    const count = view.getUint16(hhea + 34);
    this.advances = new Uint16Array(count);
    for (let i = 0; i < count; i++) this.advances[i] = view.getUint16(hmtx + i * 4);
    this.average = view.getInt16(os2 + 2);
    this.eastern = view.getUint16(os2) > 0 && ((view.getUint32(os2 + 78) >>> 17) & 31) !== 0;
    this.glyphs = readCmap(view, at("cmap"));
    this.pairs = readPairs(view, tables.get("kern"), tables.get("GPOS"));
  }

  /** The average width of a character from OS/2, font units. */
  readonly average: number;
  /** Whether OS/2 of the font has any East Asian code page. */
  readonly eastern: boolean;

  has(code: number): boolean { return this.glyphs.has(code); }

  advanceUnits(code: number): number {
    const glyph = this.glyphs.get(code) ?? 0;
    return this.advances[Math.min(glyph, this.advances.length - 1)] ?? 0;
  }

  /** Rule `glyph-width`: the width of a character without hinting, cut down to whole 1/4096 pt. */
  advance(code: number, halfPoints: number): number {
    return Math.floor((this.advanceUnits(code) * halfPoints * PART) / (2 * this.widthEm));
  }

  /** A width in font units turned into 1/4096 pt. */
  advanceOf(units: number, halfPoints: number): number { return Math.floor((units * halfPoints * PART) / (2 * this.widthEm)); }

  /** Rule `kerning`: how far the character `right` shifts after the character `left`, 1/4096 pt. */
  kern(left: number, right: number, halfPoints: number): number {
    const units = this.pairs(this.glyphs.get(left) ?? 0, this.glyphs.get(right) ?? 0);
    return Math.floor((units * halfPoints * PART) / (2 * this.widthEm));
  }
}

export function readCmap(view: DataView, cmap: number): Map<number, number> {
  const map = new Map<number, number>();
  let best = -1, rank = -1;
  for (let i = 0; i < view.getUint16(cmap + 2); i++) {
    const platform = view.getUint16(cmap + 4 + i * 8), encoding = view.getUint16(cmap + 6 + i * 8);
    const offset = cmap + view.getUint32(cmap + 8 + i * 8);
    const format = view.getUint16(offset);
    if (format !== 4 && format !== 12) continue;
    const r = format === 12 ? 3 : platform === 3 && encoding === 1 ? 2 : 1;
    if (r > rank) { rank = r; best = offset; }
  }
  if (best < 0) return map;
  if (view.getUint16(best) === 12) {
    for (let i = 0; i < view.getUint32(best + 12); i++) {
      const g = best + 16 + i * 12;
      const first = view.getUint32(g), last = view.getUint32(g + 4), glyph = view.getUint32(g + 8);
      for (let c = first; c <= last; c++) map.set(c, glyph + c - first);
    }
    return map;
  }
  const segments = view.getUint16(best + 6) / 2;
  for (let i = 0; i < segments; i++) {
    const last = view.getUint16(best + 14 + i * 2);
    const first = view.getUint16(best + 16 + segments * 2 + i * 2);
    const delta = view.getUint16(best + 16 + segments * 4 + i * 2);
    const rangeAt = best + 16 + segments * 6 + i * 2;
    const range = view.getUint16(rangeAt);
    for (let c = first; c <= last && c !== 0xffff; c++) {
      let glyph = range === 0 ? c : view.getUint16(rangeAt + range + (c - first) * 2);
      if (glyph !== 0) glyph = (glyph + delta) & 0xffff;
      if (glyph !== 0) map.set(c, glyph);
    }
  }
  return map;
}
