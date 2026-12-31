import path from "node:path";
import { isLoss, Journal, UnsupportedContentError } from "./diagnostics.js";
import type { IrDocument } from "./ir/types.js";
import { readTypst } from "./reader/read-typst.js";
import type { ReadOptions } from "./reader/raw.js";
import { toIr } from "./reader/to-ir.js";
import { applyTransforms, type Transform } from "./transforms/types.js";
import type { Writer } from "./writers/types.js";

export interface DocumentOptions extends ReadOptions {
  /** Where to note what could not be carried over. */
  readonly journal?: Journal;
}

export interface ConvertOptions extends DocumentOptions {
  readonly writer: Writer;
  readonly transforms?: readonly Transform[];
  /**
   * Fails with an `UnsupportedContentError` when anything could not be
   * carried over, lost or approximated, instead of returning the output.
   */
  readonly strict?: boolean;
}

/** Reads a Typst file into the IR, runs no transforms. */
export async function readDocument(
  inputPath: string,
  options: DocumentOptions = {},
): Promise<IrDocument> {
  const { journal, ...readOptions } = options;
  return toIr(await readTypst(inputPath, readOptions), journal);
}

/** Typst file → IR → transforms → output bytes. */
export async function convert(
  inputPath: string,
  options: ConvertOptions,
): Promise<Uint8Array> {
  const { writer, transforms = [], strict = false, ...readOptions } = options;
  const journal = readOptions.journal ?? (strict ? new Journal() : undefined);
  const document = await applyTransforms(
    await readDocument(inputPath, {
      ...readOptions,
      ...(journal ? { journal } : {}),
    }),
    transforms,
    journal ? { journal } : {},
  );
  const output = await writer.write(document, {
    baseDir: path.dirname(path.resolve(inputPath)),
    ...(journal ? { journal } : {}),
  });
  const losses = journal?.diagnostics.filter(isLoss) ?? [];
  if (strict && losses.length > 0)
    throw new UnsupportedContentError(losses, output);
  return output;
}
