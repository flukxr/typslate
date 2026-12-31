import type { Journal } from "../diagnostics.js";
import type { IrDocument } from "../ir/types.js";

export interface WriteContext {
  /** Directory that relative image paths are resolved against. */
  readonly baseDir: string;
  /** Where to note what the writer could not carry over. */
  readonly journal?: Journal;
}

/** Turns the IR into one output format. */
export interface Writer {
  /** Format name used on the command line, e.g. `docx`. */
  readonly name: string;
  /** Default file extension without the dot. */
  readonly extension: string;
  write(document: IrDocument, context: WriteContext): Promise<Uint8Array>;
}
