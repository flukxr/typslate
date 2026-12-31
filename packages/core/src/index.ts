export * from "./ir/types.js";
export { readTypst } from "./reader/read-typst.js";
export {
  readLayout,
  type DocumentLayout,
  type LayoutFont,
} from "./reader/read-layout.js";
export { PROBES, WALK_EXPRESSION } from "./reader/typst-code.js";
export type {
  RawDocument,
  Probe,
  PrintedText,
  RawNode,
  ReadOptions,
} from "./reader/raw.js";
export { toIr } from "./reader/to-ir.js";
export { plainText } from "./reader/nodes.js";
export {
  applyTransforms,
  type Profile,
  type Transform,
  type TransformContext,
} from "./transforms/types.js";
export type { Writer, WriteContext } from "./writers/types.js";
export { markdownWriter, renderMarkdown } from "./writers/markdown.js";
export {
  convert,
  readDocument,
  type ConvertOptions,
  type DocumentOptions,
} from "./pipeline.js";
export {
  isLoss,
  Journal,
  UnsupportedContentError,
  type Diagnostic,
  type DiagnosticDetails,
  type DiagnosticSeverity,
} from "./diagnostics.js";

// Re-exported so writers and the CLI see the same error classes as the reader.
export { TypstError, TypstLayoutUnavailableError } from "@flukxr/typst-api";
