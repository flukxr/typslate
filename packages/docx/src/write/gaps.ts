/** Space between blocks, as far apart as Typst set them. */
import type { Block, Table } from "@typslate/core";
import { pitchOf, raisedBy, twips, WORD_BASELINE } from "../style.js";
import { afterOf, headingStyleOf, styleBeforeOf } from "../measured.js";
import { isTall, lineOf } from "./line-height.js";
import { DocxState } from "./state.js";

/**
 * Space before `block`, in twips, where Typst set it apart from `previous`
 * by more or less than Word's styles would: the measured gap, less the
 * pitch of the block's first line and the space after `previous`.
 * Undefined where the styles already give it, to a point.
 */
export function beforeOf(
  state: DocxState,
  block: Block,
  previous: Block | undefined,
  shortfall = 0,
) {
  const needed = neededBefore(state, block, previous);
  if (needed === undefined) return undefined;
  const plain = state.inCell || state.inList;
  const styled = plain ? 0 : styleBeforeOf(state.style, block);
  // Space the block after it needs and cannot have comes off this one:
  // the two are kept together
  const given = needed - shortfall;
  return Math.abs(given - styled) <= 1 && shortfall === 0
    ? undefined
    : twips(Math.max(given, 0));
}

/**
 * Space before `block`, in points, that sets it as far from `previous` as
 * Typst did: the measured gap, less what Word's lines and the space after
 * `previous` give. Word sets the baseline of a line at an exact pitch
 * four fifths of the way down it, so the gap holds the last fifth of the
 * line before and four fifths of the block's first. May be below zero.
 */
function neededBefore(
  state: DocxState,
  block: Block,
  previous: Block | undefined,
): number | undefined {
  const gap =
    block.gapBefore ??
    (block.fromTop === undefined && previous
      ? state.figureGap(previous, block)
      : undefined);
  if (gap === undefined && block.fromTop === undefined)
    return usualBefore(state, block, previous);
  const above = aboveBaselineOf(state, block);
  if (above === undefined) return undefined;
  // At the top of a page the text area starts higher than Typst's, by what
  // the page's margin gave up to the body's lines (`pageOf`)
  if (gap === undefined)
    return block.fromTop! + raisedBy(state.style?.body) - above;
  const last =
    (previous && lastPitchOf(state, previous)) ??
    firstPitchOf(state, block) ??
    pitchOf(state.style?.body, state.style?.body);
  if (last === undefined) return undefined;
  // Paragraphs in a cell and list items have no space of their own
  const plain = state.inCell || state.inList;
  const after = plain ? 0 : afterOf(state.style, previous);
  // A table's cells keep their inset as margins, inside the gap Typst set
  const margins =
    (block.type === "table" ? cellMarginsOf(state, block).top : 0) +
    (previous?.type === "table" ? cellMarginsOf(state, previous).bottom : 0);
  const lines = last * (1 - WORD_BASELINE) + above;
  return gap - lines - after - margins;
}

/** What Typst sets apart from the text around it as far as its paragraphs. */
const APART = new Set(["image", "figure", "table", "code-block"]);

/** What else may stand next to it without space of its own. */
const TEXT = new Set(["paragraph", "list"]);

/**
 * Space before a block Typst's layout did not tell the place of, in points:
 * between a picture, table or listing and what is next to it, that of
 * paragraphs, less what the lines of text around it leave.
 */
function usualBefore(
  state: DocxState,
  block: Block,
  previous: Block | undefined,
): number | undefined {
  const body = state.style?.body;
  const pitch = pitchOf(body, body);
  const known = [previous?.type ?? "", block.type];
  if (
    !previous ||
    pitch === undefined ||
    body?.spacing === undefined ||
    state.inCell ||
    state.inList ||
    state.inFigure ||
    !known.some((type) => APART.has(type)) ||
    !known.every((type) => APART.has(type) || TEXT.has(type))
  )
    return undefined;
  const above = isText(block, "first")
    ? Math.max(pitch * WORD_BASELINE - (body.lineHeight ?? 0), 0)
    : 0;
  const below = isText(previous, "last") ? pitch * (1 - WORD_BASELINE) : 0;
  return body.spacing - above - below - afterOf(state.style, previous);
}

/** Whether a block starts, or ends, in text rather than a picture or table. */
function isText(block: Block, side: "first" | "last"): boolean {
  if (block.type !== "figure")
    return block.type !== "image" && block.type !== "table";
  const captioned = block.captionPosition === "top" ? "first" : "last";
  if (block.caption && captioned === side) return true;
  const inner = side === "first" ? block.body[0] : block.body.at(-1);
  return inner !== undefined && isText(inner, side);
}

/**
 * How far below the top of a block's first line Word sets its baseline,
 * in points: four fifths of a line at an exact pitch, the whole height of
 * a picture, which stands on the baseline.
 */
function aboveBaselineOf(state: DocxState, block: Block): number | undefined {
  const picture =
    block.type === "image"
      ? block
      : block.type === "figure" &&
          block.captionPosition !== "top" &&
          block.body[0]?.type === "image"
        ? block.body[0]
        : undefined;
  if (picture) return picture.height;
  const pitch = firstPitchOf(state, block);
  return pitch === undefined ? undefined : pitch * WORD_BASELINE;
}

/**
 * How much closer than Word can set them Typst set `next` to a heading
 * of one line, `block`: space the heading's own space before gives up.
 */
export function shortfallAfter(
  state: DocxState,
  block: Block,
  next: Block | undefined,
): number {
  if (
    block.type !== "heading" ||
    !next ||
    headingLine(state, block) === undefined
  )
    return 0;
  const needed = neededBefore(state, next, block);
  return needed !== undefined && needed < 0 ? -needed : 0;
}

/**
 * Space after a heading, in twips, where Typst set `next` closer to it
 * than its style does and the heading's own line gives up nothing.
 */
export function afterBefore(
  state: DocxState,
  block: Block,
  next: Block | undefined,
): number | undefined {
  if (
    block.type !== "heading" ||
    !next ||
    next.gapBefore === undefined ||
    headingLine(state, block) !== undefined
  )
    return undefined;
  const needed = neededBefore(state, next, block);
  if (needed === undefined || needed > -1) return undefined;
  return twips(Math.max(afterOf(state.style, block) + needed, 0));
}

/**
 * How far below its line to set the text of a heading that gave up space
 * before it to the block after it, in points: as far as it moved up, so
 * that its text stays where Typst set it.
 */
export function loweredBy(
  state: DocxState,
  block: Block,
  previous: Block | undefined,
  shortfall: number,
): number {
  if (shortfall <= 0) return 0;
  const needed = neededBefore(state, block, previous);
  if (needed === undefined) return 0;
  return Math.max(needed, 0) - Math.max(needed - shortfall, 0);
}

/** Exact pitch of a block's first line in Word, in points. */
function firstPitchOf(state: DocxState, block: Block): number | undefined {
  const body = state.style?.body;
  switch (block.type) {
    case "heading":
      return (
        headingLine(state, block) ??
        headingPitch(state, block) ??
        pitchOf(headingStyleOf(state.style, block), body)
      );
    case "code-block":
      return block.pitch ?? pitchOf(body, body);
    case "figure": {
      // Where the figure starts with text, it is placed by that
      const body = state.style?.body;
      if (block.captionPosition === "top" && !state.style?.captions)
        if (block.captionPitch !== undefined) return block.captionPitch;
      if (block.captionPosition === "top")
        return block.caption && !lineOf(state, block.caption)
          ? pitchOf(body, body)
          : undefined;
      const lead = block.body[0];
      return lead?.type === "code-block" || lead?.type === "paragraph"
        ? firstPitchOf(state, lead)
        : undefined;
    }
    case "table": {
      // A table's text starts with the first block of its first cell
      const lead = block.rows[0]?.[0]?.content[0];
      return (lead && ownPitch(state, lead)) ?? pitchOf(body, body);
    }
    default:
      return ownPitch(state, block) ?? pitchOf(body, body);
  }
}

/** Exact pitch of a block's last line in Word, where it is known. */
function lastPitchOf(state: DocxState, block: Block): number | undefined {
  const body = state.style?.body;
  switch (block.type) {
    case "heading":
      return (
        headingLine(state, block) ??
        headingPitch(state, block) ??
        pitchOf(headingStyleOf(state.style, block), body)
      );
    case "code-block":
      return block.pitch ?? pitchOf(body, body);
    case "paragraph":
      return ownPitch(state, block) ?? pitchOf(body, body);
    default:
      return undefined;
  }
}

/**
 * Exact pitch of a heading on several lines, where Typst set them closer
 * or further apart than its level's style tells.
 */
export function headingPitch(
  state: DocxState,
  block: Extract<Block, { type: "heading" }>,
): number | undefined {
  if (block.pitch === undefined) return undefined;
  const style = headingStyleOf(state.style, block);
  if (style.lineSpacing !== undefined) return undefined;
  return isTall(block.content, style.size) ? undefined : block.pitch;
}

/**
 * Exact pitch of a heading Typst set on one line, below text on its page:
 * as low as its type allows, so that it can stand as close to the text
 * around it as Typst set it. Undefined for other headings, which keep the
 * pitch of their level.
 */
export function headingLine(
  state: DocxState,
  block: Extract<Block, { type: "heading" }>,
): number | undefined {
  if (block.lines !== 1 || block.gapBefore === undefined) return undefined;
  const style = headingStyleOf(state.style, block);
  if (style.startsPage || style.size === undefined) return undefined;
  if (isTall(block.content, style.size)) return undefined;
  const pitch = pitchOf(style, state.style?.body);
  if (pitch === undefined) return undefined;
  // Room above the baseline for the type's ascenders and accents
  return Math.min(pitch, style.size * 1.2);
}

/**
 * The pitch of a paragraph whose lines Typst set closer or further apart
 * than the body's, as a template's `set par(leading: ..)` or smaller type
 * on a title page does. Undefined where the body's applies or the
 * paragraph holds taller content, which sets its own lines.
 */
/**
 * Top and bottom margins of a table's cells, in points. Typst sets a cell's
 * lines from the top of its first to the baseline of its last, its
 * leading only between them; a line Word sets at an exact pitch holds the
 * leading too. The margins give up half of it on each side, so a row is
 * as tall as Typst set it, however many lines it holds.
 */
export function cellMarginsOf(
  state: DocxState,
  table: Table,
): { top: number; bottom: number } {
  const body = state.style?.body;
  const lead = table.rows[0]?.[0]?.content[0];
  const own = lead?.type === "paragraph" ? lead.leading : undefined;
  const exact =
    (lead && ownPitch(state, lead)) ?? pitchOf(body, body) ?? undefined;
  const leading = exact === undefined ? 0 : (own ?? body?.leading ?? 0);
  return {
    top: Math.max((table.inset?.top ?? 0) - leading / 2, 0),
    bottom: Math.max((table.inset?.bottom ?? 0) - leading / 2, 0),
  };
}

export function ownPitch(state: DocxState, block: Block): number | undefined {
  if (block.type !== "paragraph" || block.pitch === undefined) return;
  const body = pitchOf(state.style?.body, state.style?.body);
  if (body === undefined || Math.abs(block.pitch - body) <= 0.5) return;
  if (lineOf(state, block.content)) return;
  return block.pitch;
}
