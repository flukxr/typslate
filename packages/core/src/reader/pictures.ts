import { mkdtemp, readFile, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { TypstError, type TypstClient } from "@flukxr/typst-api";
import type { RawNode } from "./raw.js";

/** Where a picture is, for a path as the document writes it. */
export interface Picture {
  /** Path from the document's folder, with forward slashes. */
  readonly file: string;
  /**
   * Whether files in several folders write the same path, each for a picture
   * of its own: the content tree does not tell which one an element is from.
   */
  readonly ambiguous?: true;
}

/** By the path as written; one that leads there from the document is left out. */
export type Pictures = ReadonlyMap<string, Picture>;

/**
 * Finds the pictures of the document. Typst takes a path from the file it is
 * written in, which evaluated content does not keep: the files Typst read
 * tell which folder leads to a picture.
 */
export async function picturesOf(
  client: TypstClient,
  /** The content tree, and the structure of the layout where there is one. */
  tree: unknown,
  sourcePath: string,
  world: { readonly root: string; readonly signal?: AbortSignal },
): Promise<Pictures> {
  const out = new Map<string, Picture>();
  const written = new Set<string>();
  collect(tree, written);
  if (written.size === 0) return out;

  const folder = path.dirname(sourcePath);
  const add = (source: string, file: string, ambiguous: boolean) => {
    if (!ambiguous && samePath(path.resolve(folder, source), file)) return;
    out.set(source, {
      file: path.relative(folder, file).split(path.sep).join("/"),
      ...(ambiguous ? { ambiguous: true } : {}),
    });
  };

  const unknown: string[] = [];
  for (const source of written) {
    // A `path` value is already resolved from the root of the project
    const resolved = /^path\("(\/.*)"\)$/.exec(source)?.[1];
    if (resolved !== undefined)
      add(source, path.join(world.root, JSON.parse(`"${resolved}"`)), false);
    else unknown.push(source);
  }
  if (unknown.length === 0) return out;
  // With no other file read, each path is the document's own
  if (!/\b(?:include|import)\b/.test(await readFile(sourcePath, "utf8"))) {
    for (const source of unknown)
      if (source.startsWith("/"))
        add(source, path.join(world.root, source), false);
    return out;
  }

  const read = await filesRead(client, sourcePath, world);
  if (!read) return out;
  const known = new Set(read.map(pathKey));
  const sources = read.filter((file) => file.toLowerCase().endsWith(".typ"));
  // A path from the root is from a package's own in the package
  const roots = [
    world.root,
    ...read
      .filter((file) => path.basename(file) === "typst.toml")
      .map((file) => path.dirname(file)),
  ];
  for (const source of unknown) {
    const candidates = source.startsWith("/")
      ? roots.map((root) => ({ file: path.join(root, source) }))
      : sources.map((from) => ({
          file: path.resolve(path.dirname(from), source),
          from,
        }));
    let found = distinct(
      candidates.filter(({ file }) => known.has(pathKey(file))),
    );
    if (found.length > 1) {
      // Only a file that writes the path can have led to it
      const writing: typeof candidates = [];
      for (const candidate of candidates)
        if (
          "from" in candidate &&
          known.has(pathKey(candidate.file)) &&
          (await readFile(candidate.from as string, "utf8")).includes(source)
        )
          writing.push(candidate);
      if (writing.length > 0) found = distinct(writing);
    }
    if (found[0] !== undefined) add(source, found[0], found.length > 1);
  }
  return out;
}

/** The paths of the pictures in the tree, as written. */
function collect(value: unknown, into: Set<string>): void {
  if (Array.isArray(value)) {
    for (const item of value) collect(item, into);
    return;
  }
  if (typeof value !== "object" || value === null) return;
  const { kind, fields } = value as Partial<RawNode>;
  if (kind === "image" && typeof fields?.source === "string")
    into.add(fields.source);
  for (const item of Object.values(value)) collect(item, into);
}

/**
 * Absolute paths of the files Typst reads for the document, pictures and
 * packages included. Undefined when this Typst release does not list them.
 */
async function filesRead(
  client: TypstClient,
  sourcePath: string,
  world: { readonly root: string; readonly signal?: AbortSignal },
): Promise<string[] | undefined> {
  // Typst lists them only as it writes a document
  const dir = await mkdtemp(path.join(tmpdir(), "typslate-"));
  try {
    const result = await client.compile({
      ...world,
      input: { kind: "file", path: sourcePath },
      output: { kind: "file", path: path.join(dir, "document.pdf") },
      format: "pdf",
      noPdfTags: true,
      depsPath: "-",
      depsFormat: "json",
    });
    const list = JSON.parse(result.dependencies?.data.toString("utf8") ?? "{}");
    if (!Array.isArray(list.inputs)) return undefined;
    // Typst follows the links and the short names in the path of the project
    const target = await realpath(world.root);
    return (list.inputs as string[]).map((name) => {
      // Windows paths come in their extended form
      const file = path.resolve(
        world.root,
        name.replace(/^\\\\\?\\(?!UNC\\)/, ""),
      );
      const inside = path.relative(target, file);
      return inside.startsWith("..") || path.isAbsolute(inside)
        ? file
        : path.join(world.root, inside);
    });
  } catch (error) {
    if (error instanceof TypstError && !world.signal?.aborted) return undefined;
    throw error;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const pathKey = (file: string) =>
  process.platform === "win32" ? file.toLowerCase() : file;
const samePath = (a: string, b: string) => pathKey(a) === pathKey(b);

function distinct(candidates: readonly { readonly file: string }[]): string[] {
  return [
    ...new Map(candidates.map(({ file }) => [pathKey(file), file])).values(),
  ];
}
