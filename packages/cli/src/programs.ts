/** The programs the command is installed with. */
import { createRequire } from "node:module";

const load = createRequire(import.meta.url);

/**
 * Typst and the layout adapter, as far as they are there for this platform.
 * They are looked for from here: a package manager that keeps packages apart
 * lets only the command that depends on them find them.
 */
export function installedPrograms(): {
  readonly executable?: string;
  readonly layoutExecutable?: string;
} {
  const executable = pathIn("@flukxr/typst-cli", "typstPath");
  const layoutExecutable = pathIn("@flukxr/typscope", "adapterPath");
  return {
    ...(executable ? { executable } : {}),
    ...(layoutExecutable ? { layoutExecutable } : {}),
  };
}

function pathIn(name: string, key: string): string | undefined {
  try {
    const value = (load(name) as Record<string, unknown>)[key];
    return typeof value === "string" ? value : undefined;
  } catch {
    // Not built for this platform, or left out
    return undefined;
  }
}
