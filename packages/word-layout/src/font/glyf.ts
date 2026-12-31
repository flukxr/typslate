/** TrueType outlines: contours of lines and quadratic curves (`glyf`, `loca`). */
import type { Contour, Point, Segment } from "./charstring.js";
import { viewOf } from "./sfnt.js";

/** How far a curve may be from the one it stands for: a share of the em. */
const TOLERANCE = 1 / 1000;

interface GlyphPoint extends Point {
  readonly onCurve: boolean;
}

export interface Outlines {
  readonly glyf: Uint8Array;
  readonly loca: Uint8Array;
  /** The left edge of each glyph. */
  readonly left: readonly number[];
  readonly maxPoints: number;
  readonly maxContours: number;
}

/** The glyphs of these contours, drawn with quadratic curves. */
export function writeOutlines(
  glyphs: readonly (readonly Contour[])[],
  unitsPerEm: number,
): Outlines {
  const loca = new Uint8Array(4 * (glyphs.length + 1));
  const places = viewOf(loca);
  const left: number[] = [];
  const parts: Uint8Array[] = [];
  let size = 0;
  let maxPoints = 0;
  let maxContours = 0;
  glyphs.forEach((contours, index) => {
    const drawn = contours
      .map((contour) => quadratic(contour, unitsPerEm * TOLERANCE))
      .filter((points) => points.length > 1);
    const glyph = drawn.length > 0 ? writeGlyph(drawn) : new Uint8Array(0);
    parts.push(glyph);
    left.push(drawn.length > 0 ? viewOf(glyph).getInt16(2) : 0);
    size += glyph.length;
    places.setUint32(4 * (index + 1), size);
    maxContours = Math.max(maxContours, drawn.length);
    maxPoints = Math.max(
      maxPoints,
      drawn.reduce((sum, points) => sum + points.length, 0),
    );
  });
  const glyf = new Uint8Array(Math.max(size, 1));
  let at = 0;
  for (const part of parts) {
    glyf.set(part, at);
    at += part.length;
  }
  return { glyf, loca, left, maxPoints, maxContours };
}

/**
 * The points of a contour in whole units, in the direction TrueType fills:
 * the other one from PostScript.
 */
function quadratic(contour: Contour, tolerance: number): GlyphPoint[] {
  const points: GlyphPoint[] = [];
  const add = ({ x, y }: Point, onCurve: boolean) => {
    const point = { x: Math.round(x), y: Math.round(y), onCurve };
    const last = points.at(-1);
    if (last?.onCurve && onCurve && last.x === point.x && last.y === point.y)
      return;
    points.push(point);
  };
  add(contour.start, true);
  let from = contour.start;
  for (const segment of contour.segments) {
    if ("first" in segment) {
      for (const { control, to } of curves(from, segment, tolerance)) {
        add(control, false);
        add(to, true);
      }
    } else add(segment.to, true);
    from = segment.to;
  }
  const [first, last] = [points[0]!, points.at(-1)!];
  if (points.length > 1 && first.x === last.x && first.y === last.y)
    points.pop();
  return [points[0]!, ...points.slice(1).reverse()];
}

/** Quadratic curves in place of a cubic one, as few as the tolerance lets. */
function curves(
  from: Point,
  cubic: Extract<Segment, { first: Point }>,
  tolerance: number,
): { control: Point; to: Point }[] {
  const { first, second, to } = cubic;
  // The cubic term, which a quadratic curve has not: of a curve cut into n
  // parts each part's is n³ times less
  const bend = Math.hypot(
    to.x - 3 * second.x + 3 * first.x - from.x,
    to.y - 3 * second.y + 3 * first.y - from.y,
  );
  const count = Math.max(
    1,
    Math.ceil(Math.cbrt((bend * Math.sqrt(3)) / 36 / tolerance)),
  );
  const at = (key: "x" | "y", t: number) => {
    const s = 1 - t;
    return (
      s ** 3 * from[key] +
      3 * s * s * t * first[key] +
      3 * s * t * t * second[key] +
      t ** 3 * to[key]
    );
  };
  const slope = (key: "x" | "y", t: number) => {
    const s = 1 - t;
    return (
      3 * s * s * (first[key] - from[key]) +
      6 * s * t * (second[key] - first[key]) +
      3 * t * t * (to[key] - second[key])
    );
  };
  return Array.from({ length: count }, (_, index) => {
    const [a, b] = [index / count, (index + 1) / count];
    const control = (key: "x" | "y") =>
      (at(key, a) + at(key, b)) / 2 +
      ((slope(key, a) - slope(key, b)) * (b - a)) / 4;
    return {
      control: { x: control("x"), y: control("y") },
      to: index === count - 1 ? to : { x: at("x", b), y: at("y", b) },
    };
  });
}

const ON_CURVE = 1;
const X_SHORT = 2;
const Y_SHORT = 4;
/** For a short step: that it is not negative; for a long one: that it is 0. */
const X_SAME = 16;
const Y_SAME = 32;

function writeGlyph(contours: readonly (readonly GlyphPoint[])[]): Uint8Array {
  const points = contours.flat();
  const flags: number[] = [];
  const steps: [number[], number[]] = [[], []];
  const step = (axis: 0 | 1, by: number): number => {
    const out = steps[axis];
    const [short, same] = axis === 0 ? [X_SHORT, X_SAME] : [Y_SHORT, Y_SAME];
    if (by === 0) return same;
    if (Math.abs(by) < 256) {
      out.push(Math.abs(by));
      return by > 0 ? short | same : short;
    }
    out.push((by >> 8) & 255, by & 255);
    return 0;
  };
  let [x, y] = [0, 0];
  for (const point of points) {
    flags.push(
      (point.onCurve ? ON_CURVE : 0) |
        step(0, point.x - x) |
        step(1, point.y - y),
    );
    ({ x, y } = point);
  }
  const header = 10 + 2 * contours.length + 2;
  const length = header + flags.length + steps[0].length + steps[1].length;
  const out = new Uint8Array((length + 3) & ~3);
  const view = viewOf(out);
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const least = (values: number[]) => values.reduce((a, b) => Math.min(a, b));
  const most = (values: number[]) => values.reduce((a, b) => Math.max(a, b));
  [contours.length, least(xs), least(ys), most(xs), most(ys)].forEach(
    (value, index) => view.setInt16(2 * index, value),
  );
  let end = -1;
  contours.forEach((contour, index) => {
    end += contour.length;
    view.setUint16(10 + 2 * index, end);
  });
  out.set([...flags, ...steps[0], ...steps[1]], header);
  return out;
}
