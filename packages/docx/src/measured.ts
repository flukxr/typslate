import type { Block, DocumentStyle, HeadingStyle } from "@typslate/core";
import { bodyAfter, pitchOf } from "./style.js";

/**
 * The document's style with the space around paragraphs and headings taken
 * from where Typst actually set them (`Block.gapBefore`), where the blocks
 * tell it. Typst's settings say what a template asked for; a show rule that
 * wraps headings in its own `block` or adds `v` changes what is printed
 * without changing them.
 *
 * Each value is the one most of the document's blocks share, so Word's
 * styles hold it and only the blocks that differ need their own spacing.
 * Lengths follow `stylesOf`: Word puts `spacing - leading` after a body
 * paragraph and `above - that` before a heading, and every gap holds the
 * pitch of the line below it.
 */
export function measuredStyle(
  style: DocumentStyle | undefined,
  blocks: readonly Block[],
): DocumentStyle | undefined {
  const body = style?.body;
  const bodyPitch = pitchOf(body, body);
  if (!style || !body || bodyPitch === undefined || body.leading === undefined)
    return style;
  const between: number[] = [];
  const above = new Map<number, number[]>();
  const below = new Map<number, number[]>();
  let previous: Block | undefined;
  for (const block of blocks) {
    const gap = block.gapBefore;
    if (gap !== undefined && previous) {
      if (block.type === "paragraph" && previous.type === "paragraph")
        between.push(gap - bodyPitch);
      else if (block.type === "paragraph" && previous.type === "heading")
        push(below, previous.level, gap - bodyPitch);
      else if (block.type === "heading" && previous.type === "paragraph") {
        const pitch = pitchOf(headingStyleOf(style, block), body);
        if (pitch !== undefined) push(above, block.level, gap - pitch);
      }
    }
    // Space a `v` adds is the document's own, not what its styles give
    previous = block.type === "spacing" ? undefined : block;
  }
  const after = typical(between);
  const spacing = after === undefined ? body.spacing : after + body.leading;
  const headings = style.headings?.map((heading): HeadingStyle => {
    const measuredAbove = typical(above.get(heading.level) ?? []);
    const measuredBelow = typical(below.get(heading.level) ?? []);
    return {
      ...heading,
      ...(measuredAbove !== undefined ? { above: measuredAbove } : {}),
      ...(measuredBelow !== undefined ? { below: measuredBelow } : {}),
    };
  });
  return {
    ...style,
    body: { ...body, ...(spacing !== undefined ? { spacing } : {}) },
    ...(headings ? { headings } : {}),
  };
}

/** Height of the picture a figure or an image starts with, 0 without one. */
function pictureOf(block: Block): number {
  const lead =
    block.type === "figure" && block.captionPosition !== "top"
      ? block.body[0]
      : block;
  return lead?.type === "image" ? (lead.height ?? 0) : 0;
}

/** What tells two blocks' distance from one another, where one is a figure. */
function pairOf(before: Block, after: Block): string | undefined {
  if (before.type !== "figure" && after.type !== "figure") return undefined;
  return [before, after]
    .map((block) =>
      block.type === "figure"
        ? `figure ${block.kind} ${block.captionPosition}`
        : block.type,
    )
    .join(" > ");
}

/**
 * Typst's usual distance between a figure and the block next to it, where
 * the two it set apart are on different pages: Word may set them on one.
 */
export function figureGapsOf(
  blocks: readonly Block[],
): (before: Block, after: Block) => number | undefined {
  const gaps = new Map<string, number[]>();
  blocks.forEach((block, index) => {
    const before = blocks[index - 1];
    const pair = before && pairOf(before, block);
    if (pair === undefined || block.gapBefore === undefined) return;
    gaps.set(pair, [
      ...(gaps.get(pair) ?? []),
      block.gapBefore - pictureOf(block),
    ]);
  });
  return (before, after) => {
    const pair = pairOf(before, after);
    const usual =
      pair === undefined ? undefined : typical(gaps.get(pair) ?? []);
    return usual === undefined ? undefined : usual + pictureOf(after);
  };
}

/** A heading's own settings over those of its level. */
export function headingStyleOf(
  style: DocumentStyle | undefined,
  heading: Extract<Block, { type: "heading" }>,
): Partial<HeadingStyle> {
  const level = style?.headings?.find((item) => item.level === heading.level);
  return { ...level, ...heading.style };
}

/**
 * Space Word puts after a block written with `style`: a body paragraph's
 * and a heading's come from their styles, other blocks have none.
 */
export function afterOf(
  style: DocumentStyle | undefined,
  block: Block | undefined,
): number {
  if (block?.type === "paragraph") return bodyAfter(style?.body);
  if (block?.type === "heading") return headingStyleOf(style, block).below ?? 0;
  return 0;
}

/** Space Word puts before a block written with `style`, from its style. */
export function styleBeforeOf(
  style: DocumentStyle | undefined,
  block: Block,
): number {
  if (block.type !== "heading") return 0;
  const above = headingStyleOf(style, block).above;
  return above === undefined ? 0 : Math.max(above - bodyAfter(style?.body), 0);
}

function push(map: Map<number, number[]>, key: number, value: number) {
  map.set(key, [...(map.get(key) ?? []), value]);
}

/**
 * The value most of `values` share, to half a point: the median of the
 * largest group. Undefined when there are none.
 */
export function typical(values: readonly number[]): number | undefined {
  if (values.length === 0) return undefined;
  const groups = new Map<number, number[]>();
  for (const value of values) push(groups, Math.round(value * 2), value);
  const largest = [...groups.values()].sort(
    (a, b) => b.length - a.length || a[0]! - b[0]!,
  )[0]!;
  const sorted = [...largest].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)]!;
  return Math.max(Math.round(median * 100) / 100, 0);
}
