/** The kerning pairs of a font: the kern table (format 0) or, without it, the GPOS pairs of the feature `kern`. */
export type Pairs = (left: number, right: number) => number;

/** `at` is where the table starts in the file; the answer is the shift in font units by glyph numbers. */
export function readPairs(view: DataView, kern: number | undefined, gpos: number | undefined): Pairs {
  if (kern !== undefined) { const found = readKern(view, kern); if (found) return found; }
  return gpos === undefined ? () => 0 : readGpos(view, gpos);
}

function readKern(view: DataView, at: number): Pairs | undefined {
  if (view.getUint16(at) !== 0) return undefined;
  const map = new Map<number, number>();
  let sub = at + 4;
  for (let t = 0; t < view.getUint16(at + 2); t++) {
    const coverage = view.getUint16(sub + 4);
    // Format 0, horizontal, without minimum and cross-stream
    if (coverage >> 8 === 0 && (coverage & 7) === 1) {
      const count = view.getUint16(sub + 6);
      for (let i = 0; i < count; i++) map.set(view.getUint32(sub + 14 + i * 6), view.getInt16(sub + 18 + i * 6));
    }
    sub += view.getUint16(sub + 2);
  }
  return map.size > 0 ? (l, r) => map.get(l * 65536 + r) ?? 0 : undefined;
}

function readGpos(view: DataView, at: number): Pairs {
  const u16 = (p: number): number => view.getUint16(p);
  const features = at + u16(at + 6), lookups = at + u16(at + 8);
  const wanted = new Set<number>();
  for (let i = 0; i < u16(features); i++) {
    const record = features + 2 + i * 6;
    if (view.getUint32(record) !== 0x6b65726e) continue; // 'kern'
    const feature = features + u16(record + 4);
    for (let k = 0; k < u16(feature + 2); k++) wanted.add(u16(feature + 4 + k * 2));
  }
  const tables: Pairs[] = [];
  for (const index of [...wanted].sort((a, b) => a - b)) {
    const lookup = lookups + u16(lookups + 2 + index * 2);
    const parts: ((l: number, r: number) => number | undefined)[] = [];
    for (let k = 0; k < u16(lookup + 4); k++) {
      let sub = lookup + u16(lookup + 6 + k * 2), type = u16(lookup);
      if (type === 9) { type = u16(sub + 2); sub += view.getUint32(sub + 4); }
      if (type === 2) parts.push(pairTable(view, sub));
    }
    // Within one lookup the subtable where the pair is found before the others holds
    if (parts.length > 0) tables.push((l, r) => { for (const p of parts) { const v = p(l, r); if (v !== undefined) return v; } return 0; });
  }
  return (l, r) => tables.reduce((sum, t) => sum + t(l, r), 0);
}

const bits = (x: number): number => { let n = 0; for (; x > 0; x >>= 1) n += x & 1; return n; };

function pairTable(view: DataView, at: number): (l: number, r: number) => number | undefined {
  const u16 = (p: number): number => view.getUint16(p);
  const cover = coverage(view, at + u16(at + 2));
  const first = u16(at + 4), size = 2 * (bits(first) + bits(u16(at + 6)));
  // The shift of the next character is the XAdvance of the one before it; XPlacement and YPlacement may stand in front of it in the record
  const advance = 2 * bits(first & 3), has = (first & 4) !== 0;
  const value = (p: number): number => (has ? view.getInt16(p + advance) : 0);
  if (u16(at) === 1) return (l, r) => {
    const i = cover.get(l);
    if (i === undefined) return undefined;
    const set = at + u16(at + 10 + i * 2);
    for (let k = 0; k < u16(set); k++) { const p = set + 2 + k * (2 + size); if (u16(p) === r) return value(p + 2); }
    return undefined;
  };
  const left = classes(view, at + u16(at + 8)), right = classes(view, at + u16(at + 10)), columns = u16(at + 14);
  return (l, r) => (cover.has(l) ? value(at + 16 + ((left.get(l) ?? 0) * columns + (right.get(r) ?? 0)) * size) : undefined);
}

function coverage(view: DataView, at: number): Map<number, number> {
  const out = new Map<number, number>(), u16 = (p: number): number => view.getUint16(p);
  for (let i = 0; i < u16(at + 2); i++) {
    if (u16(at) === 1) { out.set(u16(at + 4 + i * 2), i); continue; }
    const p = at + 4 + i * 6;
    for (let g = u16(p); g <= u16(p + 2); g++) out.set(g, u16(p + 4) + g - u16(p));
  }
  return out;
}

function classes(view: DataView, at: number): Map<number, number> {
  const out = new Map<number, number>(), u16 = (p: number): number => view.getUint16(p);
  if (u16(at) === 1) { for (let i = 0; i < u16(at + 4); i++) out.set(u16(at + 2) + i, u16(at + 6 + i * 2)); return out; }
  for (let i = 0; i < u16(at + 2); i++) for (let g = u16(at + 4 + i * 6); g <= u16(at + 6 + i * 6); g++) out.set(g, u16(at + 8 + i * 6));
  return out;
}
