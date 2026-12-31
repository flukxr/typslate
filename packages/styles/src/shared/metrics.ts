/**
 * Widths of the characters of Times New Roman Bold, in thousandths of the
 * font size, read from the font. They tell whether a heading fits on one
 * line: one of several lines has single spacing.
 */
const WIDTHS: readonly (readonly [number, string])[] = [
  [250, " ,.\u00a0"],
  [278, "'/\\il"],
  [333, "!()-:;[]`fjt"],
  [389, "Is"],
  [402, "з"],
  [432, "э"],
  [444, "есёcerz"],
  [454, "г"],
  [491, "т"],
  [500, "абоух#$*0123456789?J_agovxy«»–"],
  [506, "д"],
  [528, "Зь"],
  [540, "вя"],
  [556, 'рSbdhknpqu"'],
  [562, "лч"],
  [570, "+<=>"],
  [576, "ийкнпц"],
  [583, "ъ"],
  [611, "РFP"],
  [636, "Г"],
  [667, "ВЕТЁБЬЭBELTZ"],
  [681, "м"],
  [690, "Дф"],
  [722, "АСХЯACDNRUVXYwКж"],
  [734, "УЧ"],
  [745, "Л"],
  [765, "юЪ"],
  [780, "ИЙНОПЦGHKOQы"],
  [833, "&m"],
  [844, "шщ"],
  [859, "Ф"],
  [944, "МM"],
  [985, "ЫЖ"],
  [1000, "%W—№"],
  [1110, "ШЩЮ"],
];

const WIDTH = new Map(
  WIDTHS.flatMap(([width, chars]) =>
    [...chars].map((char) => [char, width] as const),
  ),
);
/** For characters the table leaves out. */
const OTHER = 667;

/** Width of `text` in points, in Times New Roman Bold of `size`. */
export function boldWidth(text: string, size: number): number {
  let width = 0;
  for (const char of text) width += WIDTH.get(char) ?? OTHER;
  return (width * size) / 1000;
}
