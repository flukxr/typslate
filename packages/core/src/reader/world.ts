/** How the reader reaches Typst: its client, and what a file is read with. */
import path from "node:path";
import {
  createTypst,
  defaultClient,
  type TypstClient,
} from "@flukxr/typst-api";
import type { ReadOptions } from "./raw.js";

export async function clientOf(options: ReadOptions): Promise<TypstClient> {
  const { executable, layoutExecutable } = options;
  return executable || layoutExecutable
    ? createTypst({
        ...(executable ? { executable } : {}),
        ...(layoutExecutable ? { layoutExecutable } : {}),
      })
    : defaultClient();
}

/** The file, its project and what Typst is given besides them. */
export function worldOf(inputPath: string, options: ReadOptions) {
  const sourcePath = path.resolve(inputPath);
  const root = path.resolve(options.root ?? path.dirname(sourcePath));
  return {
    sourcePath,
    root,
    world: {
      root,
      cwd: root,
      ...(options.inputs ? { inputs: options.inputs } : {}),
      ...(options.fontPaths ? { fontPaths: options.fontPaths } : {}),
      ...(options.packagePath ? { packagePath: options.packagePath } : {}),
      ...(options.packageCachePath
        ? { packageCachePath: options.packageCachePath }
        : {}),
      ...(options.signal ? { signal: options.signal } : {}),
    },
  };
}
