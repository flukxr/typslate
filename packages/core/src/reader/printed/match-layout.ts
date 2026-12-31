/** Finding the text of the tree on the pages Typst laid out. */
import type { PrintedText, RawNode } from "../raw.js";
import { normalized } from "./text.js";
import {
  afterBody,
  bare,
  flat,
  isBeside,
  isDrawn,
  isLabel,
  nothingMatched,
  shareBetween,
  stepsOf,
  upcoming,
  tellingOf,
  type Between,
  type FigureEvent,
  type Matched,
  type Step,
  type TreeEvent,
} from "./match-tree.js";
import { fold, pageText, QUOTE, WORD } from "./page-text.js";

/**
 * How far ahead, in characters, a laid out text is looked for: a context
 * block may print pages of text in between.
 */
const CHAR_WINDOW = 40000;

/**
 * How far ahead a text is looked for, in characters for each of its own,
 * up to `CHAR_WINDOW`: past text no context block printed, and past what one
 * may have.
 */
const REACH = 40;

const REACH_IN_CONTEXT = 1000;

/**
 * How far ahead any text is looked for past text no context block printed:
 * about a page, as far as a float or a footnote moves text.
 */
const PAGE_WINDOW = 3000;

/**
 * Texts shorter than this are taken only as runs of their own, or right
 * after the last match, and looked for only `SHORT_WINDOW` characters ahead.
 */
const SHORT = 4;

const SHORT_WINDOW = 200;

const foldedText = (text: string): string => fold(text).text;

/**
 * As `matchTree`, for runs of text from a layout adapter. A run is what
 * Typst set on one line in one look, so a `text` node of the tree may span
 * several runs, and one run may hold several nodes: the tree's text is
 * looked for in the text of the page, character by character.
 */
export function matchLaidOut(
  events: readonly TreeEvent[],
  stream: readonly PrintedText[],
  known: ReadonlySet<string>,
): Matched {
  const matched = nothingMatched();
  const page = pageText(stream);
  const { chars, folded, owners, offsets } = page;
  const headings = stream.flatMap((piece, index) =>
    piece.k === "heading" ? [offsets[index]!] : [],
  );
  const spacings = stream.flatMap((piece, index) =>
    piece.k === "v" ? [index] : [],
  );
  const captions: {
    from: number;
    to: number;
    top: boolean;
    of: string | undefined;
  }[] = [];
  stream.forEach(({ k, a, of }, index) => {
    const at = offsets[index]!;
    if (k === "caption")
      captions.push({ from: at, to: folded.length, top: a === "top", of });
    else if (k === "/caption" && captions.length > 0) captions.at(-1)!.to = at;
  });
  const slice = (from: number, to: number) =>
    chars.slice(from, to).join("").replace(/\s+/g, " ").trim();
  /** The last heading mark from `from` up to `to`, or `from`. */
  const afterHeading = (from: number, to: number) => {
    let at = from;
    for (const offset of headings)
      if (offset >= from && offset <= to) at = offset;
    return at;
  };

  let cursor = 0;
  let between: Between[] = [];
  /** Whether a context block printed some of what is after the last match. */
  let open = false;
  let spacing = 0;
  let pending: { readonly amount: string; readonly node: RawNode }[] = [];
  const boundary = (at: number) =>
    at <= 0 ||
    at >= folded.length ||
    !WORD.test(folded[at - 1]!) ||
    !WORD.test(folded[at]!) ||
    owners[at - 1] !== owners[at];
  // Where a run begins, past the space that joins it to the one before
  const runStart = (at: number) =>
    at <= 0 ||
    owners[at - 1] !== owners[at] ||
    (chars[at - 1] === " " && (at < 2 || owners[at - 2] !== owners[at - 1]));
  /** The end of a text without the space after it, a part of the next run. */
  const trimmed = (from: number, to: number) => {
    let end = to;
    while (end > from && chars[end - 1] === " ") end--;
    return end;
  };
  let labels: Extract<TreeEvent, { figure: RawNode }>[] = [];
  /** A quotation mark before which something else is printed. */
  let quote: RawNode | undefined;
  /** Where what was printed for the figures starts, as in `matchTree`. */
  const labelled = (end: number) => {
    let to = end;
    for (const { supplement, figure } of labels.reverse()) {
      const wanted = fold(supplement).text;
      let from = folded.lastIndexOf(wanted, to - wanted.length);
      while (
        from >= cursor &&
        !(boundary(from) && boundary(from + wanted.length))
      )
        from = from > 0 ? folded.lastIndexOf(wanted, from - 1) : -1;
      if (from < cursor) continue;
      const owned = new Set(owners.slice(from, trimmed(from, to)));
      matched.labels.set(figure, {
        text: slice(from, to),
        pieces: [...owned].map((index) => stream[index]!),
      });
      to = from;
    }
    labels = [];
    return to;
  };
  const close = (end: number, printed: number) => {
    // A template's show rules may add spacing of their own, so a record is
    // taken only by its amount
    for (const { amount, node } of pending) {
      for (let next = spacing; next < spacings.length; next++) {
        const index = spacings[next]!;
        if (offsets[index]! > end) break;
        if (offsets[index]! >= cursor && stream[index]!.a === amount) {
          matched.spacings.set(node, index);
          spacing = next + 1;
          break;
        }
      }
    }
    pending = [];
    if (!open) {
      between = [];
      return;
    }
    // What a context block printed stops before the heading the tree holds
    // next, at the last heading's mark: headings the block printed itself
    // are its own
    let to = printed;
    for (const offset of headings)
      if (offset > cursor && offset < printed) to = offset;
    to = trimmed(cursor, to);
    const owned = [...new Set(owners.slice(cursor, to))];
    const shared = shareBetween(
      between,
      // Of a run with text before `cursor` only the rest is printed here
      owned.map((index) =>
        offsets[index]! < cursor
          ? {
              ...stream[index]!,
              s: slice(cursor, Math.min(offsets[index + 1] ?? to, to)),
            }
          : stream[index]!,
      ),
      (from, end) =>
        slice(
          from === 0 ? cursor : offsets[owned[from]!]!,
          end === owned.length ? to : offsets[owned[end]!]!,
        ),
      { before: chars[cursor] === " ", after: chars[to] === " " },
      known,
    );
    for (const [{ index }, text] of shared) matched.contexts[index] = text;
    between = [];
    open = false;
  };
  /**
   * Whether `at` follows the last match, but for a space, or a stop and the
   * space after it.
   */
  const next = (at: number) =>
    at === cursor ||
    (at === cursor + 1 && chars[cursor] === " ") ||
    (cursor > 0 &&
      at === cursor + 2 &&
      /[^\p{L}\p{N}\s]/u.test(chars[cursor]!) &&
      chars[cursor + 1] === " ");
  /** Where the text at `at` starts with the mark looked for in front of it. */
  const withQuote = (at: number) => {
    // A closing one is before the space the text starts with
    const mark = chars[at - 1] === " " ? at - 2 : at - 1;
    return quote && mark >= cursor && QUOTE.test(chars[mark]!) ? mark : at;
  };
  const accepts = (at: number, length: number, strict: boolean) =>
    (next(at) || (strict ? runStart(withQuote(at)) : boundary(at))) &&
    boundary(at + length);

  /** Where the first text long enough to tell is found, if at all. */
  const placeOf = (events: readonly TreeEvent[]) => {
    for (const event of flat(events)) {
      const text = "text" in event ? fold(event.text).text : "";
      if (text.length < SHORT) continue;
      let at = folded.indexOf(text, cursor);
      while (at >= 0 && !(boundary(at) && boundary(at + text.length)))
        at = folded.indexOf(text, at + 1);
      if (at >= 0) return at;
    }
    return Infinity;
  };

  /**
   * How far ahead text of `length` is looked for. Found far ahead it is more
   * likely another's, such as an index entry the tree holds where the index
   * prints it at the end, the shorter and more common it is: only what a
   * context block printed explains much text in between.
   */
  const reachOf = (length: number) =>
    length < SHORT
      ? SHORT_WINDOW
      : Math.min(
          open ? CHAR_WINDOW : PAGE_WINDOW,
          Math.max(SHORT_WINDOW, length * (open ? REACH_IN_CONTEXT : REACH)),
        );

  /** The letters of the pages without the spaces, and the place of each. */
  let letters: { readonly text: string; readonly at: number[] } | undefined;
  /** Where a block of code is printed, from its first letter to its last. */
  const placeOfCode = (
    code: string,
  ): { readonly from: number; readonly to: number } | undefined => {
    const wanted = bare(foldedText(code));
    if (wanted === "") return undefined;
    if (!letters) {
      const at = [...chars.keys()].filter((index) => folded[index] !== " ");
      letters = { text: at.map((index) => folded[index]).join(""), at };
    }
    const { text, at } = letters;
    const limit = cursor + reachOf(wanted.length);
    const start = at.findIndex((place) => place >= cursor);
    if (start < 0) return undefined;
    for (
      let index = text.indexOf(wanted, start);
      index >= 0 && at[index]! <= limit;
      index = text.indexOf(wanted, index + 1)
    )
      if (runStart(at[index]!)) {
        const place = {
          from: at[index]!,
          to: at[index + wanted.length - 1]! + 1,
        };
        if (!isInText(place.from, place.to)) return place;
      }
    return undefined;
  };
  /** Whether text stands beside what is printed from `from` up to `to`. */
  const isInText = (from: number, to: number): boolean => {
    let before = owners[from]!;
    let after = owners[to - 1]!;
    const [first, final] = [stream[before], stream[after]];
    if (/\S/.test(slice(to, offsets[after + 1] ?? chars.length))) return true;
    while (before > 0 && stream[--before]!.k !== "t");
    while (after < stream.length - 1 && stream[++after]!.k !== "t");
    const isItem = between.length > 0 && "marker" in between.at(-1)!;
    return (
      (!isItem && isBeside(stream[before], first, 1)) ||
      isBeside(final, stream[after], 1)
    );
  };

  /** The caption of a figure, by its kind and text. */
  const captionOf = (
    { caption, kind }: FigureEvent,
    body?: ReturnType<typeof afterBody>,
  ) => {
    const told = tellingOf(caption, SHORT, (text) => fold(text).text);
    // Without a text to know it by it is the next one, unless that floats
    if (isDrawn(caption)) {
      const next = captions.find(({ from }) => from >= cursor);
      if (next?.of !== kind) return undefined;
      const before = slice(cursor, next.from);
      const own =
        body?.next === undefined || !normalized(before).includes(body.next);
      return before === "" || (body && own) ? next : undefined;
    }
    return told === undefined
      ? undefined
      : captions.find(
          ({ from, to, of }) =>
            of === kind &&
            from >= cursor &&
            from <= cursor + reachOf(told.length) &&
            folded.slice(from, to).includes(told),
        );
  };

  let inCaption: { readonly to: number } | undefined;
  // In a caption a `context` block prints that comes later in the stream:
  // what it prints is not between the texts around it
  let elsewhere = false;
  const queue: Step[] = [...events].reverse();
  /** Whether more than the caption is printed from `from` to the next text. */
  const goesOn = ({ caption }: FigureEvent, from: number): boolean => {
    let to = from;
    for (const event of flat(caption)) {
      const text = "text" in event ? foldedText(event.text) : "";
      const at = text === "" ? -1 : folded.indexOf(text, to);
      if (at >= 0 && at <= to + SHORT_WINDOW) to = at + text.length;
    }
    const [next] = upcoming(queue, foldedText, 1);
    const end = next === undefined ? -1 : folded.indexOf(next, to);
    return slice(to, end < 0 ? folded.length : end).trim() !== "";
  };
  while (queue.length > 0) {
    const event = queue.pop()!;
    if ("caption" in event) {
      const mark = captionOf(event);
      const caption = mark?.from ?? placeOf(event.caption);
      queue.push(
        ...stepsOf(event, {
          caption,
          figure: placeOf(event.figure),
          top:
            mark !== undefined
              ? mark.top || slice(cursor, mark.from) === ""
              : caption < Infinity &&
                isLabel(slice(cursor, caption), event, () =>
                  goesOn(event, caption),
                ),
        }).reverse(),
      );
      continue;
    }
    if ("edge" in event) {
      const found =
        event.edge === "end"
          ? undefined
          : captionOf(event.edge, afterBody(event.edge, between, queue));
      const at = event.edge === "end" ? inCaption?.to : found?.from;
      inCaption = found;
      const kind = event.edge === "end" ? undefined : event.edge.kind;
      elsewhere =
        event.edge !== "end" &&
        !found &&
        isDrawn(event.edge.caption) &&
        captions.some(({ of }) => of === kind);
      if (at === undefined || at < cursor) continue;
      quote = undefined;
      close(at, labelled(at));
      cursor = at;
      continue;
    }
    if ("context" in event) {
      // In a figure's body, the block itself prints the figure's name
      if (event.context.kind === "context") labels = [];
      quote = undefined;
      matched.contexts[event.index] = { pieces: [], text: "" };
      if (elsewhere) continue;
      between.push(event);
      open = true;
      continue;
    }
    if ("marker" in event) {
      between.push(event);
      continue;
    }
    // Its letters are among those of the page
    if ("formula" in event) continue;
    if ("code" in event) {
      const at = placeOfCode(event.code);
      const before = at && folded.slice(cursor, at.from);
      // Where the texts after it come first, the same code there is another
      if (
        !at ||
        upcoming(queue, foldedText).some((text) => before!.includes(text))
      )
        continue;
      quote = undefined;
      close(at.from, labelled(at.from));
      cursor = at.to;
      continue;
    }
    if ("quote" in event) {
      // Which mark it is depends on the language and the text around it
      const at = chars[cursor] === " " ? cursor + 1 : cursor;
      if (!open && at < chars.length && QUOTE.test(chars[at]!)) {
        matched.quotes.set(event.quote, chars[at]!);
        matched.texts.set(event.quote, owners[at]!);
        cursor = at + 1;
      } else quote = event.quote;
      continue;
    }
    if ("supplement" in event) {
      labels.push(event);
      continue;
    }
    if ("spacing" in event) {
      pending.push({ amount: event.spacing, node: event.node });
      continue;
    }
    const wanted = fold(event.text);
    if (wanted.text === "") continue;
    const length = wanted.text.length;
    // Text a context block printed, or a short text, may hold the tree's
    // text by chance: there it is taken only where a run begins
    const strict = open || length < SHORT;
    const window = reachOf(length);
    // A heading's text comes after its mark: the same words before it are
    // another's, such as a table of contents a template prints itself
    const marked = event.heading
      ? headings
          .filter(
            (offset) => offset >= cursor && offset <= cursor + CHAR_WINDOW,
          )
          .slice(0, 2)
          .map((offset) => {
            const from = folded.indexOf(wanted.text, offset);
            const next = headings.find((other) => other > offset);
            return from >= 0 &&
              from <= offset + SHORT_WINDOW &&
              (next === undefined || from < next) &&
              boundary(from) &&
              boundary(from + length)
              ? from
              : -1;
          })
          .find((from) => from >= 0)
      : undefined;
    let at = marked ?? folded.indexOf(wanted.text, cursor);
    while (
      marked === undefined &&
      at >= 0 &&
      at <= cursor + window &&
      !accepts(at, length, strict)
    )
      at = folded.indexOf(wanted.text, at + 1);
    if (at < 0 || (marked === undefined && at > cursor + window)) continue;
    // Where the texts after a piece of code come first, the same code after
    // them is another, and this one is printed elsewhere
    if (event.node.kind === "raw") {
      const between = folded.slice(cursor, at);
      if (
        /\S/.test(between) &&
        upcoming(queue, foldedText).some((text) => between.includes(text))
      )
        continue;
    }
    // The stops in and after a figure's number are not the one after its
    // formula
    if (labels.length > 0 && !WORD.test(wanted.text))
      for (let next = at + length; next < folded.length; next++)
        if (folded.startsWith(wanted.text, next)) at = next;
        else if (!/[\s\d]/.test(folded[next]!)) break;
    const front = withQuote(at);
    if (quote && front < at) {
      matched.quotes.set(quote, chars[front]!);
      matched.texts.set(quote, owners[front]!);
    }
    quote = undefined;
    close(front, labelled(front));
    matched.texts.set(event.node, owners[at]!);
    const end = owners[at + length - 1]!;
    if (end !== owners[at]) matched.ends.set(event.node, end);
    const spans: { length: number; readonly owner: number }[] = [];
    for (const owner of owners.slice(at, at + length)) {
      const last = spans.at(-1);
      if (last?.owner === owner) last.length++;
      else spans.push({ length: 1, owner });
    }
    if (spans.length > 1) matched.spans.set(event.node, spans);
    const printed = chars.slice(at, at + length).join("");
    if (printed !== wanted.original) {
      if (printed === printed.toLocaleUpperCase())
        matched.cases.set(event.node, "up");
      // Hardly any text is printed in small letters: where it is also printed
      // as written, these are another's
      else if (
        printed === printed.toLocaleLowerCase() &&
        !chars.join("").includes(wanted.original)
      )
        matched.cases.set(event.node, "lo");
    }
    const before = slice(afterHeading(cursor, front), front);
    if (before !== "") matched.prefixes.set(event.node, before);
    cursor = at + length;
  }
  close(folded.length, labelled(folded.length));
  return matched;
}
