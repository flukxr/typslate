/** The styles of headings, by how most of each level were printed. */
import type { Block, DocumentStyle, HeadingStyle } from "../../ir/types.js";
import type { Positioned } from "../printed.js";
import { mostCommon } from "../printed/looks.js";
import { weightOf } from "../style.js";
import type { HeadingLook } from "../state.js";

/** Size and weight of the largest of `pieces`. */
export function lookOf(
  pieces: readonly Positioned[],
): Omit<HeadingLook, "level"> | undefined {
  let largest: Positioned | undefined;
  for (const piece of pieces)
    if (!largest || piece.z! > largest.z!) largest = piece;
  if (!largest) return undefined;
  const weight = weightOf(largest.wt);
  return { size: largest.z!, ...(weight !== undefined ? { weight } : {}) };
}

/**
 * The document's style with each heading level's size and weight as most of
 * its headings were printed. A template that prints headings through a show
 * rule of its own leaves Typst's heading settings untouched, or replaces the
 * heading before the probe sees it; the printed text tells what it set.
 * A level no probe saw takes the body's font, as such templates mostly do.
 */
export function withPrintedHeadings(
  style: DocumentStyle | undefined,
  looks: readonly HeadingLook[],
): DocumentStyle | undefined {
  const body = style?.body;
  if (!style || !body?.size || body.lineHeight === undefined) return style;
  const capHeight = body.lineHeight / body.size;
  const levels = [...new Set(looks.map((look) => look.level))].sort(
    (a, b) => a - b,
  );
  let changed = false;
  const headings = [...(style.headings ?? [])];
  for (const level of levels) {
    const ofLevel = looks.filter((look) => look.level === level);
    const printed = mostCommonLook(ofLevel);
    // Capitals of most of the level's headings are the level's
    const caps =
      ofLevel.filter((look) => look.caps).length * 2 > ofLevel.length;
    const index = headings.findIndex((heading) => heading.level === level);
    const known = headings[index];
    // A level whose size is known may still lack its line's height, as one
    // the layout reported without the probe
    const sized: HeadingStyle =
      known?.size !== undefined &&
      Math.abs(known.size - printed.size) < 0.5 &&
      known.lineHeight !== undefined
        ? known
        : {
            ...(known ?? {
              level,
              ...(body.fonts ? { fonts: body.fonts } : {}),
            }),
            size: printed.size,
            lineHeight: Math.round(capHeight * printed.size * 100) / 100,
            ...(printed.weight !== undefined ? { weight: printed.weight } : {}),
          };
    const cased: HeadingStyle =
      caps && !sized.caps ? { ...sized, caps: true } : sized;
    const color = mostCommon(ofLevel.map((look) => look.color ?? ""));
    const heading: HeadingStyle = color ? { ...cased, color } : cased;
    if (heading === known) continue;
    changed = true;
    if (index >= 0) headings[index] = heading;
    else headings.push(heading);
  }
  if (!changed) return style;
  headings.sort((a, b) => a.level - b.level);
  return { ...style, headings };
}

/** The look most of `looks` share, to a tenth of a point. */
function mostCommonLook(looks: readonly HeadingLook[]): HeadingLook {
  const counts = new Map<string, { look: HeadingLook; count: number }>();
  for (const look of looks) {
    const key = `${Math.round(look.size * 10)}:${look.weight ?? ""}`;
    const entry = counts.get(key);
    if (entry) entry.count++;
    else counts.set(key, { look, count: 1 });
  }
  return [...counts.values()].sort((a, b) => b.count - a.count)[0]!.look;
}

/**
 * Headings' own settings stripped of those their level's style now gives,
 * once `style` took the levels' sizes from the printed text.
 */
export function withoutLevelStyles(
  blocks: readonly Block[],
  style: DocumentStyle | undefined,
): Block[] {
  return blocks.map((block) => {
    if (block.type !== "heading" || !block.style) return block;
    const level = style?.headings?.find((item) => item.level === block.level);
    const own = Object.fromEntries(
      Object.entries(block.style).filter(
        ([key, value]) =>
          JSON.stringify(value) !==
          JSON.stringify(level?.[key as keyof HeadingStyle]),
      ),
    );
    if (Object.keys(own).length > 0) return { ...block, style: own };
    const rest: Block & { style?: unknown } = { ...block };
    delete rest.style;
    return rest;
  });
}
