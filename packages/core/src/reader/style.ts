import type {
  Alignment,
  DocumentStyle,
  PageStyle,
  ParagraphStyle,
  TextStyle,
} from "../ir/types.js";
import type { Probe } from "./raw.js";
import {
  inPlace,
  laidHeadingOf,
  type PrintedHeadingStyle,
} from "./heading-layout.js";

/**
 * The document's style from the `par-style` and `heading-style` probes: the
 * settings paragraphs have on most pages, and most headings of each level
 * share. A title page of many short lines outnumbers the paragraphs of a
 * short document, but takes one page. Records
 * inside the outline and the bibliography are left out, since their
 * paragraphs are Typst's own entries rather than the document's.
 *
 * With a layout adapter, `laid-heading` records tell how each heading was
 * printed; they stand in for the headings the probe did not reach, in their
 * place in the document.
 */
export function stylesOf(
  probes: readonly Probe[],
  bodyText: (value: unknown) => string,
): { style?: DocumentStyle; headings: PrintedHeadingStyle[] } {
  const paragraphs: ParagraphStyle[] = [];
  const pages: PageStyle[] = [];
  /** The printed page each of `paragraphs`, and of `pages`, is on. */
  const onPage: (number | undefined)[] = [];
  const pagesOn: (number | undefined)[] = [];
  const probed: PrintedHeadingStyle[] = [];
  const laid: Probe[] = [];
  const code: TextStyle[] = [];
  let nested = 0;
  for (const probe of probes) {
    switch (probe.k) {
      case "outline":
      case "bibliography":
      case "bibliography-span":
        nested++;
        break;
      case "/outline":
      case "/bibliography":
      case "/bibliography-span":
        nested = Math.max(nested - 1, 0);
        break;
      case "par-style": {
        if (nested > 0) break;
        const at = numberOf((probe.at as { page?: unknown } | undefined)?.page);
        paragraphs.push(paragraphStyleOf(probe));
        onPage.push(at);
        const page = pageStyleOf(probe.page);
        if (page) {
          pages.push(page);
          pagesOn.push(at);
        }
        break;
      }
      case "heading-style": {
        if (nested > 0) break;
        const level = numberOf(probe.level);
        if (level === undefined) break;
        // In a table cell a heading stands where the cell does, and Typst
        // drops the space around blocks at the cell's edges: neither tells
        // how its level is set out
        const placed = probe["in-cell"] !== true;
        probed.push({
          text: bodyText(probe.body)
            .replace(/[ \t\n]+/g, " ")
            .trim(),
          ...(typeof probe.label === "string" ? { label: probe.label } : {}),
          style: compact({
            level,
            ...textStyleOf(probe),
            indent: placed ? numberOf(probe.indent) : undefined,
            above: placed ? numberOf(probe.above) : undefined,
            below: placed ? numberOf(probe.below) : undefined,
            startsPage: probe["page-top"] === true ? true : undefined,
          }),
        });
        break;
      }
      case "laid-heading":
        laid.push(probe);
        break;
      case "raw-style": {
        // Only the look of code: where it stands is its paragraph's
        if (nested > 0) break;
        const { fonts, size } = textStyleOf(probe);
        code.push(compact({ fonts, size }));
        break;
      }
    }
  }

  const page = mostCommon(pages, pagesOn);
  const body = mostCommon(paragraphs, onPage);
  const headings = inPlace(
    probed,
    laid.flatMap((record) => laidHeadingOf(record, page) ?? []),
  );
  const levels = [...new Set(headings.map((item) => item.style.level))].sort(
    (a, b) => a - b,
  );
  const headingStyles = levels.map((level) => {
    const ofLevel = headings.filter((item) => item.style.level === level);
    // A heading printed as something else tells nothing of its level
    const plain = ofLevel.filter((item) => !item.instead);
    const common = mostCommon(
      (plain.length > 0 ? plain : ofLevel).map((item) => item.style),
    )!;
    if (common.hyphenate !== undefined) return common;
    const told = ofLevel.filter((item) => item.broken !== undefined);
    return told.length === 0
      ? common
      : { ...common, hyphenate: told.some((item) => item.broken) };
  });
  const style = compact({
    page,
    body,
    headings: headingStyles.length > 0 ? headingStyles : undefined,
    code: mostCommon(code),
  });
  return {
    ...(Object.keys(style).length > 0 ? { style } : {}),
    headings,
  };
}

function paragraphStyleOf(probe: Probe): ParagraphStyle {
  return compact({
    ...textStyleOf(probe),
    lang: typeof probe.lang === "string" ? probe.lang : undefined,
    justify: typeof probe.justify === "boolean" ? probe.justify : undefined,
    leading: numberOf(probe.leading),
    spacing: numberOf(probe.spacing),
    firstLineIndent: numberOf(probe.indent),
    indentAll:
      typeof probe["indent-all"] === "boolean"
        ? probe["indent-all"]
        : undefined,
  });
}

function positive(value: number | undefined): number | undefined {
  return value !== undefined && value > 0 ? value : undefined;
}

function textStyleOf(probe: Probe): TextStyle {
  const fonts = Array.isArray(probe.fonts)
    ? probe.fonts.filter((font): font is string => typeof font === "string")
    : [];
  return compact({
    fonts: fonts.length > 0 ? fonts : undefined,
    size: numberOf(probe.size),
    weight: weightOf(probe.weight),
    // A font Typst could not find, with `fallback: false`, sets no glyphs
    // and measures no height; Word sets the text in a font of its own
    lineHeight: positive(numberOf(probe["line-height"])),
    align: ALIGNMENTS.find((align) => align === probe.align),
    hyphenate:
      typeof probe.hyphenate === "boolean" ? probe.hyphenate : undefined,
    tracking: numberOf(probe.tracking) || undefined,
  });
}

export function pageStyleOf(value: unknown): PageStyle | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const page = value as Record<string, unknown>;
  const margin = (page.margin ?? {}) as Record<string, unknown>;
  const width = numberOf(page.width);
  const height = numberOf(page.height);
  const [top, right, bottom, left] = [
    margin.top,
    margin.right,
    margin.bottom,
    margin.left,
  ].map(numberOf);
  if (
    width === undefined ||
    height === undefined ||
    top === undefined ||
    right === undefined ||
    bottom === undefined ||
    left === undefined
  )
    return undefined;
  return { width, height, margin: { top, right, bottom, left } };
}

export const ALIGNMENTS: readonly Alignment[] = [
  "start",
  "end",
  "left",
  "center",
  "right",
];

/** Typst's named weights; a weight may also be a number. */
const WEIGHTS: Readonly<Record<string, number>> = {
  thin: 100,
  extralight: 200,
  light: 300,
  regular: 400,
  medium: 500,
  semibold: 600,
  bold: 700,
  extrabold: 800,
  black: 900,
};

export function weightOf(value: unknown): number | undefined {
  if (typeof value === "number") return value;
  return typeof value === "string" ? WEIGHTS[value] : undefined;
}

/**
 * A colour as `rrggbb`, from how Typst writes it. One that lets what is
 * behind it through is given as it looks on white.
 */
export function colorOf(value: unknown): string | undefined {
  const found =
    typeof value === "string" && /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(value);
  if (!found) return undefined;
  const [, color, alpha = "ff"] = found;
  const share = parseInt(alpha, 16) / 255;
  return color!.toLowerCase().replace(/../g, (part) =>
    Math.round(255 + (parseInt(part, 16) - 255) * share)
      .toString(16)
      .padStart(2, "0"),
  );
}

/** A length in points, to a hundredth: finer than that is float noise. */
export function numberOf(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.round(value * 100) / 100
    : undefined;
}

/**
 * The value that occurs most often, the first of them on a tie. Where it is
 * known which page each value is `on`, the one on most pages comes first.
 */
function mostCommon<T>(
  values: readonly T[],
  on: readonly (number | undefined)[] = [],
): T | undefined {
  const counts = new Map<
    string,
    { value: T; count: number; pages: Set<number | undefined> }
  >();
  values.forEach((value, index) => {
    const key = JSON.stringify(value);
    const entry = counts.get(key) ?? { value, count: 0, pages: new Set() };
    entry.count++;
    entry.pages.add(on[index]);
    counts.set(key, entry);
  });
  let best: { value: T; count: number; pages: Set<unknown> } | undefined;
  for (const entry of counts.values())
    if (
      !best ||
      entry.pages.size > best.pages.size ||
      (entry.pages.size === best.pages.size && entry.count > best.count)
    )
      best = entry;
  return best?.value;
}

/** Fields that may be `undefined` become optional ones. */
type Compact<T> = {
  [K in keyof T as undefined extends T[K] ? never : K]: T[K];
} & {
  [K in keyof T as undefined extends T[K] ? K : never]?: Exclude<
    T[K],
    undefined
  >;
};

/** The object without its `undefined` fields. */
export function compact<T extends object>(value: T): Compact<T> {
  return Object.fromEntries(
    Object.entries(value).filter(([, field]) => field !== undefined),
  ) as Compact<T>;
}
