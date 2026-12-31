/** Documents formatted by a standard. */
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { applyTransforms, convert, readDocument } from "@typslate/core";
import { docxWriter } from "@typslate/docx";
import { zipEntry } from "./helpers.mjs";
import { adapterOptions as options } from "./layout-adapter.mjs";
import { ofType, text } from "./style-vkr-helpers.mjs";

export { ofType, text };

/** The text of an inline sequence as a person reads it. */
export const plain = (inlines) => text(inlines).replaceAll("\u00a0", " ");

/** The headings as `level number text`, with what the contents list. */
export const headingsOf = (document) =>
  ofType(document, "heading").map(
    ({ level, number, content, listedAs, outlined }) => [
      level,
      [number, text(content)].filter(Boolean).join(" "),
      outlined === false ? "unlisted" : (listedAs ?? "listed"),
    ],
  );

export const captionsOf = (document) =>
  ofType(document, "figure").map((figure) => [
    figure.captionPrefix + text(figure.caption),
    figure.captionPosition,
    figure.captionAlign,
  ]);

/** What tests ask of one style: its fixture, and sources of their own. */
export function testStyle({ name, transforms }) {
  const input = fileURLToPath(
    new URL(`./fixtures/${name}.typ`, import.meta.url),
  );
  const format = async (file, journal) =>
    applyTransforms(await readDocument(file, options), transforms, {
      ...(journal ? { journal } : {}),
    });
  return {
    formatFixture: () => format(input),
    async formatSource(t, source, journal) {
      const dir = await mkdtemp(path.join(tmpdir(), "typslate-gost-"));
      t.after(() => rm(dir, { recursive: true, force: true }));
      const file = path.join(dir, "main.typ");
      await writeFile(file, `#set text(lang: "ru")\n${source}`);
      return format(file, journal);
    },
    /** Reads the parts of the fixture's DOCX by their names. */
    async writeFixture() {
      const docx = await convert(input, {
        ...options,
        writer: docxWriter,
        transforms,
      });
      const styles = zipEntry(docx, "word/styles.xml");
      return {
        body: zipEntry(docx, "word/document.xml"),
        part: (part) => zipEntry(docx, part),
        style: (id) =>
          new RegExp(`<w:style [^>]*w:styleId="${id}".*?</w:style>`, "s").exec(
            styles,
          )[0],
      };
    },
  };
}
