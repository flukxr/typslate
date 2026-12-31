/**
 * The layout adapter the tests read with: the installed one, another named by
 * TYPSLATE_TEST_LAYOUT_ADAPTER, or none when that is "none". The tests of the
 * layout alone are skipped without it.
 */
import { createRequire } from "node:module";

const named = process.env.TYPSLATE_TEST_LAYOUT_ADAPTER;

export const LAYOUT_ADAPTER =
  named === "none"
    ? undefined
    : named || createRequire(import.meta.url)("@flukxr/typscope").adapterPath;

export const adapterOptions = LAYOUT_ADAPTER
  ? { layoutExecutable: LAYOUT_ADAPTER }
  : { layout: false };

export const needsAdapter = LAYOUT_ADAPTER ? false : "needs a layout adapter";
