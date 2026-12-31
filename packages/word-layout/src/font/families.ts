/** The families a document names, next to those Typst printed it in. */
import type { DocumentLayout, LayoutFont } from "@typslate/core";
import type { Slot } from "./truetype.js";

/** The name of a font in the properties of text. */
const FONT_NAME = /w:(ascii|hAnsi|cs|eastAsia)="([^"]+)"/g;
const MAIN_NAME = /w:ascii="([^"]+)"/;

/** Families for formulas and emoji, which no text is set in on purpose. */
const SPECIAL = /\b(?:Math|Emoji)\b/;

const SEMIBOLD = 600;

/** Counts by name. */
class Tally extends Map<string, number> {
  add(name: string, count = 1): void {
    this.set(name, (this.get(name) ?? 0) + count);
  }

  /** The name counted most. */
  get most(): string | undefined {
    return [...this].sort(([, a], [, b]) => b - a)[0]?.[0];
  }
}

const isItalic = (style: string) => style !== "normal";

/** The parts of a DOCX that may name fonts. */
const namesFonts = (part: string) =>
  /^word\/[^/]+\.xml$/.test(part) && part !== "word/fontTable.xml";

/** The document with other names for its fonts, where `names` has one. */
export function renameFonts(
  parts: Readonly<Record<string, string>>,
  names: ReadonlyMap<string, string>,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(parts).map(([part, xml]) => [
      part,
      namesFonts(part)
        ? xml.replace(
            FONT_NAME,
            (_, kind: string, name: string) =>
              `w:${kind}="${names.get(name) ?? name}"`,
          )
        : xml,
    ]),
  );
}

/** Every family the document names. */
export function familiesOf(
  parts: Readonly<Record<string, string>>,
): Set<string> {
  return new Set(
    Object.entries(parts)
      .filter(([part]) => namesFonts(part))
      .flatMap(([, xml]) =>
        [...xml.matchAll(new RegExp(MAIN_NAME, "g"))].map((found) => found[1]!),
      ),
  );
}

/**
 * The family Typst printed in place of one the document names. Typst takes
 * the first font of a list that it has; the document names the first of the
 * list, so the family it was printed in is found by the words set in it.
 *
 * A family Typst did print keeps its name, as Typst spells it, and so does
 * one Word has where nothing in that font was printed. A document rewritten
 * in a style of its own (`restyled`) keeps every font Word has.
 */
export function printedFamilies(
  parts: Readonly<Record<string, string>>,
  layout: DocumentLayout,
  {
    hasWord,
    restyled = false,
  }: { hasWord: (family: string) => boolean; restyled?: boolean },
): Map<string, string> {
  const printed = new Map<string, string>();
  const use = new Tally();
  const familyOfWord = new Map<string, Tally>();
  for (const { items } of layout.pages)
    for (const item of items) {
      if (item.t !== "text") continue;
      printed.set(item.font.toLowerCase(), item.font);
      if (SPECIAL.test(item.font)) continue;
      use.add(item.font, item.text.length);
      for (const word of item.text.split(/\s+/)) {
        let tally = familyOfWord.get(word);
        if (!tally) familyOfWord.set(word, (tally = new Tally()));
        tally.add(item.font);
      }
    }

  const votes = new Map<string, Tally>();
  for (const [family, word] of wordsByFamily(parts)) {
    const found = familyOfWord.get(word)?.most;
    if (word === "" || found === undefined) continue;
    let tally = votes.get(family);
    if (!tally) votes.set(family, (tally = new Tally()));
    tally.add(found);
  }

  const leading = use.most;
  const names = new Map<string, string>();
  for (const family of familiesOf(parts)) {
    if (restyled && hasWord(family)) continue;
    const name =
      printed.get(family.toLowerCase()) ??
      votes.get(family)?.most ??
      (hasWord(family) ? family : leading);
    if (name !== undefined && name !== family) names.set(family, name);
  }
  return names;
}

/** The words of the text, each with the family the document names for it. */
function* wordsByFamily(
  parts: Readonly<Record<string, string>>,
): Generator<[string, string]> {
  const styles = parts["word/styles.xml"] ?? "";
  const usual = /<w:docDefaults>[\s\S]*?<\/w:docDefaults>/.exec(styles)?.[0];
  const base = MAIN_NAME.exec(usual ?? "")?.[1];
  const ofStyle = new Map<string, string>();
  for (const [style] of styles.matchAll(/<w:style\b[\s\S]*?<\/w:style>/g)) {
    const family = MAIN_NAME.exec(style)?.[1];
    const id = /w:styleId="([^"]+)"/.exec(style)?.[1];
    if (family !== undefined && id !== undefined) ofStyle.set(id, family);
  }
  const document = parts["word/document.xml"] ?? "";
  for (const [run] of document.matchAll(/<w:r>[\s\S]*?<\/w:r>/g)) {
    const style = /<w:rStyle w:val="([^"]+)"/.exec(run)?.[1];
    const family = MAIN_NAME.exec(run)?.[1] ?? ofStyle.get(style ?? "") ?? base;
    if (family === undefined) continue;
    const text = [...run.matchAll(/<w:t\b[^>]*>([^<]*)</g)]
      .map((found) => found[1])
      .join(" ");
    for (const word of text.split(/\s+/)) yield [family, word];
  }
}

/**
 * The fonts of a family for the four places Word has in it: of the weights
 * Typst printed the one most of the text is in.
 */
export function slotsOf(
  family: string,
  { pages, fonts }: DocumentLayout,
): Map<Slot, LayoutFont> {
  const own = (fonts ?? []).filter((font) => font.family === family);
  const key = (weight: number, style: string) => `${weight} ${style}`;
  const use = new Tally();
  for (const { items } of pages)
    for (const item of items)
      if (item.t === "text" && item.font === family)
        use.add(key(item.weight, item.style), item.text.length);
  const slots = new Map<Slot, LayoutFont>();
  for (const [slot, bold, italic] of [
    ["regular", false, false],
    ["bold", true, false],
    ["italic", false, true],
    ["boldItalic", true, true],
  ] as const) {
    const best = own
      .filter(
        ({ weight, style }) =>
          weight >= SEMIBOLD === bold && isItalic(style) === italic,
      )
      .map((font) => ({
        font,
        used: use.get(key(font.weight, font.style)) ?? 0,
      }))
      .sort((a, b) => b.used - a.used)[0];
    if (best) slots.set(slot, best.font);
  }
  return slots;
}
