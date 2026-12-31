import { unzipSync, zipSync } from "fflate";
import type { Journal } from "@typslate/core";
import { installedFonts } from "./resources.js";
import { settleFiles, Unsettled } from "./settle.js";

export { matchTypst, type MatchOptions } from "./match.js";

export interface SettleOptions {
  /** Where to note that the pages could not be worked out, and why. */
  readonly journal?: Journal;
}

/**
 * The document as it should be on the pages Word breaks it into: the tables
 * of contents carry Word's page numbers, and no page starts with an empty
 * line that only parted two blocks. The text stays as it is.
 *
 * The pages come from a model of Word's layout, which needs the fonts Word
 * would use. Where they are missing the document is returned unchanged, with
 * a note in the journal.
 */
export function settlePages(
  docx: Uint8Array,
  { journal }: SettleOptions = {},
): Uint8Array {
  const files = unzipSync(docx);
  try {
    const settled = settleFiles(files, installedFonts());
    return settled === files ? docx : zipSync(settled);
  } catch (error) {
    if (!(error instanceof Unsettled)) throw error;
    journal?.note(
      "word-pages",
      `the pages of Word could not be worked out: ${error.message}`,
    );
    return docx;
  }
}
