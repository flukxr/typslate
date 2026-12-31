import { readDocx } from "./document.ts";
import type { Library } from "./library.ts";
import { paginate, type OutLine } from "./pages.ts";

export interface Options { hyphenate?: (word: string, lang: string) => number[] }
export interface Layout { pages: number; lines: OutLine[]; missingFonts: string[]; warnings: string[] }

/** Lays a DOCX out in lines and pages as Word would. */
export function layoutDocx(data: Uint8Array, fonts: Library, options: Options = {}): Layout {
  const doc = readDocx(data, fonts);
  const lines = paginate(doc, { fonts, settings: doc.settings, ...options });
  const warnings: string[] = [];
  if (doc.settings.mode < 15) warnings.push(`compatibility mode ${doc.settings.mode}: the rules are checked for 15 only`);
  if (doc.settings.autoHyphenation && !options.hyphenate) warnings.push("the document turns hyphenation on, but no dictionary is given");
  return { pages: lines[lines.length - 1]?.page ?? 1, lines, missingFonts: [...fonts.missing], warnings };
}
export { Library } from "./library.ts";
export type { OutLine } from "./pages.ts";
export { hyphenator, readPatterns } from "./hyphenate.ts";
