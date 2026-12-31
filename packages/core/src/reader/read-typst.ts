import path from "node:path";
import {
  source,
  TypstLayoutError,
  TypstLayoutUnavailableError,
  type TypstClient,
} from "@flukxr/typst-api";
import { pagedLayout } from "./paged.js";
import type { PagedLayout } from "./paged/tree.js";
import { picturesOf } from "./pictures.js";
import { laidOutTexts } from "./printed/laid-out-texts.js";
import type {
  PrintedText,
  Probe,
  RawDocument,
  RawNode,
  ReadOptions,
} from "./raw.js";
import {
  DOC_LABEL,
  LAYOUT_PROBES,
  NUMBERS_PROBE,
  OTHER_PROBES,
  PROBE_HEAD,
  PROBES,
  READ_EXPRESSION,
} from "./typst-code.js";
import { clientOf, worldOf } from "./world.js";

/** Root-relative path in Typst's notation ("/chapters/main.typ"). */
function typstRootPath(root: string, file: string): string {
  const relative = path.relative(root, file);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error(`Input ${file} is outside the project root ${root}`);
  }
  return "/" + relative.split(path.sep).join("/");
}

/**
 * Evaluates a Typst file and returns its content tree.
 *
 * The user's file is never copied or rewritten: a wrapper passed on stdin
 * includes it by path, so relative imports keep working and diagnostics point
 * at the user's own file and line.
 */
export async function readTypst(
  inputPath: string,
  options: ReadOptions = {},
): Promise<RawDocument> {
  const { sourcePath, root, world } = worldOf(inputPath, options);
  const include = `#let doc = include ${JSON.stringify(typstRootPath(root, sourcePath))}\n#doc <${DOC_LABEL}>\n${NUMBERS_PROBE}`;

  const client = await clientOf(options);
  // With an adapter, the layout reports the text and its lines, what
  // references, citations, captions and bibliographies printed and the markers of enums: the probes
  // that record them are left out
  const adapted = options.layout !== false && (await hasAdapter(client));
  const evaluate = (probes: string) =>
    client
      .eval<{
        root: RawNode;
        probes: Probe[];
        texts: PrintedText[];
      }>(READ_EXPRESSION, {
        input: source(probes + include),
        format: "json",
        ...world,
      })
      .then((result) => {
        const value = result.value;
        if (!value || typeof value.root?.kind !== "string")
          throw new Error("Typst returned no document tree");
        return { value, version: result.compilerVersion };
      });
  const layout = adapted
    ? layoutOf(client, sourcePath, world)
    : Promise.resolve(undefined);
  const evaluated = await evaluate(
    adapted ? PROBE_HEAD + OTHER_PROBES + LAYOUT_PROBES : PROBES,
  ).catch(async (error: unknown) => {
    await layout;
    throw error;
  });
  const laid = await layout;
  // The adapter could not lay the document out after all: the text comes
  // from the probes
  const { value, version } =
    adapted && !laid ? await evaluate(PROBES) : evaluated;
  const texts = Array.isArray(value.texts) ? value.texts : [];
  const pictures = await picturesOf(
    client,
    [value.root, laid?.root],
    sourcePath,
    world,
  );
  return {
    root: value.root,
    probes: [
      ...(Array.isArray(value.probes) ? value.probes : []),
      ...(laid ? laid.probes : []),
    ],
    texts: laid ? laidOutTexts(laid.texts, texts) : texts,
    ...(laid ? { textsLaidOut: true } : {}),
    typstVersion: version,
    sourcePath,
    ...(pictures.size > 0 ? { pictures } : {}),
    ...(laid ? { layout: laid } : {}),
  };
}

/** Whether the client has a layout adapter for its Typst release. */
async function hasAdapter(client: TypstClient): Promise<boolean> {
  try {
    await client.layoutAdapter();
    return true;
  } catch (error) {
    if (error instanceof TypstLayoutUnavailableError) return false;
    throw error;
  }
}

/**
 * The document as Typst laid it out. Undefined when there is no layout
 * adapter for the Typst release in use, or the document does not compile:
 * evaluation reports that error itself.
 */
async function layoutOf(
  client: TypstClient,
  sourcePath: string,
  world: Parameters<TypstClient["layout"]>[1],
): Promise<PagedLayout | undefined> {
  try {
    const result = await client.layout(
      { kind: "file", path: sourcePath },
      world,
    );
    return pagedLayout(result.layout);
  } catch (error) {
    if (
      error instanceof TypstLayoutUnavailableError ||
      error instanceof TypstLayoutError
    )
      return undefined;
    throw error;
  }
}
