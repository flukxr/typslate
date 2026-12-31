/** How text looks, where it is set apart from the body text. */
import type { DocumentStyle, RunStyle } from "../../ir/types.js";
import type { PrintedText } from "../raw.js";
import { colorOf, weightOf } from "../style.js";

export interface Look {
  readonly style?: RunStyle;
  /** `upper` capitalises the text. */
  readonly upper?: true;
  /** `lower` sets the text in small letters. */
  readonly lower?: true;
}

/** Part of a `text` node's text, as it is written there. */
export interface LookPart {
  readonly text: string;
  readonly look?: Look;
}

/** Sizes closer than this to the body text's are taken as the same. */
const SIZE_TOLERANCE = 0.5;

/** What body text looks like; text that differs from it is styled. */
interface Baseline {
  readonly fill: string | null | undefined;
  readonly size: number | undefined;
  readonly bold: boolean;
}

export function baselineOf(
  stream: readonly PrintedText[],
  style: DocumentStyle | undefined,
): Baseline {
  const pieces = stream.filter((piece) => piece.k === "t");
  return {
    // The colour of body text is the one most text has
    fill: mostCommon(pieces.map((piece) => piece.fill)),
    size: style?.body?.size,
    bold: (style?.body?.weight ?? 400) >= 600,
  };
}

export function lookOf(
  piece: PrintedText,
  baseline: Baseline,
): Look | undefined {
  const weight = weightOf(piece.wt);
  const run: { -readonly [K in keyof RunStyle]: RunStyle[K] } = {};
  if (!baseline.bold && weight !== undefined && weight >= 600) run.bold = true;
  if (piece.it === true) run.italic = true;
  if (
    baseline.size !== undefined &&
    typeof piece.z === "number" &&
    Math.abs(piece.z - baseline.size) >= SIZE_TOLERANCE
  )
    run.size = Math.round(piece.z * 100) / 100;
  const color = piece.fill !== baseline.fill && colorOf(piece.fill);
  if (color) run.color = color;
  const styled = Object.keys(run).length > 0;
  if (!styled && piece.up !== true && piece.lo !== true) return undefined;
  return {
    ...(styled ? { style: run } : {}),
    ...(piece.up === true ? { upper: true as const } : {}),
    ...(piece.lo === true ? { lower: true as const } : {}),
  };
}

export function mostCommon<T>(values: readonly T[]): T | undefined {
  const counts = new Map<T, number>();
  let best: T | undefined;
  for (const value of values) {
    const count = (counts.get(value) ?? 0) + 1;
    counts.set(value, count);
    if (best === undefined || count > counts.get(best)!) best = value;
  }
  return best;
}
