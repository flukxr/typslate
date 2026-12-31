/**
 * Where a line can break (rule `break-places`): after spaces, after «-», «‐», «‒», «–», «—»
 * and a soft hyphen, after U+2002, U+2003, U+2005, U+200B, U+200C. A no-break space and a no-break
 * hyphen do not part words, a dash is not torn from a no-break space after it; an ordinary space next
 * to a no-break one holds both words too. After «/», «:»,
 * brackets and quotation marks there is no break.
 * What `kinsoku` forbids (`marks.ts`): a character of the language's list does not start a line after a dash (rule
 * `dash-mark`), after an ordinary space (rule `space-mark`) or after an ideograph; a character of the other
 * list does not end one. `w:kinsoku` = 0 lifts this.
 */
import { bans, isKorean } from "./marks.ts";
import type { Piece } from "./pieces.ts";

const DASHES = new Set(["-", "\u2010", "\u2012", "\u2013", "\u2014"]);
const GAPS = new Set(["\u2002", "\u2003", "\u2005", "\u200B", "\u200C"]);
const NBSP = new Set(["\u00A0"]), STICKY = new Set(["\u00A0", "\u2011"]);

const isOne = (p: Piece | undefined, set: ReadonlySet<string>): boolean => p?.kind === "char" && set.has(p.ch);
const langOf = (p: Piece): string => p.run?.eastLang ?? "";
/** A line may not start with `p`; may not end with it. */
const neverFirst = (p: Piece | undefined, on: boolean): boolean => on && p?.kind === "char" && !!bans(langOf(p))?.first.has(p.ch);
const neverLast = (p: Piece | undefined, on: boolean): boolean => on && p?.kind === "char" && !!bans(langOf(p))?.last.has(p.ch);

function breaksAfter(p: Piece, next: Piece | undefined, kinsoku: boolean): boolean {
  if (next?.kind === "note" || isOne(next, NBSP)) return false;
  return p.ch === "\u00AD" || GAPS.has(p.ch) || (DASHES.has(p.ch) && !neverFirst(next, kinsoku));
}

/** Rule `ideograph`: between ideographs and syllables of the Yi script a line breaks wherever it is not forbidden. Small kana may start a line (the usual level). In Korean nothing is forbidden next to an ideograph. */
const IDEOGRAPH = /[\u2E80-\u2FDF\u3040-\u30FF\u31F0-\u31FF\u3400-\u4DBF\u4E00-\u9FFF\uA000-\uA4CF\uF900-\uFAFF]|[\u3000-\u303F\uFF01-\uFF60]/;
const breaksIdeograph = (a: Piece, b: Piece, kinsoku: boolean): boolean =>
  (IDEOGRAPH.test(a.ch) || IDEOGRAPH.test(b.ch)) && splits(a, b, kinsoku && !isKorean(langOf(b)));
const splits = (a: Piece, b: Piece, kinsoku: boolean): boolean =>
  !STICKY.has(a.ch) && !NBSP.has(b.ch) && !neverFirst(b, kinsoku) && !neverLast(a, kinsoku);

/** Rule `word-wrap`: with `w:wordWrap` = 0 a word of letters breaks between characters too, but in Korean only hangul does. */
const HANGUL = /[\u1100-\u11FF\u3130-\u318F\uAC00-\uD7A3]/;
const breaksLetters = (a: Piece, b: Piece, kinsoku: boolean): boolean =>
  breaksIdeograph(a, b, kinsoku) || (splits(a, b, kinsoku) && (!isKorean(langOf(b)) || HANGUL.test(a.ch) || HANGUL.test(b.ch)));

/** Whether a space holds both words: `before` and `after` are the pieces on its sides. */
function holds(before: Piece, after: Piece, kinsoku: boolean): boolean {
  if (isOne(before, STICKY) || isOne(after, NBSP)) return true;
  return neverLast(before, kinsoku) || neverFirst(after, kinsoku);
}

/** The end of the word that starts with piece `i`: the index past its last piece, without the spaces after the word. */
export function wordEnd(pieces: readonly Piece[], i: number, kinsoku: boolean, whole = true): number {
  let j = i;
  while (j < pieces.length) {
    const p = pieces[j]!;
    if (p.kind === "char" || p.kind === "object" || p.kind === "math" || p.kind === "note") {
      j++;
      if (p.kind === "math" && p.breakAfter && pieces[j]?.kind === "math") return j;
      if (p.kind === "char" && breaksAfter(p, pieces[j], kinsoku)) return j;
      if (p.kind === "char" && pieces[j]?.kind === "char" && (whole ? breaksIdeograph(p, pieces[j]!, kinsoku) : breaksLetters(p, pieces[j]!, kinsoku))) return j;
      if (p.kind === "object" || pieces[j]?.kind === "object") return j;
      continue;
    }
    if (p.kind === "space") {
      let k = j;
      while (pieces[k]?.kind === "space") k++;
      if (j > i && k < pieces.length && holds(pieces[j - 1]!, pieces[k]!, kinsoku)) { j = k; continue; }
    }
    break;
  }
  return Math.max(j, i + 1);
}

/** Rule `hyphen-letters`: each group of letters in a word is hyphenated apart, whatever parts them: «d’ori-gine», «ввод/вы-вод», «имя_фай-ла». */
export function letterParts(pieces: readonly Piece[]): { start: number; text: string }[] {
  const parts: { start: number; text: string }[] = [];
  pieces.forEach((p, i) => {
    if (p.kind !== "char" || !/\p{L}/u.test(p.ch)) return;
    const tail = parts[parts.length - 1];
    if (tail && tail.start + tail.text.length === i) tail.text += p.ch;
    else parts.push({ start: i, text: p.ch });
  });
  return parts;
}
