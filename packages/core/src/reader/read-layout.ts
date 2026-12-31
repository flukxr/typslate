/** The document's pages as Typst printed them, with the fonts it used. */
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { TypstLayout } from "@flukxr/typst-api";
import type { ReadOptions } from "./raw.js";
import { clientOf, worldOf } from "./world.js";

/** A font the text is set in. */
export interface LayoutFont {
  readonly family: string;
  /** 100–900. */
  readonly weight: number;
  readonly style: string;
  /** The font's file as Typst read it. */
  readonly data: Uint8Array;
  /** Its place in the file, for a collection of fonts. */
  readonly index: number;
}

export interface DocumentLayout {
  readonly pages: TypstLayout["pages"];
  /** Undefined when the layout adapter is too old to report them. */
  readonly fonts?: readonly LayoutFont[];
}

/** Where the adapter is told to write the fonts. */
const FONTS_VARIABLE = "TYPSCOPE_FONTS_DIR";

/**
 * Lays a Typst file out through the layout adapter. Fails with typst-api's
 * `TypstLayoutUnavailableError` when there is none for the Typst release in
 * use.
 */
export async function readLayout(
  inputPath: string,
  options: Omit<ReadOptions, "layout"> = {},
): Promise<DocumentLayout> {
  const client = await clientOf(options);
  const { sourcePath, world } = worldOf(inputPath, options);
  const directory = await mkdtemp(path.join(tmpdir(), "typslate-fonts-"));
  try {
    const { layout } = await client.layout(
      { kind: "file", path: sourcePath },
      { ...world, env: { [FONTS_VARIABLE]: directory } },
    );
    const listed = listedFonts(layout);
    if (!listed) return { pages: layout.pages };
    return {
      pages: layout.pages,
      fonts: await Promise.all(
        listed.map(async ({ file, ...font }) => ({
          ...font,
          data: await readFile(path.join(directory, path.basename(file))),
        })),
      ),
    };
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

/** The fonts the adapter wrote, which typst-api passes on unread. */
function listedFonts(layout: TypstLayout) {
  const { fonts } = layout as { fonts?: unknown };
  if (!Array.isArray(fonts)) return undefined;
  return fonts as (Omit<LayoutFont, "data"> & { file: string })[];
}
