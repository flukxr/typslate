import type { Alignment, Length, Sides, TrackSize } from "../ir/types.js";

/** Points per unit Typst may write a length in. */
const POINTS: Readonly<Record<string, number>> = {
  pt: 1,
  mm: 72 / 25.4,
  cm: 72 / 2.54,
  in: 72,
};

/**
 * A length as Typst serialises it, such as `0% + 8pt` or `15%`. Undefined for
 * lengths relative to the font size (`em`), which depend on the context.
 */
export function lengthOf(value: unknown): Length | undefined {
  if (typeof value !== "string") return undefined;
  let pt = 0;
  let ratio = 0;
  for (const part of value.split("+")) {
    const match = /^\s*(-?[\d.]+)(pt|mm|cm|in|%)\s*$/.exec(part);
    if (!match) return undefined;
    const amount = Number(match[1]);
    if (match[2] === "%") ratio += amount / 100;
    else pt += amount * POINTS[match[2]!]!;
  }
  return { pt, ratio };
}

/** A column or row size: `auto`, a fraction such as `2fr`, or a length. */
export function trackOf(value: unknown): TrackSize | undefined {
  if (value === "auto") return { kind: "auto" };
  if (typeof value === "string") {
    const fr = /^\s*([\d.]+)fr\s*$/.exec(value);
    if (fr) return { kind: "fr", fr: Number(fr[1]) };
  }
  const length = lengthOf(value);
  return length && { kind: "length", ...length };
}

const HORIZONTAL: readonly Alignment[] = [
  "start",
  "end",
  "left",
  "center",
  "right",
];
const VERTICAL = ["top", "horizon", "bottom"] as const;

export interface Align {
  readonly x?: Alignment;
  readonly y?: (typeof VERTICAL)[number];
}

/** An alignment such as `center`, `bottom` or `center + horizon`. */
export function alignOf(value: unknown): Align {
  if (typeof value !== "string") return {};
  let out: { x?: Alignment; y?: (typeof VERTICAL)[number] } = {};
  for (const part of value.split("+").map((item) => item.trim())) {
    const x = HORIZONTAL.find((item) => item === part);
    const y = VERTICAL.find((item) => item === part);
    if (x) out = { ...out, x };
    if (y) out = { ...out, y };
  }
  return out;
}

/**
 * The space around a cell's content: one length for every side, or a
 * dictionary by side (`left`, `x`, `rest`, ...). Undefined when a side is
 * given relative to the font size.
 */
export function sidesOf(value: unknown, fallback: number): Sides | undefined {
  const points = (item: unknown): number | undefined => {
    if (item === undefined) return undefined;
    const length = lengthOf(item);
    return length && length.ratio === 0 ? length.pt : Number.NaN;
  };
  let sides: Sides;
  if (value === undefined) {
    sides = {
      top: fallback,
      right: fallback,
      bottom: fallback,
      left: fallback,
    };
  } else if (typeof value === "object" && value !== null) {
    const map = value as Record<string, unknown>;
    const rest = points(map.rest) ?? fallback;
    const x = points(map.x) ?? rest;
    const y = points(map.y) ?? rest;
    sides = {
      top: points(map.top) ?? y,
      right: points(map.right) ?? x,
      bottom: points(map.bottom) ?? y,
      left: points(map.left) ?? x,
    };
  } else {
    const all = points(value) ?? fallback;
    sides = { top: all, right: all, bottom: all, left: all };
  }
  return Object.values(sides).some(Number.isNaN) ? undefined : sides;
}
