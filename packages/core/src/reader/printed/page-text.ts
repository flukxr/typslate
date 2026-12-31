/** The text of pages, letter by letter. */
import type { PrintedText } from "../raw.js";
import type { Look, LookPart } from "./looks.js";

/** Characters Typst prints that hold no text of their own. */
const INVISIBLE = /[\u00ad\u200b\u2060]/u;

export const QUOTE = /["'«»‹›„“”‚‘’「」『』]/u;

export const WORD = /[\p{L}\p{N}]/u;

/**
 * The text of the stream's runs, whitespace collapsed, with the run each
 * character came from and the place of each record in it. Runs on
 * separate lines, or apart on one, are joined with a space, except where
 * a hyphen breaks a word or a line ends right after a slash or a dash.
 */
export function pageText(stream: readonly PrintedText[]) {
  const chars: string[] = [];
  const lowered: string[] = [];
  const owners: number[] = [];
  const offsets: number[] = [];
  let previous: PrintedText | undefined;
  // Whether the line before ended in the hyphen Typst adds where it breaks
  // a word: a run of its own that hangs into the margin
  let hyphen = false;
  const add = (char: string, owner: number) => {
    if (/\s/.test(char)) {
      if (chars.length === 0 || chars.at(-1) === " ") return;
      char = " ";
    }
    chars.push(char);
    lowered.push(lowerOf(char));
    owners.push(owner);
  };
  stream.forEach((piece, index) => {
    offsets.push(chars.length);
    if (piece.k !== "t") return;
    const text = piece.s ?? "";
    const visible = units(text).filter((char) => !INVISIBLE.test(char));
    if (visible.length === 0) {
      if (text.includes("\u00ad")) hyphen = true;
      return;
    }
    if (previous && apart(previous, piece)) {
      const broken =
        !sameLineOf(previous, piece) &&
        (hyphen || /[-\u2010\u00ad]\s*$|[/–—]$/u.test(previous.s ?? ""));
      if (!broken) add(" ", index);
    }
    for (const char of visible) add(char, index);
    previous = piece;
    hyphen = false;
  });
  return { chars, folded: lowered.join(""), owners, offsets };
}

/** Text as `pageText` folds it, and with its case kept. */
export function fold(text: string): { text: string; original: string } {
  const original = units(text)
    .filter((char) => !INVISIBLE.test(char))
    .join("")
    .replace(/\s+/g, " ")
    .trim();
  return { text: units(original).map(lowerOf).join(""), original };
}

/**
 * `text` cut where its look changes, given how many characters of it, as
 * `fold` counts them, have each look. The parts together are all of it.
 */
export function partsOf(
  text: string,
  spans: readonly {
    readonly length: number;
    readonly look?: Look | undefined;
  }[],
): LookPart[] {
  const merged: { length: number; look: Look | undefined }[] = [];
  for (const { length, look } of spans) {
    const last = merged.at(-1);
    if (last && JSON.stringify(last.look) === JSON.stringify(look))
      last.length += length;
    else merged.push({ length, look });
  }
  const out: LookPart[] = [];
  let from = 0;
  let at = text.length - text.trimStart().length;
  merged.forEach(({ length, look }, index) => {
    for (let counted = 0; counted < length && at < text.length; at++) {
      if (INVISIBLE.test(text[at]!)) continue;
      // Spaces in a row count as one
      if (/\s/.test(text[at]!) && /\s/.test(text[at + 1] ?? "")) continue;
      counted++;
    }
    const to = index === merged.length - 1 ? text.length : at;
    out.push({ text: text.slice(from, to), ...(look ? { look } : {}) });
    from = to;
  });
  return out;
}

/**
 * The UTF-16 code units of a text, so that a place in the list is the same
 * place in the string: characters beyond the basic plane, such as emoji,
 * take two.
 */
function units(text: string): string[] {
  return text.split("");
}

/** A character in small letters, when that keeps it one character. */
function lowerOf(char: string): string {
  const lower = char.toLocaleLowerCase();
  return lower.length === char.length ? lower : char;
}

function sameLineOf(a: PrintedText, b: PrintedText): boolean {
  return (
    a.page === b.page &&
    Math.abs(a.y - b.y) <= Math.max(a.z ?? 0, b.z ?? 0) * 0.6
  );
}

/** Whether a run starts a new line, or stands apart from the run before. */
function apart(previous: PrintedText, piece: PrintedText): boolean {
  return (
    !sameLineOf(previous, piece) ||
    piece.x - (previous.x + (previous.w ?? 0)) > (piece.z ?? 0) / 6
  );
}
