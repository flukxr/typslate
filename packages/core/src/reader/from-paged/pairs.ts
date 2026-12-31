/** Which of the layout's elements each of the tree's is. */
import type { Around } from "../printed/around.js";
import type { Drawn } from "../paged/tree.js";

/** A `context` or `layout` block of the tree. */
export interface Place {
  readonly kind: string;
  readonly around: Around;
  /** What was found printed between the texts around it. */
  readonly text: string;
}

/** An element of the layout, with the text it printed. */
export type Part = Pick<Drawn, "kind" | "around" | "inside" | "outer"> & {
  readonly text: string;
};

/** Past this many pairs only those near each other in their order are tried. */
const MOST = 1e7;

/**
 * Letters in common that tell a pair wherever the two stand: a figure that
 * floats is laid out before or after the text it is written in.
 */
const TELLING = 9;

/** What the best match of the first of the tree's and the layout's ends in. */
const enum Step {
  /** The last of the tree's, which has no other. */
  Tree,
  /** The last of the layout's, which has no other. */
  Layout,
  Pair,
}

/**
 * The part each place is, by their index. The two are in one order but for
 * those only one side has, such as what a show rule draws, and are known by
 * the text around them: the pairs are those that have the most of it in
 * common. A part and one that is in it are not both a place's.
 */
export function pairsOf(
  places: readonly Place[],
  parts: readonly Part[],
): Map<number, number> {
  const pairs = new Pairs(places, parts);
  inOrder(places, parts, pairs);
  moved(places, parts, pairs);
  return pairs.of;
}

/** Pairs so far; none share a part or have one that is in another's. */
class Pairs {
  readonly of = new Map<number, number>();
  /** How many pairs have a part or one it is in or that is in it. */
  private readonly taken: number[];

  constructor(
    private readonly places: readonly Place[],
    private readonly parts: readonly Part[],
  ) {
    this.taken = parts.map(() => 0);
  }

  isFree(part: number): boolean {
    return this.taken[part] === 0;
  }

  score(place: number, part: number): number {
    return likeness(this.places[place]!, this.parts[part]!);
  }

  add(place: number, part: number): void {
    if (this.of.has(place) || !this.isFree(part)) return;
    this.of.set(place, part);
    this.count(part, 1);
  }

  drop(place: number): void {
    const part = this.of.get(place);
    if (part === undefined) return;
    this.of.delete(place);
    this.count(part, -1);
  }

  private count(part: number, by: number): void {
    for (let at = part - this.parts[part]!.inside; at <= part; at++)
      this.taken[at]! += by;
    for (let at = this.parts[part]!.outer; at !== undefined;) {
      this.taken[at]! += by;
      at = this.parts[at]!.outer;
    }
  }
}

/** Adds the pairs in one order with the most in common. */
function inOrder(
  places: readonly Place[],
  parts: readonly Part[],
  pairs: Pairs,
): void {
  const near = Math.ceil(MOST / Math.max(1, places.length) / 2);
  let row = new Float64Array(parts.length + 1);
  const steps = places.map((_, place) => {
    const middle = Math.round((place * parts.length) / places.length);
    const from = Math.max(0, middle - near);
    const to = Math.min(parts.length, middle + near);
    const next = row.slice();
    const step = new Uint8Array(to - from);
    for (let part = from; part < to; part++) {
      const score = pairs.score(place, part);
      const pair =
        score > 0 ? row[part - parts[part]!.inside]! + score : -Infinity;
      const [tree, layout] = [row[part + 1]!, next[part]!];
      const most = Math.max(pair, tree, layout);
      next[part + 1] = most;
      step[part - from] =
        most === pair ? Step.Pair : most === tree ? Step.Tree : Step.Layout;
    }
    next.fill(next[to]!, to);
    row = next;
    return { from, step };
  });
  let [place, part] = [places.length, parts.length];
  while (place > 0 && part > 0) {
    const { from, step } = steps[place - 1]!;
    const at = part - 1 - from;
    const last = at < 0 ? Step.Tree : (step[at] ?? Step.Layout);
    if (last !== Step.Layout) place--;
    if (last === Step.Layout) part--;
    if (last === Step.Pair) {
      pairs.add(place, part - 1);
      part -= parts[part - 1]!.inside + 1;
    }
  }
}

/**
 * Adds the pairs that are not in one order: those with text enough in common
 * first, then what follows them on both sides.
 */
function moved(
  places: readonly Place[],
  parts: readonly Part[],
  pairs: Pairs,
): void {
  // A pair with little in common stands for want of a better
  const weak = new Map(
    [...pairs.of].filter(([place, part]) => pairs.score(place, part) < TELLING),
  );
  for (const place of weak.keys()) pairs.drop(place);
  const left = [...places.keys()].filter((place) => !pairs.of.has(place));
  const free = [...parts.keys()].filter((part) => pairs.isFree(part));
  if (left.length * free.length <= MOST) {
    const strong = left.flatMap((place) =>
      free.flatMap((part) => {
        const score = pairs.score(place, part);
        return score >= TELLING ? [{ score, place, part }] : [];
      }),
    );
    strong.sort((a, b) => b.score - a.score);
    for (const { place, part } of strong) pairs.add(place, part);
  }
  // A part comes after those in it, and what comes next may be in another
  const startOf = (part: number) => part - parts[part]!.inside;
  const afterPart = (part: number): number => {
    let next = part + 1;
    for (;;) {
      const outer = parts[next]?.outer;
      if (outer === undefined || startOf(outer) <= part) return next;
      next = outer;
    }
  };
  const follow = (place: number, by: 1 | -1): void => {
    const part = pairs.of.get(place - by);
    if (part === undefined) return;
    const next = by > 0 ? afterPart(part) : startOf(part) - 1;
    if (!(next in parts)) return;
    const before = weak.get(place);
    const least = before === undefined ? 0 : pairs.score(place, before);
    const score = pairs.score(place, next);
    if (score > 0 && score >= least) pairs.add(place, next);
  };
  for (const place of left) follow(place, 1);
  for (const place of [...left].reverse()) follow(place, -1);
  for (const [place, part] of weak) pairs.add(place, part);
  // As many left on both sides in the same kind of place are those
  const kindOf = ({ kind, around }: Place | Part) =>
    `${kind} ${around.place ?? ""}`;
  for (const kind of new Set(places.map(kindOf))) {
    const mine = left.filter(
      (place) => kindOf(places[place]!) === kind && !pairs.of.has(place),
    );
    const others = free.filter(
      (part) => kindOf(parts[part]!) === kind && pairs.isFree(part),
    );
    if (mine.length === others.length)
      mine.forEach((place, index) => pairs.add(place, others[index]!));
  }
}

/** Two that follow one another on both sides are a pair for want of a better. */
const LEAST = 0.5;

/**
 * What it counts for that both are in a cell, or in no such place at all. Two
 * that are not need as much in common to be a pair.
 */
const PLACED = 6;

/** What it counts for that nothing else is on a side, or is told of it. */
const ALONE = 2;

/** How much of what is known of them the two have in common. */
function likeness(place: Place, part: Part): number {
  if (place.kind !== part.kind) return -1;
  const { before, after, captioned } = place.around;
  const isNumber = NUMBER.test(part.text);
  const found = told(place.text, part.text);
  const alike =
    reached(before, common(before, part.around.before, -1)) +
    // With a caption after it, a number is the figure's sooner than its body
    (captioned && isNumber
      ? 0
      : reached(after, common(after, part.around.after, 1))) +
    found -
    // What is not told as such is sooner another than a number, which a show
    // rule may print
    (isNumber && place.text !== part.text ? ALONE : 0);
  if (place.around.place === part.around.place) return LEAST + PLACED + alike;
  return alike < PLACED ? -1 : LEAST + alike;
}

/** What a counter may print. */
const NUMBER = /^[\d.]{1,9}$/;

/** Letters in common, more where they are all of what the tree has there. */
const reached = (text: string, count: number): number =>
  count > 0 && count === text.length ? count + ALONE : count;

/**
 * How much of what an element of the layout printed was found between two
 * texts of the tree. More may be there, such as another's, or what a show rule
 * prints around it; a formula or a reference in it is not. Such a part tells
 * less than all of it, most of all one with others in front: these may be the
 * texts around a figure that floats, or what several blocks in a row printed.
 */
function told(found: string, text: string): number {
  if (text === "") return 0;
  if (found === text) return text.length + 2 * ALONE;
  const [start] = /^\S+/u.exec(text) ?? [text];
  let most = 0;
  for (let at = -1; (at = found.indexOf(start, at + 1)) >= 0;) {
    const rest = found.slice(at);
    if (SPLIT.test(found.slice(at - 1, at + 1))) continue;
    const count = common(rest, text, 1);
    if (count < rest.length && SPLIT.test(rest.slice(count - 1, count + 1)))
      continue;
    const whole = at === 0 || rest === text ? 1 : 0;
    most = Math.max(most, (at === 0 ? count : Math.min(count, FEW)) + whole);
  }
  return most / 2;
}

/** The most that counts of what was found after another's text. */
const FEW = 9;

/** Two characters of one word. */
const SPLIT = /^[\p{L}\p{N}]{2}/u;

/** How many characters two texts begin with, or end in, alike. */
function common(a: string, b: string, by: 1 | -1): number {
  const length = Math.min(a.length, b.length);
  let count = 0;
  if (by > 0) while (count < length && a[count] === b[count]) count++;
  else
    while (
      count < length &&
      a[a.length - 1 - count] === b[b.length - 1 - count]
    )
      count++;
  return count;
}
