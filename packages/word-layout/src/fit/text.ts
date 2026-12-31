/** The text of a paragraph in its XML: where its words and lines are. */
import { withLetterSpacing, withoutHyphenation } from "./properties.js";
import { commonWords, normal, type PrintedWord } from "./words.js";

const RUN =
  /<w:r>(<w:rPr>(?:(?!<\/w:rPr>)[\s\S])*<\/w:rPr>|<w:rPr\/>)?((?:(?!<\/w:r>)[\s\S])*)<\/w:r>/g;
const SIGN = "<w:(?:tab|br|noBreakHyphen)\\b[^>]*\\/>";
/** Text, or what counts as one sign of it. */
const PIECE = new RegExp(`<w:t\\b[^>]*>([^<]*)<\\/w:t>|${SIGN}`, "g");
/** Any element of a run; the first group holds the text of a `w:t`. */
const ELEMENT = /<w:t\b[^>]*>([^<]*)<\/w:t>|<[^>]+>(?:[^<]*<\/[^>]+>)?/g;
const IS_SIGN = new RegExp(`^${SIGN}`);

const ENTITIES: Readonly<Record<string, string>> = {
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  amp: "&",
};

const decode = (xml: string) =>
  xml.replace(
    /&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi,
    (whole, hex?: string, decimal?: string, name?: string) =>
      hex !== undefined
        ? String.fromCodePoint(parseInt(hex, 16))
        : decimal !== undefined
          ? String.fromCodePoint(Number(decimal))
          : (ENTITIES[name!] ?? whole),
  );

const textElement = (text: string) =>
  `<w:t xml:space="preserve">${text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</w:t>`;

export interface Token {
  /** As `normal` has it. */
  readonly text: string;
  readonly raw: string;
  /** Its place in the paragraph's text. */
  readonly at: number;
}

export function tokensOf(paragraph: string): Token[] {
  let text = "";
  for (const run of paragraph.matchAll(RUN))
    for (const piece of run[2]!.matchAll(PIECE))
      text += piece[1] === undefined ? "\n" : decode(piece[1]);
  return [...text.matchAll(/\S+/g)].flatMap((found) => {
    const word = normal(found[0]);
    return word ? [{ text: word, raw: found[0], at: found.index }] : [];
  });
}

/** Where a line of Typst's starts in the text of a paragraph. */
export interface LineStart {
  readonly at: number;
  /** The first of Typst's words on it. */
  readonly word: number;
  /** Whether Typst broke a word there with a hyphen of its own. */
  readonly hyphen: boolean;
}

const OWN_HYPHEN = /[-\u2010\u2011\u2013/]/;

/** The lines Typst broke a paragraph into, its words from `first` to `last`. */
export function lineStarts(
  paragraph: string,
  printed: readonly PrintedWord[],
  first: number,
  last: number,
): LineStart[] {
  // The halves of a word broken at the end of a line are one word here
  const words: { text: string; index: number; second?: number }[] = [];
  for (let index = first; index <= last; index += 1) {
    const word = printed[index]!;
    const next = printed[index + 1];
    if (word.hyphenated && next?.startsLine && index < last) {
      words.push({ text: word.text + next.text, index, second: index + 1 });
      index += 1;
    } else words.push({ text: word.text, index });
  }
  const tokens = tokensOf(paragraph);
  const starts: LineStart[] = [{ at: 0, word: first, hyphen: false }];
  for (const [a, b] of commonWords(
    tokens.map(({ text }) => text),
    words.map(({ text }) => text),
  )) {
    const { index, second } = words[b]!;
    const { raw, at } = tokens[a]!;
    if (second !== undefined) {
      const half = printed[index]!.text.length;
      let cut = 0;
      while (cut < raw.length && normal(raw.slice(0, cut)).length < half)
        cut += 1;
      // The break comes after a hyphen the word has itself
      while (OWN_HYPHEN.test(raw[cut] ?? "")) cut += 1;
      starts.push({
        at: at + cut,
        word: second,
        hyphen: !OWN_HYPHEN.test(raw[cut - 1] ?? ""),
      });
    } else if (printed[index]!.startsLine && index !== first)
      starts.push({ at, word: index, hyphen: false });
  }
  return starts;
}

/** From `at` on, letters stand `value` twips further apart. */
export interface Spacing {
  readonly at: number;
  readonly value: number;
}

/** The paragraph with its letters set apart, or closer, from place to place. */
export function withSpacings(
  paragraph: string,
  spacings: readonly Spacing[],
): string {
  let at = 0;
  const valueAt = (place: number) =>
    spacings.findLast((spacing) => spacing.at <= place)?.value ?? 0;
  return paragraph.replace(
    RUN,
    (whole, properties: string | undefined, inside: string) => {
      if (!/<w:t\b/.test(inside)) {
        at += [...inside.matchAll(PIECE)].length;
        return whole;
      }
      let out = "";
      let part = "";
      let value = valueAt(at);
      const close = () => {
        if (part)
          out += `<w:r>${withLetterSpacing(properties ?? "", value)}${part}</w:r>`;
        part = "";
      };
      for (const [element, xml] of inside.matchAll(ELEMENT)) {
        if (xml === undefined) {
          part += element;
          if (IS_SIGN.test(element)) at += 1;
          continue;
        }
        const text = decode(xml);
        let from = 0;
        for (const cut of cutsIn(
          spacings.map((spacing) => spacing.at - at),
          text,
        )) {
          const next = valueAt(at + from);
          if (next !== value) close();
          value = next;
          if (cut > from) part += textElement(text.slice(from, cut));
          from = cut;
        }
        at += text.length;
      }
      close();
      return out;
    },
  );
}

/** The places inside `text`, then its end. */
const cutsIn = (places: readonly number[], text: string) => [
  ...places.filter((place) => place > 0 && place < text.length),
  text.length,
];

/** The paragraph with its words broken at `places` only. */
export function withHyphensAt(
  paragraph: string,
  places: readonly number[],
): string {
  let at = 0;
  const marked = paragraph.replace(
    RUN,
    (_, properties: string | undefined, inside: string) =>
      `<w:r>${properties ?? ""}${inside.replace(
        PIECE,
        (piece, xml: string | undefined) => {
          if (xml === undefined) {
            at += 1;
            return piece;
          }
          const text = decode(xml);
          const cuts = cutsIn(
            places.map((place) => place - at),
            text,
          );
          at += text.length;
          return cuts.length === 1
            ? piece
            : cuts
                .map((cut, index) =>
                  textElement(text.slice(cuts[index - 1] ?? 0, cut)),
                )
                .join("<w:softHyphen/>");
        },
      )}</w:r>`,
  );
  return withoutHyphenation(marked);
}
