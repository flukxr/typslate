/** The glyphs of a `CFF ` table: PostScript outlines, one program a glyph. */
import { drawGlyph, type Contour } from "./charstring.js";
import { viewOf } from "./sfnt.js";

/** Operators of the dictionaries that lead to the outlines. */
const CHAR_STRINGS = 17;
const PRIVATE = 18;
const SUBROUTINES = 19;
const FONT_DICTIONARIES = 0x0c24;
const DICTIONARY_OF_GLYPH = 0x0c25;

type Dictionary = ReadonlyMap<number, readonly number[]>;

/** The outline of every glyph, in the order of their numbers. */
export function readOutlines(data: Uint8Array): Contour[][] {
  const [, afterNames] = readIndex(data, data[2]!);
  const [dictionaries, afterDictionaries] = readIndex(data, afterNames);
  const [, afterStrings] = readIndex(data, afterDictionaries);
  const [shared] = readIndex(data, afterStrings);
  const top = readDictionary(dictionaries[0]!);
  const [programs] = readIndex(data, numberOf(top, CHAR_STRINGS));

  const parts = top.get(FONT_DICTIONARIES);
  if (!parts) {
    const own = subroutinesOf(data, top);
    return programs.map((program) => drawGlyph(program, own, shared));
  }
  const own = readIndex(data, parts[0]!)[0].map((dictionary) =>
    subroutinesOf(data, readDictionary(dictionary)),
  );
  const partOf = readSelection(
    data,
    numberOf(top, DICTIONARY_OF_GLYPH),
    programs.length,
  );
  return programs.map((program, glyph) =>
    drawGlyph(program, own[partOf[glyph]!] ?? [], shared),
  );
}

function numberOf(dictionary: Dictionary, operator: number): number {
  const value = dictionary.get(operator)?.[0];
  if (value === undefined) throw new Error("the font's outlines are not given");
  return value;
}

/** A list of pieces of data, and where it ends. */
function readIndex(data: Uint8Array, at: number): [Uint8Array[], number] {
  const view = viewOf(data);
  const count = view.getUint16(at);
  if (count === 0) return [[], at + 2];
  const size = data[at + 2]!;
  const offset = (index: number) => {
    let value = 0;
    for (let byte = 0; byte < size; byte += 1)
      value = value * 256 + data[at + 3 + index * size + byte]!;
    return value;
  };
  // Offsets count from the byte before the data
  const start = at + 2 + (count + 1) * size;
  return [
    Array.from({ length: count }, (_, index) =>
      data.subarray(start + offset(index), start + offset(index + 1)),
    ),
    start + offset(count),
  ];
}

function readDictionary(data: Uint8Array): Dictionary {
  const entries = new Map<number, number[]>();
  let operands: number[] = [];
  let at = 0;
  while (at < data.length) {
    const byte = data[at++]!;
    if (byte <= 21) {
      entries.set(byte === 12 ? 0x0c00 | data[at++]! : byte, operands);
      operands = [];
    } else if (byte === 28) {
      operands.push(viewOf(data).getInt16(at));
      at += 2;
    } else if (byte === 29) {
      operands.push(viewOf(data).getInt32(at));
      at += 4;
    } else if (byte === 30) {
      // A decimal number, of no use here: two digits a byte up to an `f`
      while ((data[at]! & 15) !== 15) at += 1;
      at += 1;
      operands.push(NaN);
    } else if (byte <= 246) operands.push(byte - 139);
    else if (byte <= 250) operands.push((byte - 247) * 256 + data[at++]! + 108);
    else operands.push(-(byte - 251) * 256 - data[at++]! - 108);
  }
  return entries;
}

function subroutinesOf(
  data: Uint8Array,
  dictionary: Dictionary,
): readonly Uint8Array[] {
  const place = dictionary.get(PRIVATE);
  if (!place) return [];
  const [size, start] = place as [number, number];
  const own = readDictionary(data.subarray(start, start + size));
  const offset = own.get(SUBROUTINES)?.[0];
  return offset === undefined ? [] : readIndex(data, start + offset)[0];
}

/** Which of the font's dictionaries each glyph goes by. */
function readSelection(data: Uint8Array, at: number, glyphs: number) {
  if (data[at] === 0) return data.subarray(at + 1, at + 1 + glyphs);
  if (data[at] !== 3) throw new Error("the font's dictionaries are not known");
  const view = viewOf(data);
  const out = new Uint8Array(glyphs);
  for (let range = 0; range < view.getUint16(at + 1); range += 1) {
    const entry = at + 3 + range * 3;
    out.fill(
      data[entry + 2]!,
      view.getUint16(entry),
      view.getUint16(entry + 3),
    );
  }
  return out;
}
