import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { convert } from "@typslate/core";
import { docxWriter } from "@typslate/docx";
import { styles } from "@typslate/styles";
import { sampleProject, zipEntry } from "./helpers.mjs";
import { adapterOptions as options } from "./layout-adapter.mjs";

/** Size and line spacing of footnotes, by the style. */
const FOOTNOTES = {
  vkr: [24, 240],
  "gost-7.32": [24, 240],
  "gost-r-7.0.11": [24, 240],
  "koeln-geschichte": [20, 240],
};

test("writes footnotes in the size and the spacing of the style", async (t) => {
  const { dir } = await sampleProject(t);
  const input = path.join(dir, "notes.typ");
  await writeFile(
    input,
    "#set text(size: 11pt)\n= Введение\nТекст#footnote[Сноска.] работы.\n",
  );
  for (const { name, transforms } of styles) {
    const docx = await convert(input, {
      ...options,
      writer: docxWriter,
      transforms,
    });
    const note = /<w:footnote w:id="1".*?<\/w:footnote>/s.exec(
      zipEntry(docx, "word/footnotes.xml"),
    )[0];
    assert.match(note, /<w:pStyle w:val="FootnoteText"\/>.*Сноска\./s, name);
    assert.doesNotMatch(note, /<w:sz /, name);
    const style = /w:styleId="FootnoteText".*?<\/w:style>/s.exec(
      zipEntry(docx, "word/styles.xml"),
    )[0];
    assert.deepEqual(
      [/<w:sz w:val="(\d+)"/, /w:line="(\d+)"/].map((value) =>
        Number(value.exec(style)[1]),
      ),
      FOOTNOTES[name],
      name,
    );
  }
});
