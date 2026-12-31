/** The container of TrueType and OpenType fonts: a list of named tables. */

export type Tables = Map<string, Uint8Array>;

const COLLECTION = 0x74746366; // "ttcf"
const TRUETYPE = 0x00010000;
const CHECKSUM_TOTAL = 0xb1b0afba;

export const viewOf = (data: Uint8Array) =>
  new DataView(data.buffer, data.byteOffset, data.byteLength);

/** The tables of a font file; `index` is the font's place in a collection. */
export function readTables(data: Uint8Array, index = 0): Tables {
  const view = viewOf(data);
  const start =
    view.getUint32(0) === COLLECTION ? view.getUint32(12 + 4 * index) : 0;
  const tables: Tables = new Map();
  for (let at = 0; at < view.getUint16(start + 4); at += 1) {
    const entry = start + 12 + at * 16;
    const offset = view.getUint32(entry + 8);
    tables.set(
      String.fromCharCode(...data.subarray(entry, entry + 4)),
      data.subarray(offset, offset + view.getUint32(entry + 12)),
    );
  }
  return tables;
}

/** A table of the font, which has to have it. */
export function tableOf(tables: Tables, tag: string): Uint8Array {
  const table = tables.get(tag);
  if (!table) throw new Error(`the font has no table ${tag}`);
  return table;
}

function checksum(data: Uint8Array): number {
  const view = viewOf(data);
  let sum = 0;
  const whole = data.length - (data.length % 4);
  for (let at = 0; at < whole; at += 4) sum = (sum + view.getUint32(at)) >>> 0;
  let rest = 0;
  for (let at = whole; at < whole + 4; at += 1)
    rest = rest * 256 + (at < data.length ? data[at]! : 0);
  return data.length === whole ? sum : (sum + rest) >>> 0;
}

/** A TrueType font file of these tables. */
export function writeTables(tables: Tables): Uint8Array {
  const sorted = [...tables].sort(([a], [b]) => (a < b ? -1 : 1));
  const power = Math.floor(Math.log2(sorted.length));
  const range = 16 * 2 ** power;
  const directory = 12 + 16 * sorted.length;
  const padded = (length: number) => (length + 3) & ~3;
  const out = new Uint8Array(
    sorted.reduce((size, [, table]) => size + padded(table.length), directory),
  );
  const view = viewOf(out);
  view.setUint32(0, TRUETYPE);
  view.setUint16(4, sorted.length);
  view.setUint16(6, range);
  view.setUint16(8, power);
  view.setUint16(10, 16 * sorted.length - range);
  let offset = directory;
  let head: number | undefined;
  sorted.forEach(([tag, table], index) => {
    out.set(table, offset);
    if (tag === "head") {
      head = offset;
      view.setUint32(offset + 8, 0);
    }
    const entry = 12 + index * 16;
    for (let at = 0; at < 4; at += 1) out[entry + at] = tag.charCodeAt(at);
    view.setUint32(
      entry + 4,
      checksum(out.subarray(offset, offset + table.length)),
    );
    view.setUint32(entry + 8, offset);
    view.setUint32(entry + 12, table.length);
    offset += padded(table.length);
  });
  if (head !== undefined)
    view.setUint32(head + 8, (CHECKSUM_TOTAL - checksum(out)) >>> 0);
  return out;
}
