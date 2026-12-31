/** Reads a DOCX into a stream of blocks: paragraphs, tables, sections, notes. */
import type { Library } from "./library.ts";
import { addGaps, eastLayout } from "./east.ts";
import { charPieces, kernPieces, scriptHalfPoints, type Piece } from "./pieces.ts";
import { applyPara, applyRun, Styles, type ParaProps, type RunProps, type Theme } from "./props.ts";
import { readSettings, type Settings } from "./settings.ts";
import { formulaPieces } from "./formula.ts";
import { cellEdges } from "./table.ts";
import { readColumns, type Column } from "./columns.ts";
import { readFloat, type Float } from "./floats.ts";
import { fromEmu, fromTwips } from "./units.ts";
import { unzip } from "./zip.ts";
import { child, children, flag, int, parseXml, val, type Node } from "./xml.ts";

export interface Paragraph { type: "paragraph"; props: ParaProps; mark: RunProps; pieces: Piece[]; floats: Float[]; label?: Label; section?: Section }
export interface Label { pieces: Piece[]; suffix: "tab" | "space" | "nothing" }
export interface Cell { blocks: Block[]; width: number; share?: number; span: number; vMerge?: "restart" | "continue"; margins: Sides; borders: Sides; foot: number; align: string; hideMark: boolean }
export interface Row { cells: Cell[]; height: number; heightRule: "auto" | "atLeast" | "exact"; cantSplit: boolean; header: boolean }
export interface Sides { top: number; bottom: number; left: number; right: number }
export interface Table {
  type: "table"; rows: Row[]; grid: number[];
  /** The width of a table as a share of the room, when it is given in per cent. */
  percent?: number;
}
export type Block = Paragraph | Table;
export interface Section {
  width: number; height: number; top: number; bottom: number; left: number; right: number; gutter: number;
  /** Columns: the width of each and the gap after it, twips. */
  columns: Column[]; start: string;
  /** The distance to the header and footer, and they themselves: a tall header pushes the text down. */
  headerGap: number; footerGap: number; titlePage: boolean;
  /** The number the section starts with, when numbering does not go on. */
  pageStart?: number;
  headers: Record<string, Block[]>; footers: Record<string, Block[]>;
}
export interface Doc { blocks: Block[]; section: Section; settings: Settings; notes: Map<string, Block[]>; styles: Styles;
  /** The separator of footnotes, when settings.xml lists it; otherwise Word takes a line of Normal. */
  separator?: Block[];
  /** The text of the style Normal: it gives the height of the usual separator of footnotes. */
  normalRun: RunProps }

const PAGE: Section = { width: 12240, height: 15840, top: 1440, bottom: 1440, left: 1440, right: 1440, gutter: 0, columns: [{ width: 9360, space: 0 }], start: "nextPage", headerGap: 720, footerGap: 720, titlePage: false, headers: {}, footers: {} };

export function readDocx(data: Uint8Array, fonts: Library): Doc {
  const files = unzip(data);
  const xml = (name: string): Node | undefined => {
    const file = files.get(name);
    return file ? parseXml(new TextDecoder().decode(file)) : undefined;
  };
  const styles = new Styles(xml("word/styles.xml"), readTheme(xml("word/theme/theme1.xml")));
  const links = new Map(children(xml("word/_rels/document.xml.rels"), "Relationship").map((r) => [r.attrs.Id ?? "", r.attrs.Target ?? ""]));
  const settings = xml("word/settings.xml");
  const reader = new Reader(styles, fonts, xml("word/numbering.xml"), (id) => {
    const target = links.get(id);
    return target ? xml(target.startsWith("/") ? target.slice(1) : `word/${target}`) : undefined;
  }, flag(child(settings, "mathPr"), "smallFrac") ?? false);
  const body = child(xml("word/document.xml"), "body");
  if (!body) throw new Error("the DOCX has no word/document.xml");
  const blocks = reader.blocks(body);
  const notes = new Map<string, Block[]>();
  const listed = children(child(settings, "footnotePr"), "footnote").map((n) => n.attrs.id);
  let separator: Block[] | undefined;
  for (const note of children(xml("word/footnotes.xml"), "footnote")) {
    if (!note.attrs.type || note.attrs.type === "normal") notes.set(note.attrs.id ?? "", reader.blocks(note));
    else if (note.attrs.type === "separator" && listed.includes(note.attrs.id)) separator = reader.blocks(note);
  }
  const normalRun = styles.chain("paragraph", styles.defaultId("paragraph")).reduce((run, s) => applyRun(run, child(s, "rPr"), styles.theme), styles.run);
  return { blocks, section: reader.section(child(body, "sectPr")), settings: readSettings(settings, eastLayout(styles.defaults, fonts)), notes, styles, normalRun, ...(separator ? { separator } : {}) };
}

function readTheme(root: Node | undefined): Theme {
  const scheme = child(child(root, "themeElements"), "fontScheme");
  const latin = (kind: string): string | undefined => child(child(scheme, kind), "latin")?.attrs.typeface;
  const major = latin("majorFont"), minor = latin("minorFont");
  // A theme nearly always leaves cs empty; Word then takes the fonts of Arabic script: Times New Roman and Arial
  const bidi = (kind: string, usual: string): string =>
    child(child(scheme, kind), "cs")?.attrs.typeface || children(child(scheme, kind), "font").find((f) => f.attrs.script === "Arab")?.attrs.typeface || usual;
  // Rule `theme-east`: `ea` of the theme, when it is set
  const east = (kind: string): string => child(child(scheme, kind), "ea")?.attrs.typeface ?? "";
  return { ...(major ? { major } : {}), ...(minor ? { minor } : {}), majorEastAsia: east("majorFont"), minorEastAsia: east("minorFont"), majorBidi: bidi("majorFont", "Times New Roman"), minorBidi: bidi("minorFont", "Arial") };
}

export function readSection(node: Node | undefined): Section {
  const size = child(node, "pgSz")?.attrs, margin = child(node, "pgMar")?.attrs;
  const start = int(child(node, "pgNumType")?.attrs.start);
  const width = int(size?.w) ?? PAGE.width, left = int(margin?.left) ?? PAGE.left, right = int(margin?.right) ?? PAGE.right, gutter = int(margin?.gutter) ?? 0;
  return {
    ...(start !== undefined ? { pageStart: start } : {}),
    width, height: int(size?.h) ?? PAGE.height,
    top: Math.abs(int(margin?.top) ?? PAGE.top), bottom: Math.abs(int(margin?.bottom) ?? PAGE.bottom),
    left, right, gutter, columns: readColumns(child(node, "cols"), width - left - right - gutter), start: val(node, "type") ?? "nextPage",
    headerGap: int(margin?.header) ?? PAGE.headerGap, footerGap: int(margin?.footer) ?? PAGE.footerGap,
    titlePage: flag(node, "titlePg") ?? false, headers: {}, footers: {},
  };
}

/** The state of reading a paragraph: how deep in fields it is and the floating pictures found. */
interface Field { depth: number; code: boolean; floats: Float[] }

class Reader {
  private readonly styles: Styles;
  private readonly fonts: Library;
  private readonly numbering: Node | undefined;
  private readonly counters = new Map<string, number[]>();
  private tableStyle: Node[] = [];
  private readonly part: (id: string) => Node | undefined;
  private last: Section = PAGE;
  private readonly smallFrac: boolean;
  private readonly east: boolean;
  constructor(styles: Styles, fonts: Library, numbering: Node | undefined, part: (id: string) => Node | undefined, smallFrac: boolean) {
    this.smallFrac = smallFrac;
    this.east = eastLayout(styles.defaults, fonts);
    this.styles = styles; this.fonts = fonts; this.numbering = numbering; this.part = part;
  }

  /** A section without a header or footer of its own goes on with that of the section before. */
  section(node: Node | undefined): Section {
    const out = readSection(node);
    const parts = (name: string, before: Record<string, Block[]>): Record<string, Block[]> => {
      const all = { ...before };
      for (const ref of children(node, name)) {
        const root = this.part(ref.attrs.id ?? "");
        if (root) all[ref.attrs.type ?? "default"] = this.blocks(root);
      }
      return all;
    };
    out.headers = parts("headerReference", this.last.headers);
    out.footers = parts("footerReference", this.last.footers);
    return (this.last = out);
  }

  blocks(parent: Node): Block[] {
    const out: Block[] = [];
    for (const node of parent.children) {
      // A paragraph in a frame (framePr) stands out of the flow and takes no room on the page
      if (node.name === "p" && child(child(node, "pPr"), "framePr")) continue;
      if (node.name === "p") out.push(this.paragraph(node));
      else if (node.name === "tbl") out.push(this.table(node));
      else if (node.name === "sdt") out.push(...this.blocks(child(node, "sdtContent") ?? node));
      else if (["ins", "moveTo", "customXml"].includes(node.name)) out.push(...this.blocks(node));
    }
    return out;
  }

  private paragraph(node: Node): Paragraph {
    const pPr = child(node, "pPr");
    const id = val(pPr, "pStyle") ?? this.styles.defaultId("paragraph");
    let props: ParaProps = { ...this.styles.para };
    let run = this.styles.run;
    for (const style of this.tableStyle) { props = applyPara(props, child(style, "pPr")); run = applyRun(run, child(style, "rPr"), this.styles.theme); }
    const chain = this.styles.chain("paragraph", id);
    for (const style of chain) props = applyPara(props, child(style, "pPr"));
    for (const style of chain) run = applyRun(run, child(style, "rPr"), this.styles.theme);
    // Rule `list-removed`: a direct numId=0 takes away both the number and the indents that came with the list's style
    if (val(child(pPr, "numPr"), "numId") === "0" && props.numId && props.numId !== "0") props = { ...props, left: 0, firstLine: 0 };
    const direct = applyPara(props, pPr);
    // The indents of a list level are stronger than the style but weaker than direct ones
    const level = direct.numId && direct.numId !== "0" ? this.level(direct.numId, direct.ilvl) : undefined;
    props = level ? applyPara(applyPara(props, child(level, "pPr")), pPr) : direct;
    if (id !== undefined) props.style = id;
    const mark = applyRun(run, child(pPr, "rPr"), this.styles.theme);
    const pieces: Piece[] = [];
    const floats: Float[] = [];
    this.inlines(node, run, pieces, { depth: 0, code: false, floats });
    kernPieces(pieces);
    if (this.east) addGaps(pieces, props);
    const out: Paragraph = { type: "paragraph", props, mark, pieces, floats };
    if (level) {
      const text = this.label(props.numId!, props.ilvl);
      const labelRun = applyRun(mark, child(level, "rPr"), this.styles.theme);
      out.label = { pieces: charPieces(text, labelRun, this.fonts).map((q) => ({ ...q, label: true })), suffix: (val(level, "suff") as Label["suffix"]) ?? "tab" };
    }
    const section = child(pPr, "sectPr");
    if (section) out.section = this.section(section);
    return out;
  }

  private inlines(parent: Node, base: RunProps, out: Piece[], field: Field): void {
    for (const node of parent.children) {
      if (node.name === "r") this.run(node, base, out, field);
      else if (["hyperlink", "ins", "moveTo", "smartTag", "fldSimple", "customXml"].includes(node.name)) this.inlines(node, base, out, field);
      else if (node.name === "sdt") this.inlines(child(node, "sdtContent") ?? node, base, out, field);
      else if (node.name === "oMath" || node.name === "oMathPara") out.push(...formulaPieces(node, base, this.fonts, this.smallFrac));
    }
  }

  private run(node: Node, base: RunProps, out: Piece[], field: Field): void {
    const rPr = child(node, "rPr");
    let run = base;
    for (const style of this.styles.chain("character", val(rPr, "rStyle"))) run = applyRun(run, child(style, "rPr"), this.styles.theme);
    run = applyRun(run, rPr, this.styles.theme);
    if (run.vanish) return;
    // New shapes come in AlternateContent: the choice listed before the others is taken, the fallback for old versions is skipped
    for (const part of node.children.flatMap((n) => (n.name === "AlternateContent" ? (child(n, "Choice")?.children ?? []) : [n]))) {
      if (part.name === "fldChar") {
        const type = part.attrs.fldCharType;
        if (type === "begin") { field.depth++; field.code = true; }
        else if (type === "separate") field.code = false;
        else if (type === "end") { field.depth--; field.code = false; }
        continue;
      }
      if (field.code) continue;
      // Rule `u00ad-in-text`: Word draws U+00AD in text as a no-break hyphen; only w:softHyphen hyphenates
      if (part.name === "t") out.push(...charPieces(part.text.replaceAll("\u00AD", "\u2011"), run, this.fonts));
      else if (part.name === "noBreakHyphen") out.push(...charPieces("\u2011", run, this.fonts));
      else if (part.name === "softHyphen") out.push(...charPieces(run.caps ? "-" : "\u00AD", run, this.fonts));
      else if (part.name === "tab" || part.name === "ptab") out.push({ ...this.blank(run), kind: "tab", ch: "\t" });
      else if (part.name === "br" || part.name === "cr")
        out.push({ ...this.blank(run), kind: part.attrs.type === "page" ? "page" : part.attrs.type === "column" ? "column" : "break", ch: "\n" });
      else if (part.name === "footnoteReference") {
        out.push(...charPieces(String(++this.noteCount), { ...run, script: "superscript" }, this.fonts));
        out.push({ ...this.blank(run), kind: "note", ch: "", note: part.attrs.id ?? "" });
      } else if (part.name === "drawing") {
        const anchor = child(part, "anchor"), float = anchor && readFloat(anchor, out.length);
        if (float) field.floats.push(float);
        const inline = child(part, "inline"), extent = child(inline, "extent")?.attrs;
        if (!inline || !extent) continue;
        // Rule `picture-height`: the height goes up to a whole twip, effects at the edges take room, w:position shifts the picture
        const effect = child(inline, "effectExtent")?.attrs;
        const emu = (v: string | undefined): number => int(v) ?? 0;
        const tall = fromTwips(Math.trunc(emu(extent.cy) / 635)) + fromEmu(emu(effect?.t) + emu(effect?.b));
        const up = fromTwips(run.position * 10);
        out.push({ ...this.blank(run), kind: "object", ch: "\uFFFC", width: fromEmu(emu(extent.cx) + emu(effect?.l) + emu(effect?.r)), ascent: tall + up, descent: Math.max(-up, 0) });
      }
    }
  }
  private noteCount = 0;
  private blank(run: RunProps): Piece {
    return { kind: "space", ch: "", width: 0, run, font: this.fonts.face(run.font, run.bold, run.italic), halfPoints: run.script === "baseline" ? run.halfPoints : scriptHalfPoints(run.halfPoints) };
  }

  private level(numId: string, ilvl: number): Node | undefined {
    const num = children(this.numbering, "num").find((n) => n.attrs.numId === numId);
    const own = children(num, "lvlOverride").find((o) => o.attrs.ilvl === String(ilvl));
    const abstract = children(this.numbering, "abstractNum").find((a) => a.attrs.abstractNumId === val(num, "abstractNumId"));
    return child(own, "lvl") ?? children(abstract, "lvl").find((l) => l.attrs.ilvl === String(ilvl));
  }

  private label(numId: string, ilvl: number): string {
    const num = children(this.numbering, "num").find((n) => n.attrs.numId === numId);
    const key = val(num, "abstractNumId") ?? numId;
    const counts = this.counters.get(key) ?? [];
    const start = (i: number): number => int(val(this.level(numId, i), "start")) ?? 1;
    counts[ilvl] = counts[ilvl] === undefined ? start(ilvl) : counts[ilvl]! + 1;
    counts.length = ilvl + 1;
    this.counters.set(key, counts);
    return (val(this.level(numId, ilvl), "lvlText") ?? "").replace(/%(\d)/g, (_, d: string) => {
      const i = Number(d) - 1;
      return formatNumber(counts[i] ?? start(i), val(this.level(numId, i), "numFmt") ?? "decimal");
    });
  }

  private table(node: Node): Table {
    const tblPr = child(node, "tblPr");
    const chain = this.styles.chain("table", val(tblPr, "tblStyle") ?? this.styles.defaultId("table"));
    const saved = this.tableStyle;
    this.tableStyle = chain;
    const layers = [...chain.map((s) => child(s, "tblPr")), tblPr];
    const side = (name: string, kind: "tblCellMar" | "tblBorders"): number | undefined =>
      layers.reduce<number | undefined>((found, l) => {
        const e = child(child(l, kind), name) ?? (name === "left" ? child(child(l, kind), "start") : name === "right" ? child(child(l, kind), "end") : undefined);
        return e ? (kind === "tblCellMar" ? (int(e.attrs.w) ?? 0) : borderWidth(e)) : found;
      }, undefined);
    const margin = { top: side("top", "tblCellMar") ?? 0, bottom: side("bottom", "tblCellMar") ?? 0, left: side("left", "tblCellMar") ?? 0, right: side("right", "tblCellMar") ?? 0 };
    const grid = children(child(node, "tblGrid"), "gridCol").map((c) => int(c.attrs.w) ?? 0);
    const percent = percentOf(layers.map((l) => child(l, "tblW")?.attrs).filter((w) => w).at(-1));
    const rowNodes = children(node, "tr");
    const rows = rowNodes.map((tr, r): Row => {
      const trPr = child(tr, "trPr"), height = child(trPr, "trHeight")?.attrs;
      let column = int(val(trPr, "gridBefore")) ?? 0;
      const cells = children(tr, "tc").map((tc): Cell => {
        const tcPr = child(tc, "tcPr"), own = child(tcPr, "tcMar"), lines = child(tcPr, "tcBorders");
        const span = int(val(tcPr, "gridSpan")) ?? 1;
        const gridWidth = grid.slice(column, column + span).reduce((a, b) => a + b, 0);
        column += span;
        const mar = (n: "top" | "bottom" | "left" | "right"): number => int(child(own, n)?.attrs.w) ?? margin[n];
        const line = (n: "top" | "bottom" | "left" | "right"): number => {
          const e = child(lines, n);
          if (e) return borderWidth(e);
          const inside = n === "top" ? r > 0 : n === "bottom" ? r < rowNodes.length - 1 : false;
          return side(inside ? "insideH" : n, "tblBorders") ?? 0;
        };
        const merge = child(tcPr, "vMerge");
        const w = child(tcPr, "tcW")?.attrs;
        return {
          blocks: this.blocks(tc), span, width: gridWidth || (w?.type === "dxa" ? (int(w.w) ?? 0) : 0),
          ...share(w, percent, gridWidth, grid.reduce((a, b) => a + b, 0)),
          margins: { top: mar("top"), bottom: mar("bottom"), left: mar("left"), right: mar("right") },
          align: val(tcPr, "vAlign") ?? "top", hideMark: flag(tcPr, "hideMark") ?? false,
          foot: child(lines, "bottom") ? line("bottom") : (side("bottom", "tblBorders") ?? 0),
          borders: { top: line("top"), bottom: line("bottom"), left: line("left"), right: line("right") },
          ...(merge ? { vMerge: merge.attrs.val === "restart" ? ("restart" as const) : ("continue" as const) } : {}),
        };
      });
      return {
        cells, height: int(height?.val) ?? 0, heightRule: height ? ((height.hRule as Row["heightRule"]) ?? "atLeast") : "auto",
        cantSplit: flag(trPr, "cantSplit") ?? false, header: flag(trPr, "tblHeader") ?? false,
      };
    });
    this.tableStyle = saved;
    for (const row of rows) cellEdges(row, this.styles.normalId());
    return { type: "table", rows, grid, ...(percent ? { percent } : {}) };
  }
}

/**
 * Rule `border-kind`: the room a border takes, twips. `sz` is the width of one line in eighths of a point, a part
 * of a twip is dropped; compound borders are several lines and gaps. A thin line and a gap are 0.75 pt each.
 */
function borderWidth(e: Node): number {
  const kind = e.attrs.val ?? "", line = Math.trunc(((int(e.attrs.sz) ?? 0) * 20) / 8);
  if (kind === "nil" || kind === "none" || line === 0) return 0;
  if (kind === "double" || kind === "thinThickThinMediumGap") return 3 * line;
  if (kind === "triple") return 5 * line;
  if (kind.startsWith("threeD") || kind === "thinThickMediumGap" || kind === "thickThinMediumGap") return 2 * line;
  return line + (GAPPED[kind] ?? 0);
}
const GAPPED: Record<string, number> = {
  thinThickSmallGap: 30, thickThinSmallGap: 30, thinThickLargeGap: 45, thickThinLargeGap: 45,
  // The rest was measured at one width of each kind
  thinThickThinSmallGap: 60, thinThickThinLargeGap: 120, wave: 45, doubleWave: 90,
};

/** A share from a width of type pct: «5000» and «100%» are the same. */
const percentOf = (w: Record<string, string> | undefined): number => (w?.type === "pct" ? Number.parseFloat(w.w ?? "0") / (w.w?.endsWith("%") ? 100 : 5000) : 0);

/** A column's share of the table: its own in per cent or, for a table whose width is in per cent, the share in the grid. */
function share(w: Record<string, string> | undefined, percent: number, column: number, grid: number): { share?: number } {
  if (!percent && column) return {};
  const own = percentOf(w) || (percent && grid ? column / grid : 0);
  return own ? { share: own } : {};
}

export function formatNumber(n: number, format: string): string {
  if (format === "bullet" || format === "none") return "";
  if (format === "decimalZero") return String(n).padStart(2, "0");
  if (format === "lowerLetter" || format === "upperLetter") {
    const s = String.fromCharCode(97 + ((n - 1) % 26)).repeat(Math.ceil(n / 26));
    return format === "upperLetter" ? s.toUpperCase() : s;
  }
  if (format === "russianLower" || format === "russianUpper") {
    const s = "абвгдежзиклмнопрстуфхцчшщыэюя"[(n - 1) % 29] ?? "";
    return format === "russianUpper" ? s.toUpperCase() : s;
  }
  if (format === "lowerRoman" || format === "upperRoman") {
    const t: [number, string][] = [[1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"], [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]];
    let s = "";
    for (const [v, r] of t) while (n >= v) { s += r; n -= v; }
    return format === "upperRoman" ? s.toUpperCase() : s;
  }
  return String(n);
}
