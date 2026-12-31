/** A document that prints in Word as Typst printed it, as near as it goes. */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import type { DocumentLayout, Journal } from "@typslate/core";
import { fillPages } from "./fields.js";
import { fitPages } from "./fit/index.js";
import { embedFonts, type EmbeddedFont } from "./font/embed.js";
import {
  familiesOf,
  printedFamilies,
  renameFonts,
  slotsOf,
} from "./font/families.js";
import { readTables, writeTables } from "./font/sfnt.js";
import { embeddable, toTrueType } from "./font/truetype.js";
import type { FamilyFiles, FontConfig } from "./model/library.ts";
import { hyphenationOf, installedFonts, wordFamilies } from "./resources.js";
import {
  missingFonts,
  pagesOf,
  settleFiles,
  Unsettled,
  type Files,
} from "./settle.js";

export interface MatchOptions {
  /** Where to note what could not be done, and how alike the pages became. */
  readonly journal?: Journal;
  /**
   * Whether the document is in a style of its own, not Typst's: the fonts
   * Word has are then kept.
   */
  readonly restyled?: boolean;
}

const DOCUMENT = "word/document.xml";
const STYLES = "word/styles.xml";

/** Bigger fonts, in bytes, are left out: those of East Asian scripts. */
const MOST_BYTES = 8_000_000;

/**
 * The document with the fonts Typst printed it in, and changed so that Word
 * breaks its lines and pages where Typst did, as a model of Word's layout
 * has it: by the spaces between blocks and letters, by the margins and by
 * hyphens. The text stays as it is.
 *
 * `layout` is what `readLayout` of `@typslate/core` gives. What cannot be
 * done is left out, with a note in the journal.
 */
export function matchTypst(
  docx: Uint8Array,
  layout: DocumentLayout,
  { journal, restyled = false }: MatchOptions = {},
): Uint8Array {
  const directory = mkdtempSync(path.join(tmpdir(), "typslate-fonts-"));
  try {
    const { files, fonts } = withFonts(
      unzipSync(docx),
      layout,
      directory,
      restyled,
      journal,
    );
    return zipSync(fitted(files, layout, fonts, journal));
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

const isText = (name: string) => /\.(?:xml|rels)$/.test(name);

/** The XML files of the document as text. */
const textsOf = (files: Files) =>
  Object.fromEntries(
    Object.entries(files)
      .filter(([name]) => isText(name))
      .map(([name, data]) => [name, strFromU8(data)]),
  );

const bytesOf = (texts: Readonly<Record<string, string>>): Files =>
  Object.fromEntries(
    Object.entries(texts).map(([name, text]) => [name, strToU8(text)]),
  );

/**
 * The document in the fonts Typst used, with those Word has not inside it;
 * and where the model finds them, as files in `directory`.
 */
function withFonts(
  files: Files,
  layout: DocumentLayout,
  directory: string,
  restyled: boolean,
  journal: Journal | undefined,
): { files: Files; fonts: FontConfig } {
  const note = (message: string) => journal?.note("word-fonts", message);
  if (!layout.fonts) {
    note(
      "the fonts of Typst were not put into the document: the layout adapter did not write them",
    );
    return { files, fonts: {} };
  }
  const texts = textsOf(files);
  const ofWord = wordFamilies();
  const hasWord = (family: string) => ofWord.has(family.toLowerCase());
  const renamed = renameFonts(
    texts,
    printedFamilies(texts, layout, { hasWord, restyled }),
  );
  const embedded: EmbeddedFont[] = [];
  const fonts: FontConfig = {};
  for (const family of [...familiesOf(renamed)].sort()) {
    const paths: Partial<FamilyFiles> = {};
    for (const [slot, { data, index }] of slotsOf(family, layout)) {
      const own = writeTables(readTables(data, index));
      let usable = own;
      const refusal = hasWord(family)
        ? undefined
        : own.length > MOST_BYTES
          ? "it is too big"
          : !embeddable(own)
            ? "its licence does not allow it"
            : undefined;
      if (refusal) note(`the font ${family} was not embedded: ${refusal}`);
      else if (!hasWord(family))
        try {
          usable = toTrueType(own, { family, slot });
          embedded.push({ family, slot, data: usable });
        } catch (error) {
          note(
            `the font ${family} was not embedded: ${error instanceof Error ? error.message : String(error)}`,
          );
        }
      const file = path.join(
        directory,
        `${Object.keys(fonts).length}-${slot}.ttf`,
      );
      writeFileSync(file, usable);
      paths[slot] = file;
      paths.regular ??= file;
    }
    if (paths.regular) fonts[family] = { ...paths, regular: paths.regular };
  }
  const added = embedFonts(renamed, embedded);
  return { files: { ...files, ...bytesOf(renamed), ...added }, fonts };
}

/** The document fitted to Typst's pages, where they can be worked out. */
function fitted(
  files: Files,
  { pages }: DocumentLayout,
  config: FontConfig,
  journal: Journal | undefined,
): Files {
  const fonts = installedFonts(config);
  const unfitted = (why: string) => {
    journal?.note(
      "word-fit",
      `the document was not fitted to Typst's pages: ${why}`,
    );
    return files;
  };
  try {
    files = settleFiles(files, fonts);
    const texts = textsOf(files);
    const fit = fitPages(
      texts,
      pages,
      fonts,
      hyphenationOf((texts[STYLES] ?? "") + texts[DOCUMENT]),
    );
    if (fonts.missing.size > 0) return unfitted(missingFonts(fonts));
    if (!fit)
      return unfitted("it has less than half of the words Typst printed");
    const { xml, spans, lines } = fit.view;
    const percent = (share: number) => `${Math.round(share * 100)} %`;
    journal?.note(
      "word-fit",
      `the pages were fitted to Typst's: by the model of Word they are ${percent(fit.after)} alike, before ${percent(fit.before)}`,
    );
    return {
      ...files,
      [DOCUMENT]: strToU8(fillPages(xml, pagesOf(xml, spans, lines))),
    };
  } catch (error) {
    if (error instanceof Unsettled) return unfitted(error.message);
    return unfitted(error instanceof Error ? error.message : String(error));
  }
}
