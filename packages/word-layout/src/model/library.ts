/** The library of fonts: family name and style → file. Heights can be given apart. */
import { readFileSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { Font, readCmap, type Vertical } from "./font.ts";
import { substitutes } from "./slots.ts";
import { mathFromTables, type MathTables } from "./mathtables.ts";
import { readMathFont, type MathFont } from "./mathfont.ts";

export interface FamilyFiles {
  regular: string; bold?: string; italic?: string; boldItalic?: string;
  /** The heights of the real font, when the file is a substitute of the same widths. */
  vertical?: Partial<Vertical>;
  /** The number of the font in a .ttc collection: Cambria Math in cambria.ttc is 1. */
  index?: number;
  /** Ready numbers in place of the file of the maths font: paths to JSON (see mathtables.ts). */
  tables?: MathTables;
}
export type FontConfig = Record<string, FamilyFiles>;

export class Library {
  private readonly cache = new Map<string, Font>();
  readonly missing = new Set<string>();
  private readonly families = new Map<string, FamilyFiles>();
  private readonly base: string;
  private readonly fallback: string;
  constructor(config: FontConfig, base: string, fallback = "Times New Roman") {
    this.base = base;
    this.fallback = fallback.toLowerCase();
    for (const [name, files] of Object.entries(config)) this.families.set(name.toLowerCase(), files);
  }

  static load(path: string): Library {
    return new Library(JSON.parse(readFileSync(path, "utf8")) as FontConfig, dirname(resolve(path)));
  }

  private mathFont: MathFont | null | undefined;
  /** Cambria Math from its file or from ready tables; undefined when there is no such font. */
  math(): MathFont | undefined {
    if (this.mathFont !== undefined) return this.mathFont ?? undefined;
    const files = this.families.get("cambria math");
    const path = files?.regular ? this.path(files.regular) : undefined;
    this.mathFont = path && existsSync(path) ? readMathFont(readFileSync(path), files!.index ?? 0, readCmap)
      : files?.tables ? (mathFromTables(files.tables, (p) => this.path(p)) ?? null) : null;
    return this.mathFont ?? undefined;
  }

  private path(file: string): string { return resolve(this.base, file.replace(/^~/, process.env.HOME ?? "~")); }

  /** Rule `font-fallback`: the font of the family or, when it lacks the character, the next substitute that has it. */
  faceFor(code: number, family: string, bold: boolean, italic: boolean): Font {
    const own = this.face(family, bold, italic);
    if (own.has(code)) return own;
    const other = substitutes(code).find((name) => this.families.has(name.toLowerCase()) && this.face(name, bold, italic).has(code));
    return other ? this.face(other, bold, italic) : own;
  }

  isEastern(family: string): boolean {
    return this.families.has(family.toLowerCase()) ? this.face(family, false, false).eastern : /[\u3000-\u9FFF\uAC00-\uD7A3]/.test(family);
  }

  face(family: string, bold: boolean, italic: boolean): Font {
    let files = this.families.get(family.toLowerCase());
    // Cambria Math without a file: the text is set as Cambria, their widths are the same
    if (files && !files.regular) files = this.families.get("cambria");
    if (!files) {
      this.missing.add(family);
      files = this.families.get(this.fallback);
      if (!files) throw new Error(`neither the font ${family} nor the fallback is there`);
    }
    const file = (bold && italic ? files.boldItalic : bold ? files.bold : italic ? files.italic : undefined) ?? files.regular;
    const path = this.path(file);
    let font = this.cache.get(path + family);
    if (!font) {
      if (!existsSync(path)) throw new Error(`no font file ${path}`);
      font = new Font(readFileSync(path), files.vertical, files.index);
      this.cache.set(path + family, font);
    }
    return font;
  }
}
