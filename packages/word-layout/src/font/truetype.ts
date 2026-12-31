/**
 * A font as Word takes it inside a document: TrueType outlines, one design,
 * and the name the document calls it by. Word passes over an embedded font
 * with PostScript outlines or variations, and prints another in its place
 * without a word.
 */
import { readOutlines } from "./cff.js";
import { writeOutlines } from "./glyf.js";
import {
  readTables,
  tableOf,
  viewOf,
  writeTables,
  type Tables,
} from "./sfnt.js";

/** The four fonts of a family Word tells apart. */
export type Slot = "regular" | "bold" | "italic" | "boldItalic";

const STYLE_NAMES: Readonly<Record<Slot, string>> = {
  regular: "Regular",
  bold: "Bold",
  italic: "Italic",
  boldItalic: "Bold Italic",
};

/**
 * What a font with variations has besides the design its other tables hold,
 * which is the one Typst prints; a signature that no longer holds; what font
 * editors keep for themselves; and measures for formulas, by which Word sets
 * those next to the text otherwise, though they are in a font of their own.
 */
const DROPPED = [
  "fvar",
  "gvar",
  "avar",
  "cvar",
  "HVAR",
  "VVAR",
  "MVAR",
  "STAT",
  "DSIG",
  "FFTM",
  "PfEd",
  "MATH",
];

/** `fsType` of OS/2: the font may not be embedded. */
const RESTRICTED = 2;
const BITMAPS_ONLY = 0x200;

/** Whether the font's maker lets it be put into documents. */
export function embeddable(data: Uint8Array, index = 0): boolean {
  const type = viewOf(tableOf(readTables(data, index), "OS/2")).getUint16(8);
  return (type & 0xf) !== RESTRICTED && (type & BITMAPS_ONLY) === 0;
}

/** The font `data`, for the place `slot` in the family `family`. */
export function toTrueType(
  data: Uint8Array,
  { family, slot, index = 0 }: { family: string; slot: Slot; index?: number },
): Uint8Array {
  const tables: Tables = new Map(
    [...readTables(data, index)].map(([tag, table]) => [tag, table.slice()]),
  );
  for (const tag of DROPPED) tables.delete(tag);
  if (!tables.has("glyf")) drawOutlines(tables);
  rename(tables, family, slot);
  return writeTables(tables);
}

/** TrueType outlines in place of PostScript ones. */
function drawOutlines(tables: Tables): void {
  const head = viewOf(tableOf(tables, "head"));
  const glyphs = readOutlines(tableOf(tables, "CFF "));
  const outlines = writeOutlines(glyphs, head.getUint16(18));
  tables.delete("CFF ");
  tables.delete("VORG");
  tables.set("glyf", outlines.glyf);
  tables.set("loca", outlines.loca);
  head.setInt16(50, 1); // Offsets in `loca` of four bytes

  const profile = viewOf(tables.set("maxp", new Uint8Array(32)).get("maxp")!);
  profile.setUint32(0, 0x00010000);
  [glyphs.length, outlines.maxPoints, outlines.maxContours, 0, 0, 1].forEach(
    (value, at) => profile.setUint16(4 + 2 * at, value),
  );

  const names = new Uint8Array(32);
  names.set(tableOf(tables, "post").subarray(0, 32));
  viewOf(names).setUint32(0, 0x00030000); // Glyphs without names
  tables.set("post", names);

  // Glyphs are placed by their left edge, which the widths come with
  const count = viewOf(tableOf(tables, "hhea")).getUint16(34);
  const widths = viewOf(tableOf(tables, "hmtx"));
  outlines.left.forEach((left, glyph) => {
    const at = glyph < count ? 4 * glyph + 2 : 4 * count + 2 * (glyph - count);
    if (at + 2 <= widths.byteLength) widths.setInt16(at, left);
  });
}

const ITALIC = 1;
const BOLD = 32;
const REGULAR = 64;
/** What tells a family's designs apart: the above, WWS and oblique. */
const STYLE_BITS = ITALIC | BOLD | REGULAR | 0x100 | 0x200;

function rename(tables: Tables, family: string, slot: Slot): void {
  const bold = slot === "bold" || slot === "boldItalic";
  const italic = slot === "italic" || slot === "boldItalic";
  const metrics = viewOf(tableOf(tables, "OS/2"));
  metrics.setUint16(4, bold ? 700 : 400);
  metrics.setUint16(
    62,
    (metrics.getUint16(62) & ~STYLE_BITS) |
      (italic ? ITALIC : 0) |
      (bold ? BOLD : 0) |
      (bold || italic ? 0 : REGULAR),
  );
  viewOf(tableOf(tables, "head")).setUint16(
    44,
    (bold ? 1 : 0) | (italic ? 2 : 0),
  );
  const style = STYLE_NAMES[slot];
  const full = slot === "regular" ? family : `${family} ${style}`;
  tables.set(
    "name",
    writeNames([
      ...keptNames(tables.get("name")),
      [1, family],
      [2, style],
      [3, `${full}; typslate`],
      [4, full],
      [5, "Version 1.0"],
      [6, `${family}-${style}`.replace(/[^\w-]+/g, "")],
    ]),
  );
}

type NameRecord = readonly [id: number, text: string];

const WINDOWS = 3;
const UNICODE = 1;
const ENGLISH = 0x409;

/** Who made the font, and under which licence. */
function keptNames(table: Uint8Array | undefined): NameRecord[] {
  if (!table) return [];
  const view = viewOf(table);
  const strings = view.getUint16(4);
  const out: NameRecord[] = [];
  for (let index = 0; index < view.getUint16(2); index += 1) {
    const at = 6 + 12 * index;
    const id = view.getUint16(at + 6);
    if (id !== 0 && (id < 7 || id > 14)) continue;
    if (view.getUint16(at) !== WINDOWS || view.getUint16(at + 4) !== ENGLISH)
      continue;
    const start = strings + view.getUint16(at + 10);
    let text = "";
    for (let by = 0; by < view.getUint16(at + 8); by += 2)
      text += String.fromCharCode(view.getUint16(start + by));
    out.push([id, text]);
  }
  return out;
}

function writeNames(records: readonly NameRecord[]): Uint8Array {
  const sorted = [...records].sort(([a], [b]) => a - b);
  const strings = 6 + 12 * sorted.length;
  const out = new Uint8Array(
    strings + sorted.reduce((sum, [, text]) => sum + 2 * text.length, 0),
  );
  const view = viewOf(out);
  view.setUint16(2, sorted.length);
  view.setUint16(4, strings);
  let offset = 0;
  sorted.forEach(([id, text], index) => {
    const length = 2 * text.length;
    [WINDOWS, UNICODE, ENGLISH, id, length, offset].forEach((value, field) =>
      view.setUint16(6 + 12 * index + 2 * field, value),
    );
    for (let at = 0; at < text.length; at += 1)
      view.setUint16(strings + offset + 2 * at, text.charCodeAt(at));
    offset += length;
  });
  return out;
}
