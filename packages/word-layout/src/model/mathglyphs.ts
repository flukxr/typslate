/** Corrections for the characters of a maths font: slant, cut-ins for scripts (the MATH table) and glyphs of scripts (`ssty`, the GSUB table). */
export type Corner = "TopRight" | "TopLeft" | "BottomRight" | "BottomLeft";
const CORNERS: readonly Corner[] = ["TopRight", "TopLeft", "BottomRight", "BottomLeft"];
export interface MathGlyphs {
  /** The italic correction: how far a character sticks out to the right at its top. */
  slant(glyph: number): number;
  /** The cut-in at a corner of a character at `height`; a negative one brings the script closer to the base. */
  cut(glyph: number, corner: Corner, height: number): number;
  /** The glyph for a script of level 1 or 2. */
  script(glyph: number, level: number): number;
}

function coverage(view: DataView, at: number): number[] {
  const out: number[] = [], n = view.getUint16(at + 2);
  if (view.getUint16(at) === 1) for (let i = 0; i < n; i++) out.push(view.getUint16(at + 4 + i * 2));
  else for (let i = 0; i < n; i++)
    for (let g = view.getUint16(at + 4 + i * 6); g <= view.getUint16(at + 6 + i * 6); g++) out.push(g);
  return out;
}

export function readMathGlyphs(view: DataView, math: number, gsub: number | undefined): MathGlyphs {
  const info = math + view.getUint16(math + 6);
  const slants = new Map<number, number>(), cuts = new Map<number, number>();
  const italics = view.getUint16(info), kerns = view.getUint16(info + 6);
  if (italics) coverage(view, info + italics + view.getUint16(info + italics)).forEach((g, i) => slants.set(g, view.getInt16(info + italics + 4 + i * 4)));
  const table = info + kerns;
  if (kerns) coverage(view, table + view.getUint16(table)).forEach((g, i) => cuts.set(g, table + 4 + i * 8));
  const scripts = gsub === undefined ? new Map<number, number[]>() : readScripts(view, gsub);
  return {
    slant: (g) => slants.get(g) ?? 0,
    script: (g, level) => { const own = scripts.get(g); return level === 0 || !own ? g : own[Math.min(level, own.length) - 1]!; },
    cut: (g, corner, height) => {
      const record = cuts.get(g), shift = record === undefined ? 0 : view.getUint16(record + CORNERS.indexOf(corner) * 2);
      if (!shift) return 0;
      const at = table + shift, n = view.getUint16(at);
      let i = 0;
      while (i < n && height >= view.getInt16(at + 2 + i * 4)) i++;
      return view.getInt16(at + 2 + (n + i) * 4);
    },
  };
}

/** The substitutions of the feature `ssty`: single and alternate ones, also through an extension (type 7). */
function readScripts(view: DataView, gsub: number): Map<number, number[]> {
  const out = new Map<number, number[]>();
  const features = gsub + view.getUint16(gsub + 6), lookups = gsub + view.getUint16(gsub + 8);
  for (let i = 0; i < view.getUint16(features); i++) {
    const record = features + 2 + i * 6;
    if (view.getUint32(record) !== 0x73737479) continue; // «ssty»
    const feature = features + view.getUint16(record + 4);
    for (let k = 0; k < view.getUint16(feature + 2); k++) {
      const lookup = lookups + view.getUint16(lookups + 2 + view.getUint16(feature + 4 + k * 2) * 2);
      for (let s = 0; s < view.getUint16(lookup + 4); s++) {
        let type = view.getUint16(lookup), at = lookup + view.getUint16(lookup + 6 + s * 2);
        if (type === 7) { type = view.getUint16(at + 2); at += view.getUint32(at + 4); }
        if (type !== 1 && type !== 3) continue;
        const format = view.getUint16(at);
        coverage(view, at + view.getUint16(at + 2)).forEach((g, j) => {
          if (type === 1) { out.set(g, [format === 1 ? (g + view.getInt16(at + 4)) & 0xffff : view.getUint16(at + 6 + j * 2)]); return; }
          const set = at + view.getUint16(at + 6 + j * 2);
          out.set(g, Array.from({ length: view.getUint16(set) }, (_, n) => view.getUint16(set + 2 + n * 2)));
        });
      }
    }
  }
  return out;
}
