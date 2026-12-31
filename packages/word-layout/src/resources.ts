/** What the layout model needs besides the document: fonts and hyphenation. */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { hyphenator, Library, readPatterns } from "./model/index.ts";
import type { FontConfig } from "./model/library.ts";

const data = (name: string) =>
  fileURLToPath(new URL(`../data/${name}`, import.meta.url));

/** Languages with hyphenation patterns here. */
const LANGUAGES = ["ru", "uk", "en", "de", "fr", "es"];

const windowsFonts = () =>
  JSON.parse(readFileSync(data("fonts.windows.json"), "utf8")) as FontConfig;

/** Whether a family comes with Windows or Office, in small letters. */
export function wordFamilies(): Set<string> {
  return new Set(Object.keys(windowsFonts()).map((name) => name.toLowerCase()));
}

/**
 * The fonts of Windows and Office this computer has, and those in `others`,
 * by the full paths of their files.
 */
export function installedFonts(others: FontConfig = {}): Library {
  const windows = process.env["SystemRoot"] ?? "C:/Windows";
  const here = Object.entries(windowsFonts()).flatMap(([name, files]) => {
    const moved = Object.fromEntries(
      Object.entries(files).map(([key, value]) => [
        key,
        typeof value === "string"
          ? value.replace(/^C:\/Windows(?=\/)/, () => windows)
          : value,
      ]),
    ) as unknown as typeof files;
    return existsSync(moved.regular) ? [[name, moved] as const] : [];
  });
  return new Library(
    { ...others, ...Object.fromEntries(here) },
    path.parse(windows).root,
  );
}

/** Where Word may break a word, for the languages `xml` is in. */
export function hyphenationOf(xml: string) {
  const used = new Set(
    [...xml.matchAll(/<w:lang\b[^>]*w:val="(\w+)/g)].map((found) => found[1]!),
  );
  const read = (name: string) => {
    const file = data(`hyphenation/${name}.txt`);
    return existsSync(file) ? readFileSync(file, "utf8") : "";
  };
  return hyphenator(
    new Map(
      LANGUAGES.filter((language) => used.has(language)).map((language) => [
        language,
        // What Word does with a word goes over the exceptions of TeX
        readPatterns(
          read(`${language}.pat`),
          `${read(`${language}.hyp`)}\n${read(`${language}.word`)}`,
        ),
      ]),
    ),
  );
}
