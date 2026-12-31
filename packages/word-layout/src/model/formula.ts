/** OMML formulas: width and height by the MATH table (rules `formula-height`, `formula-fraction`, `formula-script`…). */
import type { Library } from "./library.ts";
import type { MathFont } from "./mathfont.ts";
import { classOf, gapOf, isOperator, isRelation, settle, type MathClass } from "./mathspace.ts";
import { charPieces, type Piece } from "./pieces.ts";
import type { RunProps } from "./props.ts";
import { PART } from "./units.ts";
import { child, children, val, type Node } from "./xml.ts";

/**
 * A box. All sizes are in half-points times font units: nothing is rounded before the very end.
 * `ink` is the ink above and below the baseline, `line` the room the box asks of the line.
 */
interface Box { width: number; up: number; down: number; lineUp: number; lineDown: number }
/** A part of a formula with the classes of its left and right edges; `node` is the node it belongs to. */
interface Atom { box: Box; left: MathClass; right: MathClass; node: Node; ch: string; slant: number }
interface Style {
  size: number; level: number; display: boolean; base: number;
  /** A part of a displayed fraction: a nested fraction keeps the full size unless `m:smallFrac` is set (rule `formula-fraction`). */
  full: boolean;
  /** A denominator or what is under a root: a superscript is raised less. */
  cramped: boolean;
}

const EMPTY: Box = { width: 0, up: 0, down: 0, lineUp: 0, lineDown: 0 };
const INTEGRALS = /[∫∬∭∮∯∰]/u;
/** A growing fence covers a share of its contents, or all but a shortfall (F-Office, fitted; Word for the web gave 0.76…0.86). */
const FENCE_SHARE = 0.8234, FENCE_SHORT = 854 / 2048;
/** The least height of a sum or integral sign in a displayed formula, in shares of the size (Word for the web: ∑ 3911, ∫ 4406 of 2048). */
const NARY_MIN = 3000 / 2048;
/** The least gap between the ink of neighbouring rows of a matrix and `eqArr` (Word for the web: 649…656 of 2048). */
const STACK_GAP = 653 / 2048;
/** The pitch of matrix rows inside scripts (F-Office). */
const STACK_SCRIPT = [0, 1695 / 2048, 1726 / 2048];
/** The excess of a root sign: the share that goes up (one measurement in Word for the web). */
const RADICAL_ABOVE = 2 / 3;

export function formulaPieces(node: Node, run: RunProps, fonts: Library, smallFrac = false): Piece[] {
  const font = fonts.math();
  const maths = node.name === "oMathPara" ? children(node, "oMath") : [node];
  const text = (n: Node): string => (n.name === "t" ? n.text : n.children.map(text).join(""));
  if (!font) { fonts.missing.add("Cambria Math"); return maths.flatMap((m) => charPieces(text(m), run, fonts)); }
  const out: Piece[] = [];
  for (const math of maths) {
    const size = runSize(math) ?? run.halfPoints;
    const setter = new Setter(font, size, smallFrac);
    const style: Style = { size, level: 0, display: node.name === "oMathPara", base: size, full: false, cramped: false };
    const scale = PART / (2 * font.unitsPerEm);
    for (const item of setter.atoms(math, style)) {
      const plain = text(item.node);
      out.push({ kind: "math", ch: plain, width: Math.floor(item.box.width * scale), run, lent: { top: font.ascent * scale, bottom: font.descent * scale }, halfPoints: size, ascent: item.box.lineUp * scale, descent: item.box.lineDown * scale, breakAfter: item.breakAfter });
    }
    const last = out[out.length - 1];
    if (last) last.breakAfter = true;
  }
  return out;
}

/** The size of a formula: `w:sz` of the run its text starts with, when it is set. */
function runSize(node: Node): number | undefined {
  if (node.name === "r") { const sz = Number(val(child(node, "rPr"), "sz")); if (sz > 0) return sz; }
  for (const c of node.children) { const found = runSize(c); if (found !== undefined) return found; }
  return undefined;
}

class Setter {
  private readonly font: MathFont;
  private readonly c: Record<string, number>;
  private readonly size: number;
  private readonly smallFrac: boolean;
  constructor(font: MathFont, size: number, smallFrac: boolean) { this.font = font; this.c = font.constants; this.size = size; this.smallFrac = smallFrac; }

  /** MathLeading goes by the size of the whole formula, not of the script. */
  private get leading(): number { return this.c.MathLeading! * this.size; }

  /** The nodes of the top level with the spaces after them. */
  atoms(math: Node, style: Style): { node: Node; box: Box; breakAfter: boolean }[] {
    const atoms = this.spaced(this.parts(math.children, style), style);
    return parts(math).map((node) => {
      const plain = node.name === "r" ? textOf(node).slice(-1) : "";
      return { node, box: atoms.filter((a) => a.node === node).map((a) => a.box).reduce(join, EMPTY), breakAfter: isOperator(plain) || isRelation(plain) };
    });
  }

  private parts(nodes: readonly Node[], style: Style): Atom[] {
    return nodes.filter((n) => !n.name.endsWith("Pr")).flatMap((node): Atom[] => {
      if (node.name === "r") return this.chars(textOf(node), style, lookOf(node), val(child(node, "rPr"), "scr")).map((a) => ({ ...a, node }));
      const [left, right] = this.classes(node);
      return [{ box: this.box(node, style), left, right, node, ch: "", slant: 0 }];
    });
  }

  /** Rule `formula-spacing`: the space is part of the width of the left part. */
  private spaced(atoms: readonly Atom[], style: Style): Atom[] {
    // Spaces typed in the text of a formula are transparent for the classes
    const seen = atoms.filter((a) => a.ch !== " "), settled = settle(seen.map((a) => [a.left, a.right] as const));
    return atoms.map((a) => {
      const i = seen.indexOf(a), next = i < 0 ? undefined : settled[i + 1];
      const gap = next ? gapOf(settled[i]![1], next[0], style.level > 0) * this.font.unitsPerEm * style.size : 0;
      // There is no italic correction when a letter or a digit follows at once (rule `formula-slant`)
      const tight = a.slant > 0 && /[\p{L}\d]/u.test(atoms[atoms.indexOf(a) + 1]?.ch ?? "");
      return { ...a, box: { ...a.box, width: a.box.width + gap - (tight ? a.slant : 0) } };
    });
  }

  private classes(node: Node): [MathClass, MathClass] {
    switch (node.name) {
      case "f": return ["inner", "inner"];
      case "d": return ["open", "close"];
      case "func": return ["op", "ord"];
      case "nary": return ["op", "ord"];
      case "sSup": case "sSub": case "sSubSup": case "limLow": case "limUpp": {
        const base = parts(child(node, "e") ?? node), text = base.length === 1 && base[0]!.name === "r" ? textOf(base[0]!) : "";
        const own = [...text].length === 1 ? classOf(text) : node.name.startsWith("lim") ? "op" : "ord";
        return [own, own];
      }
      default: return ["ord", "ord"];
    }
  }

  private row(nodes: readonly Node[], style: Style): Box {
    return this.spaced(this.parts(nodes, style), style).map((a) => a.box).reduce(join, EMPTY);
  }
  private inner(node: Node, name: string, style: Style): Box { return this.row(child(node, name)?.children ?? [], style); }

  private script(style: Style): Style {
    const level = Math.min(style.level + 1, 2);
    const share = level === 1 ? this.c.ScriptPercentScaleDown! : this.c.ScriptScriptPercentScaleDown!;
    return { ...style, level, size: Math.floor((style.base * share) / 100), display: false, full: false };
  }

  private box(node: Node, style: Style): Box {
    switch (node.name) {
      case "r": return this.row([node], style);
      case "func": return this.func(node, style);
      case "f": return val(child(node, "fPr"), "type") === "lin"
        ? [this.inner(node, "num", style), this.text("/", style), this.inner(node, "den", style)].reduce(join, EMPTY) : this.fraction(node, style);
      case "sSup": case "sSub": case "sSubSup": return this.scripts(node, style);
      case "rad": return this.radical(node, style);
      case "d": return this.fence(node, style);
      case "nary": return this.nary(node, style);
      case "limLow": case "limUpp": return this.limit(node, style);
      case "eqArr": return this.stack(children(node, "e").map((e) => this.row(e.children, style)), style);
      case "m": return this.stack(children(node, "mr").map((r) => children(r, "e").map((e) => this.row(e.children, style)).reduce(join, EMPTY)), style);
      case "bar": {
        const e = this.inner(node, "e", style);
        const up = e.up + (this.c.OverbarVerticalGap! + this.c.OverbarRuleThickness! + this.c.OverbarExtraAscender!) * style.size;
        return { ...e, up, lineUp: Math.max(e.lineUp, up + this.leading) };
      }
      default: return this.row(node.children, style);
    }
  }

  /** «sin x»: a thin space between the name and the argument, none in front of a fence. */
  private func(node: Node, style: Style): Box {
    const name = this.inner(node, "fName", style), rest = this.parts(child(node, "e")?.children ?? [], style);
    const gap = rest.length > 0 ? gapOf("op", settle(rest.map((a) => [a.left, a.right] as const))[0]![0], style.level > 0) : 0;
    const e = this.spaced(rest, style).map((a) => a.box).reduce(join, EMPTY);
    return { ...join(name, e), width: name.width + gap * this.font.unitsPerEm * style.size + e.width };
  }

  private text(text: string, style: Style): Box { return this.chars(text, style, "upright").map((a) => a.box).reduce(join, EMPTY); }

  private chars(text: string, style: Style, look: Look, script?: string): Omit<Atom, "node">[] {
    const all = [...text], out: Omit<Atom, "node">[] = [];
    all.forEach((ch, i) => {
      const own = classOf(ch, all[i - 1], all[i + 1]);
      if (ch === " " && all[i - 1] === "," && out[out.length - 1]?.right === "punct") return; // a space after a comma gives way to the space of the formula
      const code = scriptCode(ch, look, script) ?? glyphCode(ch, look), slant = this.font.slant(code, style.level) * style.size;
      const [top, bottom] = this.font.ink(code, style.level); // rule `formula-ssty`: scripts have glyphs of their own
      const box: Box = {
        width: this.font.advance(code, style.level) * style.size + slant, up: top * style.size, down: -bottom * style.size,
        lineUp: this.font.ascent * style.size, lineDown: this.font.descent * style.size,
      };
      out.push({ box, left: own, right: own, ch, slant });
    });
    return out;
  }

  /** A box shifted from the baseline: the line is asked for the room of the ink with MathLeading above it. */
  private moved(b: Box, up: number): Box {
    return { ...b, up: b.up + up, down: b.down - up, lineUp: b.up + up + this.leading, lineDown: b.down - up };
  }

  private fraction(node: Node, style: Style): Box {
    const c = this.c, s = style.size;
    const part = style.display ? { ...style, display: false, full: !this.smallFrac } : style.full ? style : this.script(style);
    // Rule `formula-nested-fraction`: the bar is 2.5/18 em longer than a nested fraction on each side when that fraction stands alone
    const alone = (name: string): number => { const own = child(node, name); return own && parts(own).length === 1 && parts(own)[0]!.name === "f" ? (5 / 18) * this.font.unitsPerEm * part.size : 0; };
    const longer = (b: Box, by: number): Box => ({ ...b, width: b.width + by });
    const num = longer(this.inner(node, "num", part), alone("num")), den = longer(this.inner(node, "den", { ...part, cramped: true }), alone("den"));
    const axis = c.AxisHeight! * s, half = (c.FractionRuleThickness! * s) / 2;
    const [upMin, downMin, numGap, denGap] = style.display
      ? [c.FractionNumeratorDisplayStyleShiftUp!, c.FractionDenominatorDisplayStyleShiftDown!, c.FractionNumDisplayStyleGapMin!, c.FractionDenomDisplayStyleGapMin!]
      : [c.FractionNumeratorShiftUp!, c.FractionDenominatorShiftDown!, c.FractionNumeratorGapMin!, c.FractionDenominatorGapMin!];
    const up = Math.max(upMin * s, axis + half + numGap * s + num.down);
    const down = Math.max(downMin * s, denGap * s + den.up - (axis - half));
    return over([this.moved(num, up), this.moved(den, -down)]);
  }

  private scripts(node: Node, style: Style): Box {
    const c = this.c, s = style.size;
    const e = this.inner(node, "e", style), small = this.script(style);
    const sup = child(node, "sup") ? this.inner(node, "sup", small) : undefined;
    const sub = child(node, "sub") ? this.inner(node, "sub", small) : undefined;
    const marks = this.marks(e, sup, sub, style, !single(child(node, "e")));
    const wide = this.beside(node, style, small, sup, sub);
    return { ...join(e, marks), width: e.width + wide + c.SpaceAfterScript! * s };
  }

  /**
   * Rule `formula-cut-in`: the width of the scripts to the right of the base. The lower one is not moved by the slant of the base, and the cut-ins
   * of the glyphs (MathKernInfo) bring a script closer; a cut-in is taken at the bottom of the superscript and at the top of the subscript.
   */
  private beside(node: Node, style: Style, small: Style, sup: Box | undefined, sub: Box | undefined): number {
    const s = style.size, base = edgeChar(child(node, "e"), -1);
    if (!base) return Math.max(sup?.width ?? 0, sub?.width ?? 0);
    const cut = (corner: "TopRight" | "BottomRight", height: number): number => this.font.cut(base, style.level, corner, height / s) * s;
    const slant = this.font.slant(base, style.level) * s;
    const own = (name: "sup" | "sub", corner: "BottomLeft" | "TopLeft", height: number): number => {
      const first = edgeChar(child(node, name), 0);
      return first ? this.font.cut(first, small.level, corner, height / small.size) * small.size : 0;
    };
    const up = sup ? cut("TopRight", this.c.SuperscriptShiftUp! * s - sup.down) + own("sup", "BottomLeft", -sup.down) + sup.width : 0;
    const low = sub ? cut("BottomRight", sub.up - this.c.SubscriptShiftDown! * s) + own("sub", "TopLeft", sub.up) + sub.width - slant : 0;
    return Math.max(up, low);
  }

  /** Scripts at the base `e`. `tall`: the base is not a single character, so the scripts go from its edges too (TeX, rule 18a). */
  private marks(e: Box, sup: Box | undefined, sub: Box | undefined, style: Style, tall: boolean): Box {
    const c = this.c, s = style.size;
    let up = Math.max((style.cramped ? c.SuperscriptShiftUpCramped! : c.SuperscriptShiftUp!) * s, tall ? e.up - c.SuperscriptBaselineDropMax! * s : 0, sup ? c.SuperscriptBottomMin! * s + sup.down : 0);
    let down = Math.max(c.SubscriptShiftDown! * s, tall ? e.down + c.SubscriptBaselineDropMin! * s : 0, sub ? sub.up - c.SubscriptTopMax! * s : 0);
    if (sup && sub) down += Math.max(0, c.SubSuperscriptGapMin! * s - (up - sup.down - (sub.up - down)));
    if (sup && sub) { // TeX, rule 18e: the superscript goes up, and the subscript with it
      const lift = c.SuperscriptBottomMaxWithSubscript! * s - (up - sup.down);
      if (lift > 0) { up += lift; down -= lift; }
    }
    const parts = [...(sup ? [this.moved(sup, up)] : []), ...(sub ? [this.moved(sub, -down)] : [])];
    return parts.length > 0 ? over(parts) : EMPTY;
  }

  private radical(node: Node, style: Style): Box {
    const c = this.c, s = style.size;
    const e = this.inner(node, "e", { ...style, cramped: true });
    // Rule `formula-root`: the bar of a displayed root stands as in a line, but the size of the sign is picked for the larger gap
    const gap = c.RadicalVerticalGap! * s, rule = c.RadicalRuleThickness! * s;
    const target = e.up + e.down + gap + rule, wanted = target + (style.display ? c.RadicalDisplayStyleVerticalGap! * s - gap : 0);
    const sign = this.grown(0x221a, wanted / s) * s;
    const line = e.up + gap + rule + Math.max(sign - target, 0) * RADICAL_ABOVE;
    const up = line + c.RadicalExtraAscender! * s, down = Math.max(sign - line, e.down);
    const deg = this.inner(node, "deg", this.script(this.script(style))).width;
    const degree = deg > 0 ? deg + (c.RadicalKernBeforeDegree! + c.RadicalKernAfterDegree!) * s : 0;
    return { width: e.width + Math.max(degree, 0) + this.font.wide(0x221a, wanted / s) * s, up, down, lineUp: up + this.leading, lineDown: Math.max(down, e.lineDown) };
  }

  private fence(node: Node, style: Style): Box {
    const s = style.size, axis = this.c.AxisHeight! * s;
    const e = children(node, "e").map((n) => this.row(n.children, style)).reduce(join, EMPTY);
    const pr = child(node, "dPr");
    // Rule `formula-nested-fences`: when the same fences stand next to the edge, the outer ones are a step taller
    const signsOf = (d: Node): string => { const own = child(d, "dPr"); return `${val(own, "begChr") ?? "("} ${val(own, "endChr") ?? ")"}`; };
    const edges = children(node, "e").flatMap((n) => [parts(n).at(0), parts(n).at(-1)]);
    const nested = edges.some((x) => x?.name === "d" && signsOf(x) === signsOf(node));
    const signs = [val(pr, "begChr") ?? "(", val(pr, "endChr") ?? ")"].filter((ch) => ch !== "").map((ch) => {
      const code = ch.codePointAt(0)!;
      const plain = this.centred(this.text(ch, style), axis);
      const all = 2 * Math.max(e.up - axis, e.down + axis), need = Math.max(all * FENCE_SHARE, all - FENCE_SHORT * this.font.unitsPerEm * s, nested ? all + 8 * s : 0);
      if (plain.up + plain.down >= need) return plain;
      const height = this.grown(code, need / s) * s;
      const up = axis + height / 2, down = height / 2 - axis;
      return { width: this.font.wide(code, need / s) * s, up, down, lineUp: Math.max(plain.lineUp, up + this.leading), lineDown: Math.max(plain.lineDown, down) };
    });
    return signs.reduce(join, e);
  }

  /** Rule `formula-axis`: fences and large operators stand with the middle of their ink on the axis. The room of the line stays the same. */
  private centred(b: Box, axis: number): Box {
    const half = (b.up + b.down) / 2;
    return { ...b, up: axis + half, down: half - axis };
  }

  private nary(node: Node, style: Style): Box {
    const c = this.c, s = style.size, pr = child(node, "naryPr");
    const code = (val(pr, "chr") ?? "∫").codePointAt(0)!, integral = INTEGRALS.test(String.fromCodePoint(code));
    const plain = this.centred(this.text(String.fromCodePoint(code), style), c.AxisHeight! * s);
    const height = (style.display ? this.grown(code, NARY_MIN * this.font.unitsPerEm) : 0) * s;
    const axis = c.AxisHeight! * s;
    const sign: Box = height === 0 ? plain : this.moved({ ...plain, up: height / 2, down: height / 2 }, axis);
    const small = this.script(style);
    const sup = this.inner(node, "sup", small), sub = this.inner(node, "sub", small);
    const above = (val(pr, "limLoc") ?? (integral ? "subSup" : "undOvr")) === "undOvr" && style.display; // rule `formula-limits`
    const some = (b: Box): Box | undefined => (b.width > 0 ? b : undefined);
    const used = above ? this.limits(sign, sub, sup, s).filter((p) => p.width > 0) : [];
    // A sum sign in a line is an ordinary single character; the scripts of an integral always stand at its ends
    const marks = !above ? this.marks(sign, some(sup), some(sub), style, height > 0 || integral) : used.length > 0 ? over(used) : EMPTY;
    // Rule `formula-integral`: the upper limit stands without the italic correction, the lower one farther left by it
    const slant = this.font.slant(code, 0) * s;
    const head = { ...join(sign, marks), width: above ? Math.max(sign.width, marks.width) : plain.width + (marks.width > 0 ? Math.max(sup.width - slant, sub.width - 2 * slant) : 0) };
    const e = this.inner(node, "e", style);
    return { ...join(head, e), width: head.width + e.width + (3 * this.font.unitsPerEm * s) / 18 };
  }

  private limits(base: Box, low: Box, high: Box, s: number): Box[] {
    const c = this.c;
    return [
      this.moved(high, base.up + Math.max(c.UpperLimitBaselineRiseMin! * s, c.UpperLimitGapMin! * s + high.down)),
      this.moved(low, -(base.down + Math.max(c.LowerLimitBaselineDropMin! * s, c.LowerLimitGapMin! * s + low.up))),
    ];
  }

  private limit(node: Node, style: Style): Box {
    const e = this.inner(node, "e", style), lim = this.inner(node, "lim", this.script(style));
    const [high, low] = this.limits(e, lim, lim, style.size);
    const mark = node.name === "limLow" ? low! : high!;
    return { ...join(e, mark), width: Math.max(e.width, lim.width) };
  }

  /**
   * Rule `formula-stack`: the baselines of the rows of a matrix and `eqArr` are a single line of Cambria Math apart
   * or, when the ink is cramped, its height and STACK_GAP apart. The middle of the stack is on the axis.
   */
  private stack(rows: readonly Box[], style: Style): Box {
    const s = style.size;
    const em = this.font.unitsPerEm * s, pitch = style.level > 0 ? STACK_SCRIPT[style.level]! * em : (this.font.ascent + this.font.descent) * s;
    let total = 0;
    rows.forEach((r, i) => { total += i === 0 ? r.up : Math.max(pitch, rows[i - 1]!.down + r.up + STACK_GAP * em); });
    total += rows[rows.length - 1]?.down ?? 0;
    const axis = this.c.AxisHeight! * s;
    return this.moved({ ...EMPTY, width: Math.max(0, ...rows.map((r) => r.width)), up: total / 2, down: total / 2 }, axis);
  }

  /** The height of the smallest variant of a character not lower than `target`; beyond all variants the character is assembled from parts. */
  private grown(code: number, target: number): number {
    return this.font.variants(code).find((h) => h >= target) ?? target;
  }
}

const parts = (node: Node): Node[] => node.children.filter((n) => !n.name.endsWith("Pr"));
type Look = "upright" | "italic" | "bold" | "boldItalic";
/** The look of a run: `m:sty` and `m:nor`; italic without them. */
function lookOf(node: Node): Look {
  const pr = child(node, "rPr"), sty = val(pr, "sty");
  if (sty === "p" || child(pr, "nor") !== undefined) return "upright";
  return sty === "b" ? "bold" : sty === "bi" ? "boldItalic" : "italic";
}
/** The code of the character a part starts (0) or ends (−1) with, when there is text on that side. */
function edgeChar(part: Node | undefined, edge: 0 | -1): number | undefined {
  const run = part ? parts(part).at(edge) : undefined, ch = run?.name === "r" ? [...textOf(run)].at(edge) : undefined;
  return ch === undefined ? undefined : scriptCode(ch, lookOf(run!), val(child(run!, "rPr"), "scr")) ?? glyphCode(ch, lookOf(run!));
}
const textOf = (node: Node): string => children(node, "t").map((t) => t.text).join("");
/** A base of one run of text, also in fences of the usual size: scripts are set as at a single character. */
function single(base: Node | undefined): boolean {
  const own = base ? parts(base) : [];
  return own.length === 1 && (own[0]!.name === "r" || (own[0]!.name === "d" && children(own[0]!, "e").every((e) => parts(e).every((n) => n.name === "r"))));
}
const join = (a: Box, b: Box): Box => ({
  width: a.width + b.width, up: Math.max(a.up, b.up), down: Math.max(a.down, b.down),
  lineUp: Math.max(a.lineUp, b.lineUp), lineDown: Math.max(a.lineDown, b.lineDown),
});
const over = (parts: readonly Box[]): Box => {
  const all = parts.reduce((a, b) => ({ ...join(a, b), width: Math.max(a.width, b.width) }));
  return all;
};

/** Where the alphabets of the mathematical block start: Latin, Greek capitals and small letters, digits. */
const LOOKS: Record<Exclude<Look, "upright">, { latin: number; greek: number; digit?: number }> = {
  italic: { latin: 0x1d434, greek: 0x1d6e2 }, bold: { latin: 0x1d400, greek: 0x1d6a8, digit: 0x1d7ce }, boldItalic: { latin: 0x1d468, greek: 0x1d71c, digit: 0x1d7ce },
};
/** Where the alphabets of `m:scr` start: capital and small Latin letters, digits. */
const SCRIPTS: Record<string, Partial<Record<Look, number>> & { digit?: number; boldDigit?: number }> = {
  script: { upright: 0x1d49c, italic: 0x1d49c, bold: 0x1d4d0, boldItalic: 0x1d4d0 },
  fraktur: { upright: 0x1d504, italic: 0x1d504, bold: 0x1d56c, boldItalic: 0x1d56c },
  "double-struck": { upright: 0x1d538, italic: 0x1d538, bold: 0x1d538, boldItalic: 0x1d538, digit: 0x1d7d8, boldDigit: 0x1d7d8 },
  "sans-serif": { upright: 0x1d5a0, italic: 0x1d608, bold: 0x1d5d4, boldItalic: 0x1d63c, digit: 0x1d7e2, boldDigit: 0x1d7ec },
  monospace: { upright: 0x1d670, italic: 0x1d670, bold: 0x1d670, boldItalic: 0x1d670, digit: 0x1d7f6, boldDigit: 0x1d7f6 },
};
/** Letters Unicode had before the mathematical block, by the empty places left for them there. */
const EARLIER = new Map([
  [0x1d49d, "ℬ"], [0x1d4a0, "ℰ"], [0x1d4a1, "ℱ"], [0x1d4a3, "ℋ"], [0x1d4a4, "ℐ"], [0x1d4a7, "ℒ"], [0x1d4a8, "ℳ"], [0x1d4ad, "ℛ"],
  [0x1d4ba, "ℯ"], [0x1d4bc, "ℊ"], [0x1d4c4, "ℴ"], [0x1d506, "ℭ"], [0x1d50b, "ℌ"], [0x1d50c, "ℑ"], [0x1d515, "ℜ"], [0x1d51d, "ℨ"],
  [0x1d53a, "ℂ"], [0x1d53f, "ℍ"], [0x1d545, "ℕ"], [0x1d547, "ℙ"], [0x1d548, "ℚ"], [0x1d549, "ℝ"], [0x1d551, "ℤ"],
].map(([code, ch]) => [code as number, (ch as string).codePointAt(0)!]));
/** The code of a letter or a digit of the alphabet `m:scr` names; not measured in Word. */
function scriptCode(ch: string, look: Look, script: string | undefined): number | undefined {
  const own = script === undefined ? undefined : SCRIPTS[script], c = ch.codePointAt(0)!;
  if (!own) return undefined;
  const start = own[look]!, digit = look.startsWith("bold") ? own.boldDigit : own.digit;
  const code = c >= 0x41 && c <= 0x5a ? start + c - 0x41 : c >= 0x61 && c <= 0x7a ? start + 26 + c - 0x61 : undefined;
  if (code !== undefined) return EARLIER.get(code) ?? code;
  return digit !== undefined && c >= 0x30 && c <= 0x39 ? digit + c - 0x30 : undefined;
}
/** The code of the glyph: variables are set in mathematical italic, «-» and «*» as signs of operations. */
function glyphCode(ch: string, look: Look): number {
  const c = ch.codePointAt(0)!;
  if (ch === "*") return 0x2217;
  if (ch === "-") return 0x2212;
  if (look === "upright") return c;
  const { latin, greek, digit } = LOOKS[look];
  if (ch === "h" && look === "italic") return 0x210e;
  if (c >= 0x41 && c <= 0x5a) return latin + c - 0x41;
  if (c >= 0x61 && c <= 0x7a) return latin + 26 + c - 0x61;
  if (c >= 0x391 && c <= 0x3a9) return greek + c - 0x391;
  if (c >= 0x3b1 && c <= 0x3c9) return greek + 26 + c - 0x3b1;
  if (ch === "∂") return greek + 51;
  return digit !== undefined && c >= 0x30 && c <= 0x39 ? digit + c - 0x30 : c;
}
