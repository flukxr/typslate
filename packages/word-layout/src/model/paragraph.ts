/** A paragraph laid out in lines with their heights: all a page needs, without its place there. */
import { breakLines, type Edge, type Frame, type Hyphens, type Line } from "./lines.ts";
import { lineBox, type LineBox } from "./height.ts";
import type { Library } from "./library.ts";
import type { Paragraph } from "./document.ts";
import { stretched, type Piece } from "./pieces.ts";
import type { Settings } from "./settings.ts";
import { fromTwips } from "./units.ts";

export interface SetLine extends Line { box: LineBox; notes: string[]; edge: Edge;
  /** The shift of a single word to the right, see `wrapping-single-word`. */
  pushed?: number;
}
export interface Context {
  fonts: Library; settings: Settings;
  /** Where a word can be hyphenated, by language; without the function there is no hyphenation. */
  hyphenate?: (word: string, lang: string) => number[];
}

/** Rule `hyphen-zone`: in mode 15 Word does not read the zone from the document, 360 twips hold (code of others, disputed). */
const MODERN_ZONE = 360;
const JUSTIFIED = new Set(["both", "distribute"]);

/** `width` is the width of a column or a cell in twips. */
export function setParagraph(p: Paragraph, width: number, context: Context, whole?: ReadonlySet<number>, edges?: readonly Edge[]): SetLine[] {
  const { settings, fonts } = context;
  const { props } = p;
  const pieces: Piece[] = [];
  const tabs = [...props.tabs];
  if (p.label) {
    pieces.push(...p.label.pieces);
    const run = p.label.pieces[0]?.run ?? p.mark;
    const blank = { width: 0, run, font: fonts.face(run.font, run.bold, run.italic), halfPoints: run.halfPoints };
    if (p.label.suffix === "tab") pieces.push({ ...blank, kind: "tab", ch: "\t" });
    if (p.label.suffix === "space") pieces.push({ ...blank, kind: "space", ch: " ", width: blank.font.advance(32, run.halfPoints) });
  }
  // Rule `hanging-indent`: the left indent serves as a tab stop when the opening line starts to the left of it
  if (props.firstLine < 0 && !tabs.some((t) => t.pos === props.left)) {
    tabs.push({ kind: "left", pos: props.left });
    tabs.sort((a, b) => a.pos - b.pos);
  }
  pieces.push(...p.pieces);
  const hyphens: Hyphens | undefined =
    settings.autoHyphenation && context.hyphenate && !props.suppressHyphens
      ? { points: context.hyphenate, limit: settings.hyphenLimit, caps: settings.hyphenateCaps, zone: fromTwips(settings.mode >= 15 ? MODERN_ZONE : settings.hyphenZone) }
      : undefined;
  const frame: Frame = {
    first: fromTwips(width - props.left - props.right - props.firstLine),
    rest: fromTwips(width - props.left - props.right),
    firstStart: fromTwips(props.left + props.firstLine), restStart: fromTwips(props.left),
    justified: JUSTIFIED.has(props.jc), squeezes: settings.mode >= 15, kinsoku: props.kinsoku, wordWrap: props.wordWrap, ...(settings.east ? { east: { hang: props.overflowPunct, top: props.topLinePunct, compress: settings.compressPunctuation } } : {}), tabLimit: settings.mode < 15 ? Infinity : fromTwips(width), markStays: !settings.markAfterBreak,
    tabs, defaultTab: settings.defaultTab, toParts: fromTwips,
    hyphenWidth: (piece) => (piece.font && piece.run ? stretched(piece.font.advance(0x2d, piece.halfPoints ?? piece.run.halfPoints), piece.run) : 0),
    ...(hyphens ? { hyphens } : {}), ...(whole ? { whole } : {}), ...(edges ? { edges } : {}),
  };
  const mark = { font: fonts.face(p.mark.font, p.mark.bold, p.mark.italic), run: p.mark };
  return breakLines(pieces, frame).map((line, i) => ({
    ...line, ...pushed(line, edges?.[i], frame.justified),
    edge: edges?.[i] ?? (i === 0 ? { start: frame.firstStart, width: frame.first } : { start: frame.restStart, width: frame.rest }),
    box: lineBox(line.pieces, mark, props),
    notes: line.pieces.flatMap((q) => (q.kind === "note" && q.note !== undefined ? [q.note] : [])),
  }));
}

/** Rule `wrapping-single-word`: when justified, a single word to the left of pictures is set left, to the right of them right, and between them in the middle. */
function pushed(line: Line, edge: Edge | undefined, justified: boolean): { pushed?: number } {
  if (!justified || !edge?.beside || !edge.push || line.end !== "wrap") return {};
  let end = line.pieces.length;
  while (end > 0 && line.pieces[end - 1]!.kind === "space") end--;
  const word = line.pieces.slice(0, end);
  return end === 0 || word.some((p) => p.kind !== "char") ? {} : { pushed: edge.push * Math.max(edge.width - word.reduce((s, p) => s + p.width, 0), 0) };
}
