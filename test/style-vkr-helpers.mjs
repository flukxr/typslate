/** Documents formatted by the guide. */
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { applyTransforms, convert, readDocument } from "@typslate/core";
import { docxWriter } from "@typslate/docx";
import { vkrProfile } from "@typslate/styles";
import { zipEntry } from "./helpers.mjs";
import { adapterOptions as options } from "./layout-adapter.mjs";

export { LAYOUT_ADAPTER } from "./layout-adapter.mjs";
export { options };

export const { transforms } = vkrProfile;

export const THESIS = fileURLToPath(
  new URL("./fixtures/vkr.typ", import.meta.url),
);

export const CLI = fileURLToPath(
  new URL("../packages/cli/dist/cli.js", import.meta.url),
);

export const text = (inlines = []) =>
  inlines
    .map((inline) => inline.text ?? inline.math?.text ?? text(inline.content))
    .join("");

export const ofType = (document, type) =>
  document.blocks.filter((block) => block.type === type);

/** The IR of a document, by the guide. */
export async function format(input, journal) {
  return applyTransforms(await readDocument(input, options), transforms, {
    ...(journal ? { journal } : {}),
  });
}

export async function formatSource(t, source, journal) {
  const dir = await mkdtemp(path.join(tmpdir(), "typslate-vkr-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const input = path.join(dir, "main.typ");
  await writeFile(input, `#set text(lang: "ru")\n${source}`);
  return format(input, journal);
}

/** The body of `source` written to Word by the guide. */
export async function writeSource(t, source) {
  const dir = await mkdtemp(path.join(tmpdir(), "typslate-vkr-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const input = path.join(dir, "main.typ");
  await writeFile(input, `#set text(lang: "ru")\n${source}`);
  return zipEntry(
    await convert(input, { ...options, writer: docxWriter, transforms }),
    "word/document.xml",
  );
}
