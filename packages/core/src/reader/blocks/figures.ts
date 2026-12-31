/** Figures and pictures. */
import type { Alignment, Block, Image } from "../../ir/types.js";
import type { RawNode } from "../raw.js";
import { inlinesOf } from "../inlines/inlines.js";
import { GAP, normalizeInlines, inlinesText } from "../inlines/normalize.js";
import {
  field,
  figureKindOf,
  firstOf,
  labelName,
  stringField,
  wholeText,
} from "../nodes.js";
import { keyOf } from "../heading-layout.js";
import { lengthOf } from "../layout.js";
import type { LaidOutImage, ReadState } from "../state.js";
import { blocksOf } from "./blocks.js";
import { textWidthOf } from "./containers.js";
import { drawnCaption, withPrintedLabel } from "./figure-labels.js";
import { pictureLine } from "./lines.js";
import { pageAt } from "./pages.js";
import { BlockStream } from "./stream.js";

/** A figure with its caption. */
export function readFigure(out: BlockStream, node: RawNode): void {
  const { state } = out;
  const captionNode = field(node, "caption");
  const label = labelName(node.label);
  const figureKind = figureKindOf(node);
  // Before the figures in its body, as Typst counts them
  const laidOut = state.figures.take((item) => item.kind === figureKind);
  const outer = state.inFigure;
  state.inFigure = true;
  const read = blocksOf(state, field(node, "body"));
  state.inFigure = outer;
  const captionBody =
    captionNode && (field(captionNode, "body") ?? captionNode);
  const written =
    captionBody && normalizeInlines(inlinesOf(state, captionBody));
  const drawn = firstOf(captionBody, new Set(["context"])) !== undefined;
  const found =
    written &&
    state.captions.take({
      kind: figureKind,
      key: keyOf(wholeText(captionBody)),
      body: written,
      drawn,
      number: laidOut?.number,
    });
  const printed = found?.printed;
  const own =
    found?.prefix === undefined && laidOut?.numbered
      ? drawnCaption(state, node, captionBody, laidOut.number)
      : undefined;
  const captionPrefix = found?.prefix ?? own?.prefix;
  const captioned = found?.body ?? written;
  const caption =
    captioned && own?.closing
      ? normalizeInlines([...captioned, { type: "text", text: own.closing }])
      : captioned;
  const captionPosition =
    printed?.position ?? (own?.above ? ("top" as const) : undefined);
  const page = laidOut?.page;
  if (caption && captionPrefix === undefined && laidOut?.numbered)
    state.journal?.approximated(
      "caption-number",
      "what is printed in front of a caption, such as its number, was not " +
        "found, as when a show rule draws the caption itself: it is left out",
      {
        element: "figure",
        sample: inlinesText(caption, "gaps").replaceAll(GAP, "…"),
      },
    );
  if (
    drawn &&
    caption &&
    !captionPrefix &&
    inlinesText(caption, "marked").trim() === ""
  )
    state.journal?.lost(
      "caption",
      "what a context block prints as the caption was not found",
      { element: "figure" },
    );
  const body = captionNode
    ? read
    : withPrintedLabel(state, node, laidOut?.number, read);
  // A picture may sit above the first text: only where it ends counts,
  // unless the figure starts with text, as a listing does
  const lead = body[0]?.type;
  const below = captionPosition !== "top";
  // A caption above is the first text
  const startsWithText = !below || lead === "paragraph";
  const startsLaidOut = below && (lead === "code-block" || lead === "image");
  const figure: Block = {
    type: "figure",
    body,
    ...(caption ? { caption } : {}),
    ...(captionPrefix ? { captionPrefix } : {}),
    ...(captionPosition ? { captionPosition } : {}),
    ...(printed?.align ? { captionAlign: printed.align } : {}),
    ...(printed?.pitch !== undefined ? { captionPitch: printed.pitch } : {}),
    ...(printed?.hyphenated === false && state.body?.hyphenate
      ? { captionHyphenate: false as const }
      : {}),
    ...(label ? { label } : {}),
    kind: figureKind,
    ...(page ? { page } : {}),
    ...(laidOut?.breakable ? { breakable: true as const } : {}),
  };
  out.add(
    figure,
    [node],
    startsWithText || startsLaidOut ? "whole" : "last-only",
  );
  // A listing starts where its code does, a picture on its baseline
  const extent = state.extents.get(figure);
  if (extent && startsLaidOut) {
    const first = state.extents.get(body[0]!)?.first;
    state.extents.set(
      figure,
      first ? { ...extent, first } : { last: extent.last },
    );
  }
}

/** A picture. */
export function readImage(out: BlockStream, node: RawNode): void {
  const { state, blocks } = out;
  const alt = stringField(node, "alt");
  const source = stringField(node, "source") ?? "";
  const laidOut = state.images.take((image) => image.source === source);
  const picture = state.pictures.get(source);
  if (picture?.ambiguous)
    state.journal?.approximated(
      "image",
      "files in different folders write the same path to a picture: the " +
        "first one found is used for all of them",
      { element: "image", sample: source },
    );
  const image: Block = {
    type: "image",
    source,
    ...(picture ? { file: picture.file } : {}),
    ...(alt ? { alt } : {}),
    ...(laidOut
      ? { width: laidOut.width, height: laidOut.height }
      : givenSize(state, node)),
    ...(state.inFigure ? {} : { align: alignIn(state, laidOut) }),
  };
  blocks.push(image);
  // Word sets a picture on the baseline of its line
  const line = laidOut?.at && pictureLine(state, laidOut.at, laidOut.height);
  if (line) state.extents.set(image, { first: line, last: line });
}

/**
 * Where a picture outside a figure stands: as the page tells, or else as the
 * content around it does.
 */
function alignIn(state: ReadState, laidOut?: LaidOutImage): Alignment {
  const page = laidOut?.at && pageAt(state, laidOut.at.page);
  if (page && laidOut?.x !== undefined && !state.inCell) {
    const { x, width } = laidOut;
    const left = x - page.margin.left - (state.inset ?? 0);
    const right =
      page.width - page.margin.right - (state.insetRight ?? 0) - x - width;
    if (left > 2 && Math.abs(left - right) < 1) return "center";
    if (left > 2 && Math.abs(right) < 1) return "end";
  }
  return state.align ?? "start";
}

/**
 * The size the document gives a picture. A share of the width is one of the
 * text's, where that is known; a height as a share is left out. The two
 * together are what the picture is fit into, or cropped to: then its height
 * is not told by them.
 */
function givenSize(
  state: ReadState,
  node: RawNode,
): Pick<Image, "width" | "height" | "fit"> {
  const width = lengthOf(node.fields.width);
  const height = lengthOf(node.fields.height);
  const around = width && width.ratio !== 0 ? textWidthOf(state) : 0;
  const across =
    width && around !== undefined
      ? positive(width.pt + width.ratio * around)
      : undefined;
  const down = height?.ratio === 0 ? positive(height.pt) : undefined;
  const fit = stringField(node, "fit") ?? "cover";
  const both = across !== undefined && down !== undefined;
  return {
    ...(across !== undefined ? { width: across } : {}),
    ...(down !== undefined && !(both && fit === "cover")
      ? { height: down }
      : {}),
    ...(both && fit === "contain" ? { fit } : {}),
  };
}

const positive = (length: number) => (length > 0 ? length : undefined);
