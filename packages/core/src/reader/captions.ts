/** The captions Typst printed, each with what it put in front of its body. */
import type { Inline } from "../ir/types.js";
import { GAP, SPACES, inlinesText } from "./inlines/normalize.js";
import type { PrintedCaption } from "./state.js";

/** The caption of a figure of the tree, to find it among those printed. */
interface Wanted {
  /** The kind of its figure. */
  readonly kind: string;
  /** What its body is known by, see `keyOf`. */
  readonly key: string;
  readonly body: readonly Inline[];
  /** Whether some of it is printed by a `context` block. */
  readonly drawn: boolean;
  /** The number of its figure, where Typst tells one. */
  readonly number: string | undefined;
}

/**
 * The captions Typst printed. They come in the order of the pages, where a
 * figure that floats stands elsewhere than in the source, so one is found by
 * its figure's kind and its body, and among equal ones by the number.
 */
export class Captions {
  private readonly left: PrintedCaption[];

  constructor(printed: readonly PrintedCaption[]) {
    this.left = [...printed];
  }

  /**
   * The caption printed for a figure, with what is in front of its body, or
   * without where the body is not found in what was printed. Where a
   * `context` block is the body, its text holds the whole caption and may go
   * on, or was not found: then `body` is the caption's own.
   */
  take(wanted: Wanted):
    | {
        readonly printed: PrintedCaption;
        readonly prefix?: string;
        readonly body?: Inline[];
      }
    | undefined {
    const { kind, key, number } = wanted;
    const unread = inlinesText(wanted.body, "marked").trim() === "";
    const told = this.left
      .filter((printed) => printed.kind === undefined || printed.kind === kind)
      .map((printed) => {
        const before = prefixOf(printed, wanted);
        const whole =
          wholeIn(printed, wanted) ??
          (wanted.drawn ? withoutLabel(printed, wanted) : undefined) ??
          (wanted.drawn && (unread || before === undefined)
            ? afterNumber(printed, wanted)
            : undefined);
        const prefix = whole?.prefix ?? before;
        const numbered =
          prefix !== undefined &&
          number !== undefined &&
          endOfNumber(prefix, number) !== undefined;
        return { printed, prefix, numbered, body: whole?.body };
      });
    const same = told.filter(({ printed }) => printed.key === key);
    // A template may print another body: then the number has to tell it
    const found =
      same.length > 0
        ? same
        : told.filter(
            ({ printed, prefix, numbered }) =>
              numbered || (printed.key === undefined && prefix !== undefined),
          );
    const item = found.find(({ numbered }) => numbered) ?? found[0];
    if (!item) return undefined;
    this.left.splice(this.left.indexOf(item.printed), 1);
    const { printed, prefix, body } = item;
    return {
      printed,
      ...(prefix === undefined ? {} : { prefix }),
      ...(body ? { body } : {}),
    };
  }
}

/** Quotation marks: Typst prints others than are typed. */
const QUOTES = /["'‘’‚“”„«»‹›]/gu;

/** What two texts are compared by: neither spaces, nor marks, nor case. */
const compared = (text: string): string =>
  text.replace(/\s+/gu, "").replace(QUOTES, "").toLowerCase();

/**
 * What Typst printed in front of a caption's body, or `undefined` when the
 * printed text does not end with the body. The probe sees none of the
 * spaces between elements and no quotation marks, and `upper` changes the
 * letters printed, so none of these count. A `GAP` stands on both sides for
 * what prints other text than the tree holds; what the printed text has none
 * for may be any text.
 */
function prefixOf(
  { text, separator }: PrintedCaption,
  { body, number }: Wanted,
): string | undefined {
  const own = inlinesText(body, "marked");
  const cut =
    startIn(text, compared(own)) ?? startAround(text, body, separator, number);
  if (cut === undefined) return undefined;
  let end = cut;
  // A mark the body starts with is no part of the prefix
  if (own.trimStart().search(QUOTES) === 0)
    while (end > 0 && text[end - 1]!.search(QUOTES) === 0) end--;
  return spacedOut(text.slice(0, end), separator);
}

/** What is in front of a body, with the spaces of a separator as `[ — ]`. */
function spacedOut(before: string, separator: string | undefined): string {
  const prefix = before.replaceAll(GAP, "").replace(SPACES, " ");
  const core = separator?.replace(SPACES, "");
  // A separator without spaces of its own may have those of a show rule
  if (separator === core) return prefix;
  if (separator && core === "")
    return prefix.trim() === "" ? "" : `${prefix.trimEnd()} `;
  return separator && core && prefix.trimEnd().endsWith(core)
    ? prefix.trimEnd().slice(0, -core.length).trimEnd() + separator
    : prefix;
}

/**
 * A caption told by the text of a `context` block, which holds all that was
 * printed for it: what is in front of its body, up to the number of its
 * figure and the separator, and the body.
 */
function wholeIn(
  { text, separator }: PrintedCaption,
  { body, number }: Wanted,
): { readonly prefix: string; readonly body: Inline[] } | undefined {
  const own = inlinesText(body, "marked");
  const printed = compared(text);
  if (!number || own.includes(GAP) || !compared(own).startsWith(printed))
    return undefined;
  let end = 0;
  while (compared(own.slice(0, end)).length < printed.length) end++;
  const counted = endOfNumber(own.slice(0, end), number);
  // The supplement and the number come first
  if (counted === undefined || own.slice(0, counted).split(/\s+/).length > 3)
    return undefined;
  const start = counted + separatorIn(own.slice(counted, end), separator);
  return start < end
    ? { prefix: own.slice(0, start), body: sliced(body, start, end) }
    : undefined;
}

/** Where the body starts in what was printed, by the number of the figure. */
function startAfterNumber(
  { text, separator }: PrintedCaption,
  { number }: Wanted,
): number | undefined {
  const counted = number && endOfNumber(text, number);
  if (!counted || text.slice(0, counted).split(/\s+/).length > 3)
    return undefined;
  return counted + separatorIn(text.slice(counted), separator);
}

/**
 * A caption where the text of a `context` block holds what was printed in
 * front of the body, as after code or a formula, which may not be found.
 */
function withoutLabel(
  printed: PrintedCaption,
  wanted: Wanted,
): { readonly prefix: string; readonly body: Inline[] } | undefined {
  const { text, separator } = printed;
  const { body } = wanted;
  const start = startAfterNumber(printed, wanted);
  if (start === undefined) return undefined;
  const own = inlinesText(body, "marked");
  const label = compared(text.slice(0, start));
  let from = 0;
  while (from < own.length && !compared(own.slice(from)).startsWith(label))
    from++;
  // Spaces in front of it stay with what is before it
  while (/^\s/.test(own.slice(from))) from++;
  if (from >= own.length) return undefined;
  let to = from;
  while (compared(own.slice(from, to)).length < label.length) to++;
  while (/^\s/.test(own.slice(to))) to++;
  const rest = [...sliced(body, 0, from), ...sliced(body, to, own.length)];
  const told = (all: string) => compared(all).replaceAll(GAP, "");
  return told(inlinesText(rest, "marked")) === told(text.slice(start))
    ? { prefix: spacedOut(text.slice(0, start), separator), body: rest }
    : undefined;
}

/**
 * A caption as its number divides what was printed, its body as plain text,
 * unless that would lose a formula or a footnote.
 */
function afterNumber(
  printed: PrintedCaption,
  wanted: Wanted,
): { readonly prefix: string; readonly body: Inline[] } | undefined {
  const { text, separator } = printed;
  const start = startAfterNumber(printed, wanted);
  if (start === undefined || inlinesText(wanted.body, "marked").includes(GAP))
    return undefined;
  const body = text.slice(start).replaceAll(GAP, " ").replace(SPACES, " ");
  return {
    prefix: spacedOut(text.slice(0, start), separator),
    body: [{ type: "text", text: body.trim() }],
  };
}

/** The part of the text of `inlines` from one character up to another. */
function sliced(
  inlines: readonly Inline[],
  from: number,
  to: number,
): Inline[] {
  let at = 0;
  return inlines.flatMap((inline): Inline[] => {
    const start = at;
    at += inlinesText([inline], "marked").length;
    if (at <= from || start >= to) return [];
    if (start >= from && at <= to) return [inline];
    if (inline.type === "text")
      return [
        {
          ...inline,
          text: inline.text.slice(Math.max(from - start, 0), to - start),
        },
      ];
    return inline.type === "strong" ||
      inline.type === "emph" ||
      inline.type === "styled"
      ? [
          {
            ...inline,
            content: sliced(inline.content, from - start, to - start),
          },
        ]
      : [inline];
  });
}

/** How much of the text after a number is the separator. */
function separatorIn(after: string, separator: string | undefined): number {
  const core = separator?.trim();
  const spaces = /^\s*/u.exec(after)![0].length;
  const between =
    core && after.startsWith(core, spaces)
      ? spaces + core.length
      : /^[.:)\]]?\s*[—–-]?/u.exec(after)![0].length;
  return between + /^\s*/u.exec(after.slice(between))![0].length;
}

/** Where in `text` the body starts that it ends with, if it does. */
function startIn(text: string, body: string): number | undefined {
  if (!compared(text).endsWith(body)) return undefined;
  let cut = text.length;
  while (cut > 0 && compared(text.slice(cut)).length < body.length) cut--;
  return cut;
}

/**
 * Where the body starts in a `text` that does not tell all its gaps, as when
 * a show rule draws the references itself: the text between them has to be
 * there in order. In front of a gap the prefix ends with the figure's
 * `number` and the separator.
 */
function startAround(
  text: string,
  body: readonly Inline[],
  separator: string | undefined,
  number: string | undefined,
): number | undefined {
  const own = inlinesText(body, "gaps");
  const gaps = (from: string) => from.split(GAP).length - 1;
  if (gaps(own) <= gaps(text)) return undefined;
  const parts = own.split(GAP).map(compared);
  const first = parts.findIndex((part) => part !== "");
  const all = compared(text);
  const start = first < 0 ? all.length : startOfParts(all, parts.slice(first));
  if (start === undefined) return undefined;
  const cut = startIn(text, all.slice(start))!;
  if (first === 0) return cut;
  const end = number && endOfNumber(text.slice(0, cut), number);
  if (!end) return undefined;
  return end + separatorIn(text.slice(end, cut), separator);
}

/** The last place in `text` from which it holds `parts` up to its end. */
function startOfParts(
  text: string,
  parts: readonly string[],
): number | undefined {
  const [first, ...rest] = parts;
  for (
    let start = text.lastIndexOf(first!);
    start >= 0;
    start = start > 0 ? text.lastIndexOf(first!, start - 1) : -1
  ) {
    let at = start + first!.length;
    const found = rest.every((part, index) => {
      const next =
        index === rest.length - 1
          ? text.length - part.length
          : text.indexOf(part, at);
      if (next < at || !text.startsWith(part, next)) return false;
      at = next + part.length;
      return true;
    });
    if (found && (rest.length > 0 || at === text.length)) return start;
  }
  return undefined;
}

/**
 * Where `number` ends in `text` as a number of its own: that of a chapter
 * may stand before it, as in `2.2` for the second figure of the second
 * chapter.
 */
export function endOfNumber(text: string, number: string): number | undefined {
  const bare = number.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
  if (bare === "") return undefined;
  for (const { 0: word, index } of text.matchAll(
    /[\p{L}\p{N}.]*[\p{L}\p{N}]/gu,
  ))
    if (word === bare || word.endsWith(`.${bare}`)) return index + word.length;
  return undefined;
}
