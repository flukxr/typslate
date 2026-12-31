import type { Journal } from "../diagnostics.js";
import type { IrDocument } from "../ir/types.js";

export interface TransformContext {
  /** Where to note what the author should know of. */
  readonly journal?: Journal;
}

/**
 * A pass over the IR. Transforms run in order between the reader and the
 * writer, so every writer benefits from them (numbering, normative checks,
 * profile rules, ...).
 */
export type Transform = (
  document: IrDocument,
  context: TransformContext,
) => IrDocument | Promise<IrDocument>;

/**
 * A named style to write documents in, such as the rules of a university,
 * in place of the look Typst gave them.
 */
export interface Profile {
  /** Name used on the command line, e.g. `vkr`. */
  readonly name: string;
  /** What the style is, in a few words. */
  readonly description: string;
  readonly transforms: readonly Transform[];
}

export async function applyTransforms(
  document: IrDocument,
  transforms: readonly Transform[],
  context: TransformContext = {},
): Promise<IrDocument> {
  let current = document;
  for (const transform of transforms)
    current = await transform(current, context);
  return current;
}
