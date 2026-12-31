/** Breaks a paragraph into lines: word after word, shrinking spaces when justified, hyphenation, tabs. */
import type { Piece } from "./pieces.ts";
import { PART } from "./units.ts";
import type { TabStop } from "./props.ts";
import { letterParts, wordEnd } from "./words.ts";
import { elasticity, overhang, topTrim, worthSqueezing } from "./east.ts";

export type LineRuleId = "fits" | "shrink" | "hyphen" | "hyphen-shrink" | "dash" | "long-word" | "wrapping" | "paragraph-end" | "break";
export interface Line {
  pieces: Piece[]; hyphen: boolean;
  /** The rule by which the line ended right here. */
  rule: LineRuleId;
  end: "wrap" | "last" | "break" | "page" | "column";
  /** How far the line runs past the edge and its number of spaces, when it is shrunk. */
  over: number; spaces: number;
}
export interface Hyphens {
  /** Where a word can be hyphenated: how many letters stay on the left. */
  points: (word: string, lang: string) => number[];
  limit: number; caps: boolean;
  /** The hyphenation zone: a word is hyphenated when more than this is left from its start to the edge. Has no effect when justified in mode 15. */
  zone: number;
}
/** Where a line starts from the left edge of the column and how wide it is; `beside` marks a piece next to a picture, `push` is the share of what is left that goes to the left of a single word. */
export interface Edge { start: number; width: number; beside?: boolean; push?: number }
export interface Frame {
  /** The edges of single lines next to pictures; the others take the common ones. */
  edges?: readonly Edge[];
  /** The width of the opening line and of the others, from where they start. */
  first: number; rest: number;
  /** Where lines start from the left margin: tabs count from there. */
  firstStart: number; restStart: number;
  justified: boolean; squeezes: boolean; kinsoku: boolean; wordWrap: boolean;
  /** East Asian typesetting: hanging marks and shrinking of punctuation. */
  east?: { hang: boolean; top: boolean; compress: boolean };
  tabs: TabStop[]; defaultTab: number;
  /** How far a right, centre or decimal tab stop acts: from mode 15 to the edge of the column, before that without a limit. */
  tabLimit: number;
  toParts: (twips: number) => number;
  /** Lines that must not end with a hyphen: the word that ended them moved to the new page whole. */
  whole?: ReadonlySet<number>;
  /** Rule `page-break`: a paragraph mark right after a page break stays on the line of the break. */
  markStays: boolean;
  hyphens?: Hyphens; hyphenWidth: (piece: Piece) => number;
}

/** How far a space shrinks: a quarter of its width (rule `shrink`). */
export const SPACE_SHRINK = 0.25;
/**
 * Rule `line-cost`: Word picks the end of a line by Knuth's formula from TeX. The badness of a line is 100·k³, where k is
 * a share of a limit: what a space gains over half of its width, what it loses over a quarter of it.
 * The cost of a line is (10 + badness)², a hyphen adds about 100². The lower cost wins.
 * Fitted on recorded line ends and tested on them: see `docs/reference/word-line-breaking.md` and `conformance/word-line-breaking`.
 */
export const LINE_PENALTY = 10;
export const HYPHEN_DEMERITS = 10420;
export function demerits(ratio: number, hyphen: boolean): number {
  return (LINE_PENALTY + 100 * ratio ** 3) ** 2 + (hyphen ? HYPHEN_DEMERITS : 0);
}

/**
 * Rule `shrink`: whether a word that runs `over` the edge stays. With the word each space loses no more than half
 * of what each would gain without it, and no more than a quarter of the spaces.
 * `slack` is what is left of the line without the word and the space in front of it, `inner` the spaces without the last ones,
 * `spaces` all the spaces, `room` the sum of floor(0.25·space). Shares per space are whole 1/4096 pt.
 */
export function squeezes(over: number, slack: number, inner: number, spaces: number, room: number): boolean {
  if (over <= 0) return true;
  if (spaces === 0 || over > room) return false;
  return inner === 0 || 2 * Math.floor(over / spaces) <= Math.floor(slack / inner);
}

export function breakLines(pieces: readonly Piece[], frame: Frame): Line[] {
  const lines: Line[] = [];
  let line: Piece[] = [];
  let x = 0, room = 0, spaces = 0, blank = 0, hyphenRun = 0;
  let last = 0, lastWidth = 0;
  let over = 0;
  let give = 0, take = 0; // the elasticity of ideographs and gaps (`east.ts`)
  let reach = 0; // how far a tab past the right indent made the line longer
  const width = (): number => Math.max(frame.edges?.[lines.length]?.width ?? (lines.length === 0 ? frame.first : frame.rest), reach);
  const startAt = (): number => frame.edges?.[lines.length]?.start ?? (lines.length === 0 ? frame.firstStart : frame.restStart);
  const finish = (rule: LineRuleId, end: Line["end"], hyphen = false): void => {
    lines.push({ pieces: line, hyphen, rule, end, over: Math.max(over, 0), spaces });
    hyphenRun = hyphen ? hyphenRun + 1 : 0;
    line = []; x = room = spaces = blank = last = lastWidth = over = reach = give = take = 0;
  };
  const elastic = frame.east && (frame.squeezes ? frame.justified : frame.east.compress) ? frame.east : undefined;
  const place = (piece: Piece, w: number): void => {
    if (elastic) { const e = elasticity(piece, line[line.length - 1], elastic.compress); give += e.give; take += e.take; }
    line.push(piece); x += w;
    if (piece.kind === "space") {
      if (line.some((p) => p.kind !== "space" && p.kind !== "tab")) {
        spaces++; last++; lastWidth += w; blank += w; room += Math.floor(w * SPACE_SHRINK);
      }
    } else { last = 0; lastWidth = 0; }
    // Spaces in front of a tab neither stretch nor shrink
    if (piece.kind === "tab") { spaces = 0; room = 0; blank = 0; }
  };
  const overOf = (g: number): number => x + g - width();
  const fits = (g: number, word: readonly Piece[]): boolean => {
    let e = overOf(g);
    if (e <= 0) return true;
    // Rule `hanging-mark`: from mode 15 a mark hangs only when justified, before that always
    if (frame.east?.hang && (frame.justified || !frame.squeezes)) e -= overhang(word);
    if (e <= 0) return true;
    if (elastic) {
      const own = word.reduce((sum, p, at) => sum + elasticity(p, word[at - 1] ?? line[line.length - 1], elastic.compress).give, 0);
      if (!frame.squeezes) return worthSqueezing(e, lastWidth + width() - x, give + own, take);
      if (give + own + take > 0) return worthSqueezing(e, lastWidth + width() - x, give + own + room, take + (blank - lastWidth) / 2);
    }
    return frame.justified && frame.squeezes && squeezes(e, lastWidth + g - e, spaces - last, spaces, room);
  };

  let i = 0;
  while (i < pieces.length) {
    const p = pieces[i]!;
    if (p.kind === "break" || p.kind === "page" || p.kind === "column") {
      line.push(p);
      finish("break", p.kind === "break" ? "break" : p.kind);
      i++;
      if (i === pieces.length && !(p.kind === "page" && frame.markStays)) finish("paragraph-end", "last");
      continue;
    }
    if (p.kind === "space") { place(p, p.width); i++; continue; } // spaces hang past the edge
    if (p.kind === "tab") {
      const w = tabWidth(pieces, i, startAt() + x, startAt() + width(), frame);
      if (w === undefined && line.length > 0) { finish("fits", "wrap"); continue; }
      const stop = nextStop(frame, startAt() + x);
      if (stop && !LEFT.has(stop.kind)) reach = Math.max(reach, Math.min(stop.pos, frame.tabLimit) - startAt());
      place({ ...p, width: w ?? 0 }, w ?? 0); i++; continue;
    }
    let end = wordEnd(pieces, i, frame.kinsoku, frame.wordWrap);
    // Rule `soft-hyphen`: a soft hyphen is a place to hyphenate inside a word, not the end of a word
    while ( pieces[end - 1]!.ch === "\u00AD" && isWord(pieces[end])) end = wordEnd(pieces, end, frame.kinsoku, frame.wordWrap);
    const word = pieces.slice(i, end);
    const lead = line.length > 0 ? word[0]!.gap ?? 0 : frame.east?.top ? -topTrim(word[0]!) : 0; // the gap in front of the word
    const g = lead + widthOf(word) + (word[word.length - 1]!.ch === "\u00AD" ? frame.hyphenWidth(word[0]!) : 0);
    const free = !frame.whole?.has(lines.length);
    const before: Before = { x: x + lead, left: width() - x - lead, room, spaces, blank, last, lastWidth };
    const whole = fits(g, word);
    const point = free && (!whole || overOf(g) > 0) ? hyphenPoint(word, frame, hyphenRun, before, whole ? g - lead : undefined) : 0;
    if (whole && point === 0) {
      over = Math.max(0, overOf(lead + widthOf(word)));
      word.forEach((q, at) => place(q, q.width + (at > 0 ? q.gap ?? 0 : lead)));
      i = end;
      continue;
    }
    if (point > 0) {
      const part = word.slice(0, point);
      const partWidth = lead + widthOf(part) + frame.hyphenWidth(part[part.length - 1]!);
      const e = overOf(partWidth);
      over = e;
      part.forEach((q, at) => place(q, q.width + (at > 0 ? q.gap ?? 0 : lead)));
      finish(e > 0 ? "hyphen-shrink" : "hyphen", "wrap", true);
      i += point;
      continue;
    }
    if (line.some((q) => q.kind !== "space" && q.kind !== "tab")) {
      const tail = line[line.length - 1]!;
      finish(over > 0 ? "shrink" : tail.kind === "char" && tail.ch === "-" ? "dash" : "fits", "wrap", tail.ch === "\u00AD");
      continue;
    }
    // Rule `wrapping-word`: next to a picture a word is not broken by characters, the piece stays empty
    if (frame.edges?.[lines.length]?.beside) { finish("wrapping", "wrap"); continue; }
    // A word wider than a whole line is set by characters, as many as fit but at least one
    let k = 0, w = 0;
    while (k < word.length && (k === 0 || x + w + word[k]!.width <= width())) w += word[k++]!.width;
    for (const q of word.slice(0, k)) place(q, q.width);
    i += k;
    if (k < word.length) finish("long-word", "wrap");
  }
  if (line.length > 0 || lines.length === 0) finish("paragraph-end", "last");
  return lines;
}

const isWord = (p: Piece | undefined): boolean => p !== undefined && p.kind === "char";
const widthOf = (word: readonly Piece[]): number => word.reduce((sum, p, i) => sum + p.width + (i > 0 ? p.gap ?? 0 : 0), 0);

/** The line in front of a word: how much is left from the start of the word to the edge, and its spaces. */
interface Before { x: number; left: number; room: number; spaces: number; blank: number; last: number; lastWidth: number }

/** Rule `hyphen`: how many characters of a word stay on the line; 0 when the word is not hyphenated. `whole` is the width of the word if it fits whole. */
function hyphenPoint(word: readonly Piece[], frame: Frame, run: number, line: Before, whole?: number): number {
  const rules = frame.hyphens;
  if (rules && rules.limit > 0 && run >= rules.limit) return 0;
  // The dictionary sees the word without soft hyphens; its places count along with them
  const seen = word.flatMap((p, at) => (p.ch === "\u00AD" ? [] : [at])), plain = seen.map((at) => word[at]!);
  const cores = rules ? letterParts(plain).filter((core) => rules.caps || core.text !== core.text.toUpperCase()) : [];
  const points = cores.flatMap((core) => rules!.points(core.text, plain[core.start]!.run?.lang ?? "").map((point) => seen[core.start + point - 1]! + 1));
  word.forEach((p, at) => { if (p.ch === "\u00AD" && at < word.length - 1) points.push(at + 1); });
  const parts = points.sort((a, b) => a - b).map((point) => {
    const part = word.slice(0, point);
    return { count: part.length, width: widthOf(part) + frame.hyphenWidth(part[part.length - 1]!), next: widthOf(word.slice(0, point + 1)), soft: word[point - 1]!.ch === "\u00AD" };
  });
  if (frame.squeezes) return frame.justified ? hyphenJustified(parts, line, whole) : hyphenRagged(parts, line);
  // Rule `hyphen-old`, modes before 15: the place is looked for among the letters that fit, so the letter after it has to fit too
  // Before mode 15 a soft hyphen knows no zone and comes before the dictionary: that is tried only when no soft hyphen fits
  const soft = parts.filter((p) => p.soft && p.width <= line.left).pop();
  if (soft) return soft.count;
  if (!rules || line.left <= rules.zone) return 0;
  return parts.filter((p) => Math.max(p.width, p.next) <= line.left).pop()?.count ?? 0;
}

/** Rule `hyphen-part`: of the line without the word, with each part of it and with the whole word the cheapest is taken (`line-cost`). */
export function hyphenJustified(parts: readonly { count: number; width: number }[], line: Before, whole?: number): number {
  const inner = line.spaces - line.last;
  const { left, blank } = line;
  /** The share of the limit for a line with `rest` left after the word; undefined when it cannot shrink that much. */
  const ratio = (rest: number, spaces: number): number | undefined =>
    -rest > line.room ? undefined : rest === 0 ? 0 : spaces <= 0 ? Infinity : rest > 0 ? (2 * rest) / spaces : (-4 * rest) / spaces;
  let best = demerits(ratio(left + line.lastWidth, inner > 0 ? blank - line.lastWidth : 0) ?? Infinity, false), taken = 0;
  if (whole !== undefined) best = Math.min(best, demerits(ratio(left - whole, blank) ?? Infinity, false));
  for (const part of parts) {
    const k = ratio(left - part.width, blank);
    if (k === undefined) continue;
    const price = demerits(k, true);
    if (price > best) continue;
    best = price; taken = part.count;
  }
  return taken;
}

/**
 * Rule `hyphen-ragged`: without justification (mode 15) the cost is the same, but the measure is a constant 19.8 pt instead of a space:
 * what is left of the line from the end of its last word is divided by it. `hyphenationZone` has no effect in this mode.
 */
export const RAGGED = 19.8 * PART;
export function hyphenRagged(parts: readonly { count: number; width: number }[], line: Before): number {
  const long = parts.filter((p) => p.width <= line.left).pop();
  if (!long) return 0;
  const empty = line.x === line.lastWidth; // no words on the line yet
  return empty || demerits((line.left - long.width) / RAGGED, true) <= demerits((line.left + line.lastWidth) / RAGGED, false) ? long.count : 0;
}

const LEFT = new Set(["left", "start", "num"]);
const nextStop = (frame: Frame, at: number): { kind: string; pos: number } | undefined =>
  frame.tabs.map((t) => ({ kind: t.kind, pos: frame.toParts(t.pos) })).find((t) => t.pos > at && t.kind !== "bar");

/** Rule `tabs`. The width of a tab at `at`; undefined when it goes to a new line. */
function tabWidth(pieces: readonly Piece[], i: number, at: number, end: number, frame: Frame): number | undefined {
  const stop = nextStop(frame, at);
  if (!stop) {
    const step = frame.toParts(frame.defaultTab);
    const next = (Math.floor(at / step) + 1) * step;
    return next > end ? undefined : next - at;
  }
  if (LEFT.has(stop.kind))
    return stop.pos > end ? undefined : stop.pos - at;
  const pos = Math.min(stop.pos, Math.max(end, frame.tabLimit));
  let after = 0, decimal: number | undefined;
  for (const p of pieces.slice(i + 1)) {
    if (p.kind !== "char" && p.kind !== "space" && p.kind !== "object" && p.kind !== "math") break;
    if (stop.kind === "decimal" && decimal === undefined && (p.ch === "," || p.ch === ".")) decimal = after;
    after += p.width;
  }
  const before = stop.kind === "center" ? after / 2 : stop.kind === "decimal" ? (decimal ?? after) : after;
  return Math.max(pos - at - before, 0);
}
