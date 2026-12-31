/**
 * East Asian typesetting. Rule `east-enabled`: Word turns it on when `docDefaults` has
 * an East Asian font or a reference to the theme; the languages set in Office do not matter (measured).
 * Without it there are no gaps, no stretching between ideographs and no marks past the edge of a line.
 */
import type { Library } from "./library.ts";
import type { Piece } from "./pieces.ts";
import type { ParaProps } from "./props.ts";
import { bans, isKorean } from "./marks.ts";
import { PART } from "./units.ts";
import { child, type Node } from "./xml.ts";

export function eastLayout(defaults: Node | undefined, fonts: Library): boolean {
  const own = child(defaults, "rFonts")?.attrs;
  if (own?.eastAsiaTheme) return true;
  return own?.eastAsia !== undefined && fonts.isEastern(own.eastAsia);
}

/** Ideographs, kana and hangul. Punctuation, «々», «〇» and «ー» are not here: there is never a gap next to them. */
const WIDE = /[\u3041-\u3096\u30A1-\u30FA\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7A3\uF900-\uFAFF]/;

/**
 * Rule `east-gap`: between an ideograph and a letter (`autoSpaceDE`) or a digit (`autoSpaceDN`) not set in
 * the East Asian font stands a gap: in front of the letter a quarter of the ideograph's size, after it half the average
 * width of the characters of its font (`xAvgCharWidth`). There is none at the start and at the end of a line.
 */
export function addGaps(pieces: Piece[], props: ParaProps): void {
  const narrow = (p: Piece): boolean => !p.east && ((props.autoSpaceDE && /\p{L}/u.test(p.ch)) || (props.autoSpaceDN && /\p{Nd}/u.test(p.ch)));
  for (let i = 1; i < pieces.length; i++) {
    const a = pieces[i - 1]!, b = pieces[i]!;
    if (a.kind !== "char" || b.kind !== "char") continue;
    const wide = WIDE.test(a.ch) && narrow(b) && !WIDE.test(b.ch) ? a : WIDE.test(b.ch) && narrow(a) && !WIDE.test(a.ch) ? b : undefined;
    if (wide) pieces[i] = { ...b, gap: wide === a ? Math.floor((a.halfPoints! * PART) / 8) : Math.floor(a.font!.advanceOf(a.font!.average, a.halfPoints!) / 2) };
  }
}

/** What a line can give and take, 1/4096 pt: `give` is the limit of shrinking, `take` the measure of stretching. */
export interface Elastic { give: number; take: number }

/**
 * Rule `east-elasticity`: a gap shrinks to a half and stretches by its own width, the joint of two
 * East Asian characters stretches by 1/64 of the size, a punctuation mark halves with `characterSpacingControl`.
 */
export function elasticity(p: Piece, before: Piece | undefined, compress: boolean): Elastic {
  let give = 0, take = 0;
  if (before && p.gap) { give += p.gap / 2; take += p.gap; }
  else if (before?.east && p.east && p.kind === "char") take += (p.halfPoints! * PART) / 128;
  if (compress && p.east && bans(p.run?.eastLang ?? "")?.soft.has(p.ch)) give += p.width / 2;
  return { give, take };
}

/**
 * Rule `east-cost`: a word is squeezed in when shrinking, as a share of its limit, is no more than the stretch of the line
 * without it. A space takes part as usual: it shrinks by a quarter and stretches by a half.
 */
export const worthSqueezing = (over: number, slack: number, give: number, take: number): boolean =>
  over <= give && (take <= 0 || over * take <= slack * give);

/** Rule `top-mark`: with `topLinePunct` an opening mark halves at the start of a line, but not in Korean. */
export const topTrim = (p: Piece): number => (p.east && !isKorean(p.run?.eastLang ?? "") && bans(p.run?.eastLang ?? "")?.last.has(p.ch) ? p.width / 2 : 0);

/** Rule `hanging-mark`: how far a word may run past the edge with the mark that ends it. */
export function overhang(word: readonly Piece[]): number {
  const last = word[word.length - 1]!;
  return last.kind === "char" && bans(last.run?.eastLang ?? "")?.hang.has(last.ch) ? last.width : 0;
}
