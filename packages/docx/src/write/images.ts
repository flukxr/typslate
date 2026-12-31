/** Pictures. */
import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  AlignmentType,
  ImageRun,
  Paragraph,
  TextRun,
  type ParagraphChild,
} from "docx";
import type { Image } from "@typslate/core";
import { alignmentOf, contentLineOf } from "../style.js";
import { DocxState } from "./state.js";

/** The largest a picture is, in points, when the page size is not known. */
const LARGEST = { width: 450, height: 680 };

/** How Typst shows a picture that comes from no file. */
const GIVEN_AS_BYTES = /^bytes\(\d+\)$/;

export async function imageParagraph(
  state: DocxState,
  image: Image,
  label?: string,
  before?: number,
): Promise<Paragraph> {
  return new Paragraph({
    alignment: alignmentOf(image.align) ?? AlignmentType.CENTER,
    ...(state.keptWithCaption ? { keepNext: true } : {}),
    // A picture is taller than a line of text
    spacing: {
      ...contentLineOf(state.style?.body),
      ...(before === undefined ? {} : { before }),
    },
    children: state.marked(label, [await writeImage(state, image)]),
  });
}

async function writeImage(
  state: DocxState,
  { source, file = source, alt, ...given }: Image,
): Promise<ParagraphChild> {
  try {
    if (GIVEN_AS_BYTES.test(source)) throw new Error("given as bytes");
    const data = await readFile(path.resolve(state.context.baseDir, file));
    const info = imageInfo(data);
    if (!info) throw new Error("unsupported image format");
    const { width, height } = sizeOf(info, given, {
      width: state.pageWidth ?? LARGEST.width,
      height: state.pageHeight ?? LARGEST.height,
    });
    return new ImageRun({
      type: info.type,
      data,
      transformation: placedAs(info, pixels(width), pixels(height)),
      ...(alt ? { altText: { name: alt, description: alt, title: alt } } : {}),
    });
  } catch (error) {
    // The message of a file that cannot be read holds its whole path
    const { code, message } = error as NodeJS.ErrnoException;
    const reason = code === undefined ? message : `cannot be read, ${code}`;
    const note = GIVEN_AS_BYTES.test(source) ? reason : `${source}: ${reason}`;
    state.context.journal?.lost(
      "image",
      "a picture could not be embedded: a note in italics stands in for it",
      { element: "image", sample: note },
    );
    return new TextRun({
      text: GIVEN_AS_BYTES.test(source)
        ? `[image: ${note}]`
        : `[image ${note}]`,
      italics: true,
    });
  }
}

/** Points in pixels at 96 per inch. */
const pixels = (points: number) => Math.round((points * 96) / 72);

/** How a picture is turned, in degrees to the right once it is mirrored. */
interface Turn {
  readonly rotation?: number;
  readonly flip?: { readonly horizontal?: true; readonly vertical?: true };
}

/** What a camera notes of how the picture it saved is to be shown. */
const TURNS: readonly Turn[] = [
  {},
  {},
  { flip: { horizontal: true } },
  { rotation: 180 },
  { flip: { vertical: true } },
  { flip: { horizontal: true }, rotation: 270 },
  { rotation: 90 },
  { flip: { horizontal: true }, rotation: 90 },
  { rotation: 270 },
];

/** The size of a picture before Word turns it as Typst does. */
function placedAs({ turn }: ImageInfo, width: number, height: number) {
  return isOnSide(turn)
    ? { width: height, height: width, ...turn }
    : { width, height, ...turn };
}

const isOnSide = (turn: Turn | undefined): boolean =>
  turn?.rotation === 90 || turn?.rotation === 270;

/**
 * The size of a picture in points: as Typst laid it out, or one side as the
 * document gives it and the other in proportion, or else its own size, as
 * far as the page is wide and high.
 */
function sizeOf(
  info: ImageInfo,
  { width, height, fit }: Omit<Image, "type" | "source">,
  most: { readonly width: number; readonly height: number },
): { width: number; height: number } {
  const scaled = (scale: number) => ({
    width: info.width * scale,
    height: info.height * scale,
  });
  if (fit && width !== undefined && height !== undefined)
    return scaled(Math.min(width / info.width, height / info.height));
  if (width !== undefined)
    return { width, height: height ?? (width * info.height) / info.width };
  if (height !== undefined)
    return { width: (height * info.width) / info.height, height };
  const points = 72 / (info.perInch ?? PER_INCH);
  return scaled(
    Math.min(points, most.width / info.width, most.height / info.height),
  );
}

interface ImageInfo {
  readonly type: "png" | "jpg";
  /** In pixels, as it is shown. */
  readonly width: number;
  readonly height: number;
  readonly turn?: Turn;
  /** Pixels per inch, where the file tells. */
  readonly perInch?: number;
}

/** Pixels per inch Typst takes a picture to have that does not tell. */
const PER_INCH = 72;

/** Size and resolution of PNG and JPEG images, read from their headers. */
export function imageInfo(data: Uint8Array): ImageInfo | undefined {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (data.length >= 24 && view.getUint32(0) === 0x89504e47) {
    return {
      type: "png",
      width: view.getUint32(16),
      height: view.getUint32(20),
      ...pngResolution(view),
    };
  }
  if (data.length >= 4 && view.getUint16(0) === 0xffd8) {
    let offset = 2;
    let resolution: { perInch?: number } = {};
    let turn: Turn = {};
    while (offset + 9 < data.length) {
      if (data[offset] !== 0xff) return undefined;
      // A marker may be filled up in front with more of the byte it starts with
      if (data[offset + 1] === 0xff) {
        offset++;
        continue;
      }
      const marker = data[offset + 1]!;
      const length = view.getUint16(offset + 2);
      const isFrame =
        marker >= 0xc0 &&
        marker <= 0xcf &&
        marker !== 0xc4 &&
        marker !== 0xc8 &&
        marker !== 0xcc;
      if (isFrame) {
        const across = view.getUint16(offset + 7);
        const down = view.getUint16(offset + 5);
        const onSide = isOnSide(turn);
        return {
          type: "jpg",
          width: onSide ? down : across,
          height: onSide ? across : down,
          ...resolution,
          turn,
        };
      }
      // The JFIF header: units, 1 for inches and 2 for centimetres
      if (marker === 0xe0 && offset + 14 < data.length)
        resolution = resolutionOf(
          view.getUint16(offset + 12),
          { 1: 1, 2: 2.54 }[view.getUint8(offset + 11)],
        );
      if (marker === 0xe1) {
        const exif = data.subarray(offset + 4, offset + 2 + length);
        turn = TURNS[orientationOf(exif) ?? 0] ?? turn;
      }
      offset += 2 + length;
    }
  }
  return undefined;
}

/** What the first directory of the Exif data of a JPEG says of its sides. */
function orientationOf(data: Uint8Array): number | undefined {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  // "Exif", then a TIFF header, whose first two letters tell the byte order
  if (data.length < 16 || view.getUint32(0) !== 0x45786966) return undefined;
  const least = view.getUint16(6) === 0x4949;
  const start = 6 + view.getUint32(10, least);
  if (start + 2 > data.length) return undefined;
  const count = view.getUint16(start, least);
  for (let entry = 0; entry < count; entry++) {
    const at = start + 2 + entry * 12;
    if (at + 12 > data.length) return undefined;
    if (view.getUint16(at, least) === 0x0112)
      return view.getUint16(at + 8, least);
  }
  return undefined;
}

/** The resolution in the `pHYs` chunk of a PNG, which is before its data. */
function pngResolution(view: DataView): { perInch?: number } {
  for (let offset = 8; offset + 21 <= view.byteLength;) {
    const name = view.getUint32(offset + 4);
    if (name === 0x49444154) break;
    // Its unit is 1 for metres
    if (name === 0x70485973)
      return resolutionOf(
        view.getUint32(offset + 8),
        view.getUint8(offset + 16) === 1 ? 0.0254 : undefined,
      );
    offset += 12 + view.getUint32(offset);
  }
  return {};
}

const resolutionOf = (
  count: number,
  perInch: number | undefined,
): { perInch?: number } =>
  perInch && count > 0 ? { perInch: count * perInch } : {};
