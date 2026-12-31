/** Reading and converting with the layout adapter, where one is given. */
import { fileURLToPath } from "node:url";
import {
  convert as convertWith,
  readDocument as readWith,
} from "@typslate/core";
import { adapterOptions } from "./layout-adapter.mjs";

export { LAYOUT_ADAPTER, needsAdapter } from "./layout-adapter.mjs";

const adapted = (options) => ({ ...adapterOptions, ...options });

export const convert = (input, options) => convertWith(input, adapted(options));

export const readDocument = (input, options) =>
  readWith(input, adapted(options));

export const CLI = fileURLToPath(
  new URL("../packages/cli/dist/cli.js", import.meta.url),
);
