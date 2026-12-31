/** Fonts inside a DOCX, so that Word prints it alike where they are missing. */
import { createHash } from "node:crypto";
import type { Slot } from "./truetype.js";

export interface EmbeddedFont {
  readonly family: string;
  readonly slot: Slot;
  readonly data: Uint8Array;
}

const MAIN = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const RELATIONS =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PACKAGE = "http://schemas.openxmlformats.org/package/2006/relationships";
const DECLARATION = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

const ELEMENTS: Readonly<Record<Slot, string>> = {
  regular: "embedRegular",
  bold: "embedBold",
  italic: "embedItalic",
  boldItalic: "embedBoldItalic",
};

const FONT_TABLE = "word/fontTable.xml";
const FONT_LINKS = "word/_rels/fontTable.xml.rels";
const LINKS = "word/_rels/document.xml.rels";
const TYPES = "[Content_Types].xml";
const SETTINGS = "word/settings.xml";

/** What comes before the settings of fonts in `CT_Settings`. */
const EARLIER_SETTINGS =
  /<w:(?:writeProtection|view|zoom|removePersonalInformation|removeDateAndTime|doNotDisplayPageBoundaries|displayBackgroundShape|printPostScriptOverText|printFractionalCharacterWidth|printFormsData)\b[^>]*\/>/g;

const escape = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

/**
 * Adds the fonts to the document: `parts` holds its XML, changed in place;
 * the files of the fonts are returned by their names in the DOCX.
 */
export function embedFonts(
  parts: Record<string, string>,
  fonts: readonly EmbeddedFont[],
): Record<string, Uint8Array> {
  const files: Record<string, Uint8Array> = {};
  if (fonts.length === 0) return files;
  const links: string[] = [];
  const families = new Map<string, string[]>();
  fonts.forEach(({ family, slot, data }, index) => {
    const id = `rIdFont${index + 1}`;
    const name = `fonts/font${index + 1}.odttf`;
    const key = keyOf(data);
    files[`word/${name}`] = obscured(data, key);
    links.push(
      `<Relationship Id="${id}" Type="${RELATIONS}/font" Target="${name}"/>`,
    );
    const own = families.get(family) ?? [];
    own.push(`<w:${ELEMENTS[slot]} r:id="${id}" w:fontKey="{${key}}"/>`);
    families.set(family, own);
  });
  const entries = [...families]
    .map(
      ([family, own]) =>
        `<w:font w:name="${escape(family)}"><w:charset w:val="00"/><w:family w:val="auto"/><w:pitch w:val="variable"/>${own.join("")}</w:font>`,
    )
    .join("");
  parts[FONT_TABLE] =
    `${DECLARATION}<w:fonts xmlns:w="${MAIN}" xmlns:r="${RELATIONS}">${entries}</w:fonts>`;
  parts[FONT_LINKS] =
    `${DECLARATION}<Relationships xmlns="${PACKAGE}">${links.join("")}</Relationships>`;
  declare(parts);
  return files;
}

/** Tells the rest of the document that the parts with the fonts are there. */
function declare(parts: Record<string, string>): void {
  const change = (part: string, edit: (xml: string) => string) => {
    const xml = parts[part];
    if (xml === undefined) throw new Error(`the document has no ${part}`);
    parts[part] = edit(xml);
  };
  change(TYPES, (xml) => {
    const office = "application/vnd.openxmlformats-officedocument";
    // A type given twice makes the whole document unreadable to Word
    const typed = xml.includes('Extension="odttf"')
      ? xml
      : xml.replace(
          /<Types\b[^>]*>/,
          (open) =>
            `${open}<Default Extension="odttf" ContentType="${office}.obfuscatedFont"/>`,
        );
    return typed.includes("/word/fontTable.xml")
      ? typed
      : typed.replace(
          "</Types>",
          `<Override PartName="/word/fontTable.xml" ContentType="${office}.wordprocessingml.fontTable+xml"/></Types>`,
        );
  });
  change(LINKS, (xml) =>
    xml.includes("/fontTable")
      ? xml
      : xml.replace(
          "</Relationships>",
          `<Relationship Id="rIdFontTable" Type="${RELATIONS}/fontTable" Target="fontTable.xml"/></Relationships>`,
        ),
  );
  change(SETTINGS, (xml) => {
    const before =
      [...xml.matchAll(EARLIER_SETTINGS)].at(-1) ??
      /<w:settings\b[^>]*>/.exec(xml);
    if (!before) return xml;
    const at = before.index + before[0].length;
    return `${xml.slice(0, at)}<w:embedTrueTypeFonts/>${xml.slice(at)}`;
  });
}

/** An identifier the same font always gets, so equal input gives equal output. */
function keyOf(data: Uint8Array): string {
  const hex = createHash("sha256").update(data).digest("hex").toUpperCase();
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `5${hex.slice(13, 16)}`,
    `8${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join("-");
}

/** The font with its first 32 bytes hidden by its key, as DOCX has it. */
function obscured(data: Uint8Array, key: string): Uint8Array {
  const bytes = Buffer.from(key.replaceAll("-", ""), "hex").reverse();
  const out = data.slice();
  for (let at = 0; at < 32; at += 1) out[at]! ^= bytes[at % 16]!;
  return out;
}
