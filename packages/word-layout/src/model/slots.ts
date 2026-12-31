/**
 * Rule `font-slot`: which of the fonts of `w:rFonts` sets a character (measured). Up to U+007E `ascii`,
 * then up to U+2E7F `hAnsi`, from U+2E80 `eastAsia`. With `w:hint="eastAsia"` the characters of `HINTED` go to
 * `eastAsia` too, and with Chinese the letters of pinyin join them. The language changes nothing else.
 */
import type { RunProps } from "./props.ts";

type Range = readonly [first: number, last: number];
const inside = (code: number, ranges: readonly Range[]): boolean => ranges.some(([a, b]) => code >= a && code <= b);

/** Letters and signs past U+2E80 that still belong to `hAnsi`: Lisu, Vai, Bamum, Phags-pa, ligatures. */
const HIGH: readonly Range[] = [[0xa4d0, 0xabff], [0xfb00, 0xfb1c], [0xfffc, 0xfffd]];
const HINTED: readonly Range[] = [
  [0xa1, 0xa1], [0xa4, 0xa4], [0xa7, 0xa8], [0xaa, 0xaa], [0xad, 0xad], [0xaf, 0xb4], [0xb6, 0xba], [0xbc, 0xbf], [0xd7, 0xd7], [0xf7, 0xf7],
  [0x100, 0x2af], [0x2c6, 0x2dd], [0x370, 0x3cf], [0x400, 0x4ff], [0x2010, 0x2bff],
];
const PINYIN: readonly Range[] = [[0xe0, 0xe1], [0xe8, 0xea], [0xec, 0xed], [0xf2, 0xf3], [0xf9, 0xfa], [0xfc, 0xfc]];

export function slotOf(code: number, run: RunProps): "font" | "highFont" | "eastFont" {
  if (code < 0x7f) return "font";
  if (code >= 0x2e80) return inside(code, HIGH) ? "highFont" : "eastFont";
  const hinted = run.eastHint && (inside(code, HINTED) || (/^zh/i.test(run.eastLang) && inside(code, PINYIN)));
  return hinted ? "eastFont" : "highFont";
}

/**
 * Rule `font-fallback`: what Word on the computer measured sets a character with that the font lacks. For ideographs
 * Word takes different fonts depending on the neighbours, all of one width, the size, so here is a list in order.
 */
const SUBSTITUTES: readonly (readonly [Range, readonly string[]])[] = [
  [[0x0e00, 0x0eff], ["Leelawadee UI"]], [[0x0f00, 0x0fff], ["Microsoft Himalaya"]], [[0x1000, 0x109f], ["Myanmar Text"]],
  [[0x10a0, 0x10ff], ["Sylfaen"]], [[0x1100, 0x11ff], ["Malgun Gothic"]], [[0x1200, 0x139f], ["Ebrima"]],
  [[0x13a0, 0x167f], ["Gadugi"]], [[0x1780, 0x17ff], ["Leelawadee UI"]], [[0x1800, 0x18af], ["Mongolian Baiti"]],
  [[0x2e80, 0x2fdf], ["Yu Gothic"]], [[0x3130, 0x318f], ["Malgun Gothic"]], [[0xa000, 0xa4cf], ["Microsoft Yi Baiti"]],
  [[0xac00, 0xd7ff], ["Malgun Gothic"]],
  [[0x2ff0, 0xffef], ["MS Mincho", "MS Gothic", "Microsoft JhengHei", "Malgun Gothic", "Microsoft YaHei", "Yu Gothic"]],
];
export const substitutes = (code: number): readonly string[] => SUBSTITUTES.find(([[a, b]]) => code >= a && code <= b)?.[1] ?? [];
