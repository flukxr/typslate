/** Type 2 charstrings: the programs that draw the glyphs of a `CFF ` table. */
import { viewOf } from "./sfnt.js";

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** From the end of the piece before it: a line, or a cubic curve. */
export type Segment =
  | { readonly to: Point }
  | { readonly first: Point; readonly second: Point; readonly to: Point };

/** A closed line around a part of a glyph. */
export interface Contour {
  readonly start: Point;
  readonly segments: readonly Segment[];
}

const MAX_CALLS = 10;

/** The contours a glyph's program draws. */
export function drawGlyph(
  program: Uint8Array,
  own: readonly Uint8Array[],
  shared: readonly Uint8Array[],
): Contour[] {
  const pen = new Pen();
  new Machine(pen, own, shared).run(program, 0);
  return pen.contours;
}

class Pen {
  readonly contours: { start: Point; segments: Segment[] }[] = [];
  #x = 0;
  #y = 0;

  move(dx: number, dy: number) {
    this.contours.push({ start: this.#by(dx, dy), segments: [] });
  }

  line(dx: number, dy: number) {
    this.#add({ to: this.#by(dx, dy) });
  }

  /** A curve, each point given from the one before it. */
  curve(...by: readonly number[]) {
    const [x1, y1, x2, y2, x3, y3] = by as [
      number,
      number,
      number,
      number,
      number,
      number,
    ];
    const first = this.#by(x1, y1);
    const second = this.#by(x2, y2);
    this.#add({ first, second, to: this.#by(x3, y3) });
  }

  #by(dx: number, dy: number): Point {
    this.#x += dx;
    this.#y += dy;
    return { x: this.#x, y: this.#y };
  }

  #add(segment: Segment) {
    const contour = this.contours.at(-1);
    if (!contour) throw new Error("a glyph draws before it starts a contour");
    contour.segments.push(segment);
  }
}

/** Subroutines are called by numbers around zero. */
const biasOf = (count: number) =>
  count < 1240 ? 107 : count < 33900 ? 1131 : 32768;

class Machine {
  #stack: number[] = [];
  #stems = 0;
  #widthRead = false;

  constructor(
    readonly pen: Pen,
    readonly own: readonly Uint8Array[],
    readonly shared: readonly Uint8Array[],
  ) {}

  /** Runs a program; false once the glyph has ended. */
  run(program: Uint8Array, calls: number): boolean {
    if (calls > MAX_CALLS) throw new Error("a glyph calls itself");
    const view = viewOf(program);
    let at = 0;
    while (at < program.length) {
      const byte = program[at++]!;
      if (byte === 28) {
        this.#stack.push(view.getInt16(at));
        at += 2;
      } else if (byte >= 32) {
        if (byte <= 246) this.#stack.push(byte - 139);
        else if (byte <= 250)
          this.#stack.push((byte - 247) * 256 + program[at++]! + 108);
        else if (byte <= 254)
          this.#stack.push(-(byte - 251) * 256 - program[at++]! - 108);
        else {
          this.#stack.push(view.getInt32(at) / 65536);
          at += 4;
        }
      } else if (byte === 10 || byte === 29) {
        const from = byte === 10 ? this.own : this.shared;
        const called = from[this.#stack.pop()! + biasOf(from.length)];
        if (!called) throw new Error("a glyph calls what the font has not");
        if (!this.run(called, calls + 1)) return false;
      } else if (byte === 11) return true;
      else if (byte === 14) return false;
      else if (byte === 19 || byte === 20) {
        // A mask of hints, one bit a stem; stems may come right before it
        this.#countStems();
        at += Math.ceil(this.#stems / 8);
      } else {
        this.#draw(byte === 12 ? 0x0c00 | program[at++]! : byte);
        this.#stack = [];
      }
    }
    return true;
  }

  /** The glyph's width may come before the first operator's own numbers. */
  #width(extra: boolean) {
    if (!this.#widthRead && extra) this.#stack.shift();
    this.#widthRead = true;
  }

  #countStems() {
    this.#width(this.#stack.length % 2 === 1);
    this.#stems += this.#stack.length / 2;
    this.#stack = [];
  }

  #draw(operator: number) {
    const { pen } = this;
    switch (operator) {
      case 1: // hstem
      case 3: // vstem
      case 18: // hstemhm
      case 23: // vstemhm
        this.#countStems();
        return;
      case 21: // rmoveto
        this.#width(this.#stack.length > 2);
        pen.move(this.#stack[0]!, this.#stack[1]!);
        return;
      case 22: // hmoveto
        this.#width(this.#stack.length > 1);
        pen.move(this.#stack[0]!, 0);
        return;
      case 4: // vmoveto
        this.#width(this.#stack.length > 1);
        pen.move(0, this.#stack[0]!);
        return;
      case 5: // rlineto
        this.#lines(0, this.#stack.length);
        return;
      case 6: // hlineto
      case 7: // vlineto
        this.#stack.forEach((by, index) =>
          (operator === 6) === (index % 2 === 0)
            ? pen.line(by, 0)
            : pen.line(0, by),
        );
        return;
      case 8: // rrcurveto
        this.#curves(0, this.#stack.length);
        return;
      case 24: // rcurveline
        this.#curves(0, this.#stack.length - 2);
        this.#lines(this.#stack.length - 2, this.#stack.length);
        return;
      case 25: // rlinecurve
        this.#lines(0, this.#stack.length - 6);
        this.#curves(this.#stack.length - 6, this.#stack.length);
        return;
      case 26: // vvcurveto
      case 27: // hhcurveto
        this.#straightCurves(operator === 27);
        return;
      case 30: // vhcurveto
      case 31: // hvcurveto
        this.#turningCurves(operator === 31);
        return;
      default:
        this.#flex(operator);
    }
  }

  #lines(from: number, to: number) {
    for (let at = from; at + 1 < to; at += 2)
      this.pen.line(this.#stack[at]!, this.#stack[at + 1]!);
  }

  #curves(from: number, to: number) {
    for (let at = from; at + 5 < to; at += 6)
      this.pen.curve(...this.#stack.slice(at, at + 6));
  }

  /** Curves that start and end in the same direction. */
  #straightCurves(across: boolean) {
    const stack = this.#stack;
    let aside = stack.length % 4 === 1 ? stack.shift()! : 0;
    for (let at = 0; at + 3 < stack.length; at += 4) {
      const [a, b, c, d] = stack.slice(at) as [number, number, number, number];
      if (across) this.pen.curve(a, aside, b, c, d, 0);
      else this.pen.curve(aside, a, b, c, 0, d);
      aside = 0;
    }
  }

  /** Curves that start across and end along the page, or the other way. */
  #turningCurves(across: boolean) {
    const stack = this.#stack;
    for (let at = 0; at + 3 < stack.length; at += 4) {
      const [a, b, c, d] = stack.slice(at) as [number, number, number, number];
      const aside = stack.length - at === 5 ? stack[at + 4]! : 0;
      if (across) this.pen.curve(a, 0, b, c, aside, d);
      else this.pen.curve(0, a, b, c, d, aside);
      across = !across;
    }
  }

  /** Two curves that are flat enough to be a line at small sizes. */
  #flex(operator: number) {
    const s = this.#stack as [number, ...number[]] & Record<number, number>;
    const { pen } = this;
    if (operator === 0x0c23) this.#curves(0, 12);
    else if (operator === 0x0c22) {
      pen.curve(s[0], 0, s[1]!, s[2]!, s[3]!, 0);
      pen.curve(s[4]!, 0, s[5]!, -s[2]!, s[6]!, 0);
    } else if (operator === 0x0c24) {
      pen.curve(s[0], s[1]!, s[2]!, s[3]!, s[4]!, 0);
      pen.curve(s[5]!, 0, s[6]!, s[7]!, s[8]!, -(s[1]! + s[3]! + s[7]!));
    } else if (operator === 0x0c25) {
      const sum = (from: number) =>
        s[from]! + s[from + 2]! + s[from + 4]! + s[from + 6]! + s[from + 8]!;
      const [dx, dy] = [sum(0), sum(1)];
      this.#curves(0, 6);
      const last = Math.abs(dx) > Math.abs(dy) ? [s[10]!, -dy] : [-dx, s[10]!];
      pen.curve(...s.slice(6, 10), ...last);
    } else throw new Error(`a glyph uses the operator ${operator}`);
  }
}
