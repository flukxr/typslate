import { markdownWriter, type Writer } from "@typslate/core";
import { docxWriter } from "@typslate/docx";

export const builtinWriters: readonly Writer[] = [docxWriter, markdownWriter];

export function findWriter(
  name: string,
  writers: readonly Writer[] = builtinWriters,
): Writer {
  const writer = writers.find(
    (candidate) => candidate.name === name || candidate.extension === name,
  );
  if (!writer) {
    const known = writers.map((candidate) => candidate.name).join(", ");
    throw new Error(`Unknown output format "${name}". Known formats: ${known}`);
  }
  return writer;
}
