/** How the letters of a formula look under the styles set on them. */
import type { MathStyle } from "../ir/types.js";

/** The styles in force where a letter stands, as Typst names them. */
export interface LetterStyles {
  readonly bold?: boolean;
  /** Undefined or `null` leaves it to the letter. */
  readonly italic?: boolean | null;
  readonly variant?: string | null;
}

const LATIN = /^[A-Za-z]$/;
const DIGIT = /^[0-9]$/;
const UPPER_GREEK = /^[Α-Ω∇ϴ]$/u;
const LOWER_GREEK = /^[α-ω∂ϵϑϰϕϱϖ]$/u;
const DOUBLE_STRUCK = /^[A-Za-z0-9∑ΓΠγπ]$/u;

/**
 * The look Typst prints `letter` in, by the rules of its `MathStyle::select`;
 * undefined for the look it has with no styles. `upright` letters, those of
 * quoted text and operators, are not slanted unless told to be.
 */
export function letterStyle(
  letter: string,
  { bold = false, italic, variant }: LetterStyles,
  upright: boolean,
): MathStyle | undefined {
  const latin = LATIN.test(letter);
  const digit = DIGIT.test(letter);
  const upper = UPPER_GREEK.test(letter);
  const lower = LOWER_GREEK.test(letter);
  const slanted = italic ?? (upright ? false : latin || lower);
  const weight = bold ? { bold: true as const } : {};
  switch (variant) {
    case "sans-serif":
      if (latin) return { alphabet: variant, ...weight, italic: slanted };
      if (digit) return { alphabet: variant, ...weight };
      // Unicode has these in bold only
      if (upper || lower)
        return { alphabet: variant, bold: true, italic: slanted };
      break;
    case "fraktur":
    case "calligraphic":
    case "script":
      if (latin) return { alphabet: variant, ...weight };
      break;
    case "monospace":
      if (latin || digit) return { alphabet: variant };
      break;
    case "double-struck":
      if (DOUBLE_STRUCK.test(letter)) return { alphabet: variant };
      break;
  }
  if (digit) return bold ? { bold } : undefined;
  if (!latin && !upper && !lower) return undefined;
  const usual = upright ? false : !upper;
  return bold || slanted !== usual ? { ...weight, italic: slanted } : undefined;
}
