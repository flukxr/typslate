/** The properties of paragraphs and text with inheritance: docDefaults → styles (basedOn) → numbering → direct ones. */
import { child, children, flag, int, val, type Node } from "./xml.ts";

export type LineRule = "auto" | "exact" | "atLeast";
export interface TabStop { kind: string; pos: number; leader?: string }

export interface RunProps {
  /** The fonts `ascii`, `hAnsi`, `eastAsia` and the hint `w:hint="eastAsia"`: `slots.ts` decides which character is set in which. */
  font: string; highFont: string; eastFont: string; eastHint: boolean;
  halfPoints: number; bold: boolean; italic: boolean;
  caps: boolean; smallCaps: boolean; vanish: boolean; spacing: number; scale: number; position: number;
  /** The size in half-points from which kerning acts; 0 is off. */
  kern: number;
  script: "baseline" | "superscript" | "subscript"; lang: string;
  /** `w:lang w:eastAsia`; it picks what is forbidden (rule `kinsoku`), empty means nothing is. */
  eastLang: string;
}
export interface ParaProps {
  style?: string; jc: string; line: number; lineRule: LineRule;
  before: number; after: number; beforeAuto: boolean; afterAuto: boolean; contextual: boolean;
  left: number; right: number; firstLine: number;
  widowControl: boolean; keepNext: boolean; keepLines: boolean; pageBreakBefore: boolean;
  suppressHyphens: boolean; kinsoku: boolean; wordWrap: boolean; autoSpaceDE: boolean; autoSpaceDN: boolean; overflowPunct: boolean; topLinePunct: boolean; tabs: TabStop[]; numId?: string; ilvl: number;
  /** The room of a paragraph's border: gap and line, twips. `borderKey` is the same for paragraphs Word draws one border around. */
  borderTop: number; borderBottom: number; borderKey: string;
}

export const RUN_DEFAULTS: RunProps = {
  font: "Times New Roman", highFont: "Times New Roman", eastFont: "Times New Roman", eastHint: false, halfPoints: 20, bold: false, italic: false, caps: false, smallCaps: false, vanish: false,
  spacing: 0, scale: 100, position: 0, kern: 0, script: "baseline", lang: "en-US", eastLang: "",
};
/** The values of ECMA-376 for a document without settings: single spacing, widow control on. */
export const PARA_DEFAULTS: ParaProps = {
  jc: "left", line: 240, lineRule: "auto", before: 0, after: 0, beforeAuto: false, afterAuto: false, contextual: false,
  left: 0, right: 0, firstLine: 0, widowControl: true, keepNext: false, keepLines: false, pageBreakBefore: false,
  suppressHyphens: false, kinsoku: true, wordWrap: true, autoSpaceDE: true, autoSpaceDN: true, overflowPunct: true, topLinePunct: false, tabs: [], ilvl: 0, borderTop: 0, borderBottom: 0, borderKey: "",
};

export type Theme = Record<string, string>;

export function applyRun(base: RunProps, rPr: Node | undefined, theme: Theme): RunProps {
  if (!rPr) return base;
  const out = { ...base };
  const fonts = child(rPr, "rFonts")?.attrs;
  const named = (slot: string): string | undefined => {
    const themed = fonts?.[`${slot}Theme`];
    return (themed && theme[(themed.startsWith("major") ? "major" : "minor") + (/Bidi$|EastAsia$/.exec(themed)?.[0] ?? "")]) || fonts?.[slot];
  };
  const low = named("ascii"), high = named("hAnsi");
  out.font = low ?? out.font;
  out.highFont = high ?? out.highFont;
  out.eastFont = named("eastAsia") ?? out.eastFont;
  if (fonts?.hint) out.eastHint = fonts.hint === "eastAsia";
  out.halfPoints = int(val(rPr, "sz")) ?? out.halfPoints;
  out.bold = flag(rPr, "b") ?? out.bold;
  out.italic = flag(rPr, "i") ?? out.italic;
  out.caps = flag(rPr, "caps") ?? out.caps;
  out.smallCaps = flag(rPr, "smallCaps") ?? out.smallCaps;
  out.vanish = flag(rPr, "vanish") ?? out.vanish;
  out.spacing = int(val(rPr, "spacing")) ?? out.spacing;
  out.scale = int(val(rPr, "w")?.replace("%", "")) ?? out.scale;
  out.kern = int(val(rPr, "kern")) ?? out.kern;
  out.position = int(val(rPr, "position")) ?? out.position;
  out.script = (val(rPr, "vertAlign") as RunProps["script"] | undefined) ?? out.script;
  out.lang = val(rPr, "lang") ?? out.lang;
  out.eastLang = child(rPr, "lang")?.attrs.eastAsia ?? out.eastLang;
  return out;
}

const borderRoom = (b: Node | undefined): number =>
  !b || b.attrs.val === "nil" || b.attrs.val === "none" ? 0
    : ((int(b.attrs.sz) ?? 0) / 8 + (int(b.attrs.space) ?? 0)) * 20;

export function applyPara(base: ParaProps, pPr: Node | undefined): ParaProps {
  if (!pPr) return base;
  const out = { ...base };
  const on = (v: string | undefined): boolean | undefined => (v === undefined ? undefined : !["0", "false", "off"].includes(v));
  const s = child(pPr, "spacing")?.attrs;
  if (s) {
    out.line = int(s.line) ?? out.line;
    if (s.line !== undefined || s.lineRule !== undefined) out.lineRule = (s.lineRule as LineRule) ?? (s.line !== undefined ? "auto" : out.lineRule);
    out.before = int(s.before) ?? out.before;
    out.after = int(s.after) ?? out.after;
    out.beforeAuto = on(s.beforeAutospacing) ?? out.beforeAuto;
    out.afterAuto = on(s.afterAutospacing) ?? out.afterAuto;
  }
  const i = child(pPr, "ind")?.attrs;
  if (i) {
    out.left = int(i.left ?? i.start) ?? out.left;
    out.right = int(i.right ?? i.end) ?? out.right;
    if (i.hanging !== undefined) out.firstLine = -(int(i.hanging) ?? 0);
    else if (i.firstLine !== undefined) out.firstLine = int(i.firstLine) ?? 0;
  }
  out.jc = val(pPr, "jc") ?? out.jc;
  out.contextual = flag(pPr, "contextualSpacing") ?? out.contextual;
  out.widowControl = flag(pPr, "widowControl") ?? out.widowControl;
  out.keepNext = flag(pPr, "keepNext") ?? out.keepNext;
  out.keepLines = flag(pPr, "keepLines") ?? out.keepLines;
  out.pageBreakBefore = flag(pPr, "pageBreakBefore") ?? out.pageBreakBefore;
  out.suppressHyphens = flag(pPr, "suppressAutoHyphens") ?? out.suppressHyphens;
  out.kinsoku = flag(pPr, "kinsoku") ?? out.kinsoku;
  out.autoSpaceDE = flag(pPr, "autoSpaceDE") ?? out.autoSpaceDE;
  out.autoSpaceDN = flag(pPr, "autoSpaceDN") ?? out.autoSpaceDN;
  out.overflowPunct = flag(pPr, "overflowPunct") ?? out.overflowPunct;
  out.topLinePunct = flag(pPr, "topLinePunct") ?? out.topLinePunct;
  out.wordWrap = flag(pPr, "wordWrap") ?? out.wordWrap;
  const num = child(pPr, "numPr");
  if (num) {
    const id = val(num, "numId");
    if (id !== undefined) out.numId = id;
    out.ilvl = int(val(num, "ilvl")) ?? out.ilvl;
  }
  const borders = child(pPr, "pBdr");
  if (borders) {
    out.borderTop = borderRoom(child(borders, "top"));
    out.borderBottom = borderRoom(child(borders, "bottom"));
    out.borderKey = JSON.stringify(borders.children.map((b) => [b.name, b.attrs.val, b.attrs.sz, b.attrs.space]));
  }
  const tabs = child(pPr, "tabs");
  if (tabs) {
    const stops = new Map(out.tabs.map((t) => [t.pos, t]));
    for (const t of children(tabs, "tab")) {
      const pos = int(t.attrs.pos) ?? 0;
      if (t.attrs.val === "clear") stops.delete(pos);
      else stops.set(pos, { kind: t.attrs.val ?? "left", pos, ...(t.attrs.leader ? { leader: t.attrs.leader } : {}) });
    }
    out.tabs = [...stops.values()].sort((a, b) => a.pos - b.pos);
  }
  return out;
}

interface Style { id: string; type: string; basedOn?: string; node: Node }

export class Styles {
  private readonly styles = new Map<string, Style>();
  private readonly paraDefaults: Partial<Record<string, string>> = {};
  /** The run properties of `docDefaults` as the file has them. */
  readonly defaults: Node | undefined;
  readonly run: RunProps;
  readonly para: ParaProps;
  readonly theme: Theme;

  constructor(root: Node | undefined, theme: Theme) {
    this.theme = theme;
    const defaults = child(root, "docDefaults");
    this.defaults = child(child(defaults, "rPrDefault"), "rPr");
    this.run = applyRun(RUN_DEFAULTS, this.defaults, theme);
    this.para = applyPara(PARA_DEFAULTS, child(child(defaults, "pPrDefault"), "pPr"));
    for (const node of children(root, "style")) {
      const id = node.attrs.styleId ?? "";
      const type = node.attrs.type ?? "paragraph";
      const basedOn = val(node, "basedOn");
      this.styles.set(`${type}:${id}`, { id, type, node, ...(basedOn ? { basedOn } : {}) });
      if (node.attrs.default === "1" || node.attrs.default === "true") this.paraDefaults[type] = id;
    }
  }

  /** The style Normal: it is found by its name, the id and the language of Word do not matter. */
  normalId(): string | undefined { return [...this.styles.values()].find((s) => s.type === "paragraph" && /^(normal|標準|обычный)$/i.test(val(s.node, "name") ?? ""))?.id; }

  defaultId(type: string): string | undefined { return this.paraDefaults[type]; }

  /** The chain of basedOn from the root to the style itself. */
  chain(type: string, id: string | undefined): Node[] {
    const out: Node[] = [];
    const seen = new Set<string>();
    for (let at = id; at !== undefined && !seen.has(at); ) {
      seen.add(at);
      const style = this.styles.get(`${type}:${at}`);
      if (!style) break;
      out.unshift(style.node);
      at = style.basedOn;
    }
    return out;
  }
}
