/**
 * The numbers of Cambria Math from JSON in place of the font file: for where the font itself is missing.
 * The format is that of the tables of the Oxi project (MPL-2.0); the tables themselves are not part of this repository.
 */
import { existsSync, readFileSync } from "node:fs";
import type { MathFont } from "./mathfont.ts";

export interface MathTables { constants: string; advances: string; heights: string; variants: string }
interface Variant { codepoint: number; variants: { advance: number }[] }

export function mathFromTables(paths: MathTables, resolve: (path: string) => string): MathFont | undefined {
  const files = [paths.constants, paths.advances, paths.heights, paths.variants].map(resolve);
  if (!files.every((f) => existsSync(f))) return undefined;
  const [constants, advances, heights, variants] = files.map((f) => JSON.parse(readFileSync(f, "utf8")));
  const grown = new Map((variants.vertical_variants as Variant[]).map((v) => [v.codepoint, v.variants.map((x) => x.advance)]));
  return {
    unitsPerEm: constants.upm, constants: constants.math_constants, ascent: 1593 + 353, descent: 455,
    has: (code) => advances.advances[String(code)] !== undefined,
    advance: (code) => advances.advances[String(code)] ?? advances.advances["13"],
    slant: () => 0, cut: () => 0, wide: (code) => advances.advances[String(code)] ?? 0,
    ink: (code) => heights.heights[String(code)] ?? [0, 0],
    variants: (code) => grown.get(code) ?? [],
  };
}
