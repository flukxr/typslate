import { readMathGlyphs, type Corner } from "./mathglyphs.ts";

/** The metrics of a maths font: constants of the MATH table, ink and variants of characters. */
export interface MathFont {
  unitsPerEm: number;
  constants: Record<string, number>;
  /** The heights of a line by typo: Cambria Math has USE_TYPO_METRICS on. */
  ascent: number; descent: number;
  has(code: number): boolean;
  /** The width of a character; `level` is the depth of the script, scripts have glyphs of their own. */
  advance(code: number, level?: number): number;
  slant(code: number, level: number): number;
  cut(code: number, level: number, corner: Corner, height: number): number;
  /** The ink of a character: top and bottom (the bottom is negative when the character descends). */
  ink(code: number, level?: number): readonly [number, number];
  /** The heights of the vertical variants of a character, ascending, without the base one. */
  variants(code: number): readonly number[];
  /** The width of the variant of a character not lower than `height`. */
  wide(code: number, height: number): number;
}

/** The order of the fields of MathConstants by the OpenType specification: four plain numbers, then MathValueRecords. */
const PLAIN = ["ScriptPercentScaleDown", "ScriptScriptPercentScaleDown", "DelimitedSubFormulaMinHeight", "DisplayOperatorMinHeight"];
const RECORDS = ["MathLeading", "AxisHeight", "AccentBaseHeight", "FlattenedAccentBaseHeight", "SubscriptShiftDown", "SubscriptTopMax",
  "SubscriptBaselineDropMin", "SuperscriptShiftUp", "SuperscriptShiftUpCramped", "SuperscriptBottomMin", "SuperscriptBaselineDropMax",
  "SubSuperscriptGapMin", "SuperscriptBottomMaxWithSubscript", "SpaceAfterScript", "UpperLimitGapMin", "UpperLimitBaselineRiseMin",
  "LowerLimitGapMin", "LowerLimitBaselineDropMin", "StackTopShiftUp", "StackTopDisplayStyleShiftUp", "StackBottomShiftDown",
  "StackBottomDisplayStyleShiftDown", "StackGapMin", "StackDisplayStyleGapMin", "StretchStackTopShiftUp", "StretchStackBottomShiftDown",
  "StretchStackGapAboveMin", "StretchStackGapBelowMin", "FractionNumeratorShiftUp", "FractionNumeratorDisplayStyleShiftUp",
  "FractionDenominatorShiftDown", "FractionDenominatorDisplayStyleShiftDown", "FractionNumeratorGapMin", "FractionNumDisplayStyleGapMin",
  "FractionRuleThickness", "FractionDenominatorGapMin", "FractionDenomDisplayStyleGapMin", "SkewedFractionHorizontalGap",
  "SkewedFractionVerticalGap", "OverbarVerticalGap", "OverbarRuleThickness", "OverbarExtraAscender", "UnderbarVerticalGap",
  "UnderbarRuleThickness", "UnderbarExtraDescender", "RadicalVerticalGap", "RadicalDisplayStyleVerticalGap", "RadicalRuleThickness",
  "RadicalExtraAscender", "RadicalKernBeforeDegree", "RadicalKernAfterDegree"];

/** Reads the font from a file. `index` is its number in a collection: Cambria Math is number 1 in cambria.ttc. */
export function readMathFont(data: Uint8Array, index: number, readCmap: (view: DataView, at: number) => Map<number, number>): MathFont {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const base = view.getUint32(0) === 0x74746366 ? view.getUint32(12 + index * 4) : 0;
  const tables = new Map<string, number>();
  for (let i = 0; i < view.getUint16(base + 4); i++) {
    const at = base + 12 + i * 16;
    tables.set(String.fromCharCode(...data.subarray(at, at + 4)), view.getUint32(at + 8));
  }
  const at = (tag: string): number => {
    const found = tables.get(tag);
    if (found === undefined) throw new Error(`the maths font has no table ${tag}`);
    return found;
  };
  const math = at("MATH"), os2 = at("OS/2"), hmtx = at("hmtx"), glyf = at("glyf"), loca = at("loca");
  const constantsAt = math + view.getUint16(math + 4);
  const constants: Record<string, number> = {};
  PLAIN.forEach((name, i) => { constants[name] = view.getInt16(constantsAt + i * 2); });
  RECORDS.forEach((name, i) => { constants[name] = view.getInt16(constantsAt + 8 + i * 4); });
  constants.RadicalDegreeBottomRaisePercent = view.getInt16(constantsAt + 8 + RECORDS.length * 4);
  const long = view.getInt16(at("head") + 50) === 1;
  const count = view.getUint16(at("hhea") + 34);
  const cmap = readCmap(view, at("cmap"));
  const glyphInk = (glyph: number): readonly [number, number] => {
    const from = long ? view.getUint32(loca + glyph * 4) : view.getUint16(loca + glyph * 2) * 2;
    const to = long ? view.getUint32(loca + glyph * 4 + 4) : view.getUint16(loca + glyph * 2 + 2) * 2;
    return from === to ? [0, 0] : [view.getInt16(glyf + from + 8), view.getInt16(glyf + from + 4)];
  };
  const glyphs = readMathGlyphs(view, math, tables.get("GSUB"));
  const glyph = (code: number, level = 0): number => glyphs.script(cmap.get(code) ?? 0, level);
  const variants = readVariants(view, math + view.getUint16(math + 8));
  return {
    unitsPerEm: view.getUint16(at("head") + 18), constants,
    ascent: view.getInt16(os2 + 68) + Math.max(view.getInt16(os2 + 72), 0), descent: Math.abs(view.getInt16(os2 + 70)),
    has: (code) => cmap.has(code),
    advance: (code, level) => view.getUint16(hmtx + Math.min(glyph(code, level), count - 1) * 4),
    slant: (code, level) => glyphs.slant(glyph(code, level)),
    cut: (code, level, corner, height) => glyphs.cut(glyph(code, level), corner, height),
    ink: (code, level) => glyphInk(glyph(code, level)),
    variants: (code) => variants.get(cmap.get(code) ?? -1)?.map((v) => v.height) ?? [],
    wide: (code, height) => {
      const all = variants.get(cmap.get(code) ?? -1) ?? [], found = all.find((v) => v.height >= height) ?? all[all.length - 1];
      return view.getUint16(hmtx + Math.min(found?.glyph ?? cmap.get(code) ?? 0, count - 1) * 4);
    },
  };
}

function readVariants(view: DataView, at: number): Map<number, { glyph: number; height: number }[]> {
  const out = new Map<number, { glyph: number; height: number }[]>();
  const coverage = at + view.getUint16(at + 2), count = view.getUint16(at + 6);
  const glyphs: number[] = [];
  if (view.getUint16(coverage) === 1) for (let i = 0; i < view.getUint16(coverage + 2); i++) glyphs.push(view.getUint16(coverage + 4 + i * 2));
  else for (let i = 0; i < view.getUint16(coverage + 2); i++)
    for (let g = view.getUint16(coverage + 4 + i * 6); g <= view.getUint16(coverage + 6 + i * 6); g++) glyphs.push(g);
  for (let i = 0; i < count; i++) {
    const c = at + view.getUint16(at + 10 + i * 2);
    out.set(glyphs[i]!, Array.from({ length: view.getUint16(c + 2) }, (_, k) => ({ glyph: view.getUint16(c + 4 + k * 4), height: view.getUint16(c + 4 + k * 4 + 2) })));
  }
  return out;
}
