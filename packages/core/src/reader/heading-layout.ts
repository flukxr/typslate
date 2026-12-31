/** Headings as Typst laid them out, apart from the style of their level. */
import type { Alignment, HeadingStyle, PageStyle } from "../ir/types.js";
import { pitchOf, type PagedLine } from "./paged/lines.js";
import type { Probe } from "./raw.js";
import { compact, numberOf, weightOf } from "./style.js";

/** Settings one heading was laid out with, to find it in the content tree. */
export interface PrintedHeadingStyle {
  /** Plain text of the heading's body. */
  readonly text: string;
  readonly label?: string;
  readonly style: HeadingStyle;
  /** Number of lines it was set on, where the layout tells. */
  readonly lines?: number;
  /** Distance between the baselines of its lines, when it has more than one. */
  readonly pitch?: number;
  /** Whether a word of it is broken; undefined where the layout does not tell. */
  readonly broken?: boolean;
  /** Whether its text is printed in capitals it is not written in. */
  readonly capitals?: boolean;
  /** What the layout knows it by, for what leads to it. */
  readonly id?: string;
  /**
   * The lines a show rule printed above its text, such as "Appendix A", by
   * which readers know it as much as by the text.
   */
  readonly lead?: readonly PagedLine[];
  /** What was printed in place of its text, when none of the text was. */
  readonly instead?: readonly PagedLine[];
}

/**
 * The headings the probe saw, with those only the layout saw in their place:
 * the layout holds every heading in order, so one the probe did not see
 * goes before the next one it did.
 */
export function inPlace(
  probed: readonly PrintedHeadingStyle[],
  laid: readonly PrintedHeadingStyle[],
): PrintedHeadingStyle[] {
  const out: PrintedHeadingStyle[] = [];
  let next = 0;
  for (const heading of laid) {
    const at = probed.findIndex(
      (item, index) =>
        index >= next &&
        item.style.level === heading.style.level &&
        (heading.label !== undefined
          ? item.label === heading.label
          : keyOf(item.text) === keyOf(heading.text)),
    );
    if (at === -1) out.push(heading);
    else {
      // The probe's settings, with what only the layout tells
      const { text: _, label: __, style: ___, ...laidOut } = heading;
      out.push(...probed.slice(next, at), { ...probed[at]!, ...laidOut });
      next = at + 1;
    }
  }
  out.push(...probed.slice(next));
  return out;
}

/**
 * The lines of a heading in three parts: those a show rule printed above
 * its text, those its text is on, and, when none of the text was printed,
 * what was in its place. `body` is the text the document gives it.
 */
function partsOf(
  lines: readonly PagedLine[],
  body: string,
): {
  lead: readonly PagedLine[];
  own: readonly PagedLine[];
  instead?: readonly PagedLine[];
} {
  const wanted = core(body);
  const printed = lines.map((line) => core(line.text));
  if (wanted === "" || printed.join("") === "") return { lead: [], own: lines };
  let at = printed.join("").lastIndexOf(wanted);
  if (at < 0) {
    // References and formulas print other text than the body holds, and the
    // body holds the text of a footnote, joined to the word before it: only
    // where none of its words is found was something else printed
    const words = wordsOf(body);
    const all = printed.join("");
    const own = lines
      .flatMap((line) => wordsOf(line.text))
      // Without the mark of the footnote
      .map((word) => word.replace(/\p{N}+$/u, ""));
    return words.length === 0 ||
      words.some((word) => all.includes(word)) ||
      (own.some(Boolean) && own.every((word) => wanted.includes(word)))
      ? { lead: [], own: lines }
      : { lead: [], own: lines, instead: lines };
  }
  let first = 0;
  while (at >= printed[first]!.length) at -= printed[first++]!.length;
  return { lead: lines.slice(0, first), own: lines.slice(first) };
}

/** The words of a text long enough to tell it by, in small letters. */
const wordsOf = (text: string): string[] =>
  (text.match(/[\p{L}\p{N}]{3,}/gu) ?? []).map(core);

/** The letters and digits of a text, in small letters. */
export function core(text: string): string {
  return text.toLocaleLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

/**
 * What a heading is found by among those printed: its letters and digits,
 * or, where it has none, its other signs. Spaces and quotation marks the two
 * sides may tell differently.
 */
export const keyOf = (text: string): string =>
  core(text) || text.replace(/\s+/gu, "");

/**
 * A heading's style from how the layout printed it. Its indent, whether it
 * starts a page and its alignment are measured from the page's margins, as
 * the probe measures them; the space above and below it is not known.
 */
export function laidHeadingOf(
  record: Probe,
  page: PageStyle | undefined,
): PrintedHeadingStyle | undefined {
  const level = numberOf(record.level);
  if (level === undefined || typeof record.text !== "string") return undefined;
  const x = numberOf(record.x);
  const y = numberOf(record.y);
  const { lead, own, instead } = partsOf(
    Array.isArray(record.lines) ? (record.lines as PagedLine[]) : [],
    record.text,
  );
  const lines = own;
  const margin = page?.margin;
  const pitch = pitchOf(lines);
  const upper = (text: string) => text === text.toLocaleUpperCase();
  const largest = lines.reduce<PagedLine | undefined>(
    (best, line) => (best && best.size >= line.size ? best : line),
    undefined,
  );
  return {
    text: record.text.replace(/[ \t\n]+/g, " ").trim(),
    ...(typeof record.id === "string" ? { id: record.id } : {}),
    ...(lines.length > 0
      ? { lines: lines.length, broken: lines.some((line) => line.broken) }
      : {}),
    ...(pitch !== undefined ? { pitch } : {}),
    ...(lines.length > 0 && !instead && !upper(record.text)
      ? { capitals: lines.every((line) => upper(line.text)) }
      : {}),
    ...(lead.length > 0 ? { lead } : {}),
    ...(instead ? { instead } : {}),
    // The layout writes a label as Typst shows it, `<name>`; the probe `name`
    ...(typeof record.label === "string"
      ? { label: record.label.replace(/^<(.*)>$/s, "$1") }
      : {}),
    style: compact({
      level,
      fonts: typeof record.font === "string" ? [record.font] : undefined,
      size: numberOf(largest?.size ?? record.size),
      weight: weightOf(largest?.weight ?? record.weight),
      align:
        page && margin && x !== undefined
          ? lineAlign(lines, x, page.width - margin.right)
          : undefined,
      indent: margin && x !== undefined ? numberOf(x - margin.left) : undefined,
      startsPage:
        margin && y !== undefined && y - margin.top < 1 ? true : undefined,
    }),
  };
}

/**
 * How lines in a block from `left` to `right` are aligned: all ending at the
 * right edge, `end`; centred on it, `center`; otherwise `start`. A line
 * that fills the width tells nothing, nor does where an `open` line ends,
 * so a block of only such lines has no alignment it tells.
 */
export function lineAlign(
  all: readonly { left: number; right: number; open?: boolean }[],
  left: number,
  right: number,
): Alignment | undefined {
  const edge = (line: { left: number }) => Math.abs(line.left - left) < 1;
  // An open line at the left edge may fill the width
  const told = all.filter(
    (line) => !line.open && (!edge(line) || Math.abs(line.right - right) >= 1),
  );
  if (told.length === 0) return undefined;
  const middle = (left + right) / 2;
  const away = [
    ...told,
    ...all.filter((line) => line.open && !edge(line)),
  ].every((line) => line.left > left + 1);
  // Large type may hang a little over the edge
  const ends = ({ left: start, right: end }: { left: number; right: number }) =>
    Math.abs(end - right) < 1 || (end > right && start > middle);
  if (away && told.every(ends)) return "end";
  if (
    away &&
    told.every((line) => Math.abs((line.left + line.right) / 2 - middle) < 2)
  )
    return "center";
  return "start";
}

/** Settings of `style` that differ from `base`, if any. */
export function headingOverrides(
  style: HeadingStyle,
  base: HeadingStyle | undefined,
): Partial<Omit<HeadingStyle, "level">> | undefined {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(style)) {
    // Where a page breaks depends on the pages around it, so only a level's
    // style says whether its headings start one
    if (key === "level" || key === "startsPage") continue;
    const other = base?.[key as keyof HeadingStyle];
    if (JSON.stringify(value) !== JSON.stringify(other)) out[key] = value;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}
