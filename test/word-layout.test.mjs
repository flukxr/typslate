import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { Journal } from "@typslate/core";
import { docxWriter } from "@typslate/docx";
import { settlePages } from "@typslate/word-layout";
import { sampleProject, zipEntry } from "./helpers.mjs";

const CLI = fileURLToPath(
  new URL("../packages/cli/dist/cli.js", import.meta.url),
);

const fonts = existsSync(
  path.join(process.env.SystemRoot ?? "C:/Windows", "Fonts", "times.ttf"),
);
const needsFonts = fonts ? {} : { skip: "needs the fonts of Windows" };

const WORDS =
  "Преобразование документа сохраняет структуру исходного текста и оформление";

const paragraph = (text) => ({
  type: "paragraph",
  content: [{ type: "text", text }],
});

const EMPTY_LINE = {
  type: "spacing",
  size: 13.8,
  line: { size: 12, lineSpacing: 1 },
};

/** A document of `blocks` in the look of a thesis, as DOCX. */
const written = (blocks, font = "times new roman") =>
  docxWriter.write(
    {
      version: 0,
      meta: {},
      blocks,
      style: {
        page: {
          width: 595.3,
          height: 841.9,
          margin: { top: 56.7, right: 28.35, bottom: 56.7, left: 85.05 },
        },
        body: {
          fonts: [font],
          size: 14,
          lang: "ru",
          justify: true,
          hyphenate: true,
          lineSpacing: 1.5,
          firstLineIndent: 35.4,
        },
      },
    },
    { baseDir: "." },
  );

const document = (docx) => zipEntry(docx, "word/document.xml");

const emptyLines = (docx) =>
  document(docx).match(/<w:p><w:pPr>(?:(?!<w:r>|<\/w:p>).)*<\/w:p>/g)?.length ??
  0;

const textOf = (docx) =>
  [...document(docx).matchAll(/<w:t(?:\s[^>]*)?>([^<]*)/g)]
    .map((found) => found[1])
    .join("|");

/** The page numbers written into the references to bookmarks. */
const pageNumbers = (docx) =>
  [
    ...document(docx).matchAll(
      /PAGEREF \S+ [^<]*<\/w:instrText><w:fldChar w:fldCharType="separate"\/><w:t[^>]*>(\d+)</g,
    ),
  ].map((found) => Number(found[1]));

test("writes the language of the text, for Word to hyphenate it by", async () => {
  const docx = await written([paragraph(WORDS)]);
  assert.match(zipEntry(docx, "word/styles.xml"), /<w:lang w:val="ru-RU"\/>/);
});

test(
  "takes an empty line off the top of a page and nowhere else",
  needsFonts,
  async () => {
    // The page holds 30 lines of text: an empty one after them starts the next
    const counts = [];
    for (let lines = 27; lines <= 31; lines += 1) {
      const docx = await written([
        ...Array.from({ length: lines }, () => paragraph("Строка")),
        EMPTY_LINE,
        paragraph("Подпись"),
        EMPTY_LINE,
        paragraph("Дальше"),
      ]);
      const settled = settlePages(docx);
      assert.equal(textOf(settled), textOf(docx));
      assert.equal(textOf(settlePages(settled)), textOf(settled));
      assert.equal(emptyLines(settlePages(settled)), emptyLines(settled));
      counts.push(emptyLines(docx) - emptyLines(settled));
      // Its height goes to the paragraph before it
      assert.equal(
        document(settled).match(/w:after="276"/g)?.length ?? 0,
        counts.at(-1),
      );
    }
    assert.ok(counts.includes(0), `removed ${counts}`);
    assert.ok(counts.includes(1), `removed ${counts}`);
  },
);

test(
  "keeps a space of an exact height the author set",
  needsFonts,
  async () => {
    for (let lines = 27; lines <= 31; lines += 1) {
      const docx = await written([
        ...Array.from({ length: lines }, () => paragraph("Строка")),
        { type: "spacing", size: 40 },
        paragraph("Дальше"),
      ]);
      assert.equal(emptyLines(settlePages(docx)), emptyLines(docx));
    }
  },
);

const LONG = Array.from({ length: 40 }, () => `${WORDS}.`).join(" ");

const thesis = (font) => `#set text(lang: "ru", font: "${font}", size: 14pt)
#set par(justify: true)
#outline()
#pagebreak()
= Первая
${LONG}

${LONG}
= Вторая
${LONG}
`;

test(
  "fills in the table of contents with Word's pages",
  needsFonts,
  async (t) => {
    const { dir } = await sampleProject(t);
    const input = path.join(dir, "thesis.typ");
    await writeFile(input, thesis("Times New Roman"));
    const run = async (...options) => {
      const output = path.join(dir, "out.docx");
      await promisify(execFile)(process.execPath, [
        CLI,
        input,
        "-o",
        output,
        "--style",
        "vkr",
        ...options,
      ]);
      return readFile(output);
    };
    const plain = await run("--no-word-pages");
    const settled = await run();
    // The style moves the text, so Typst's own numbers are not given
    assert.deepEqual(pageNumbers(plain), []);
    assert.match(zipEntry(plain, "word/settings.xml"), /<w:updateFields/);
    // Each chapter starts a page; the first runs onto a second one and more
    const [first, second] = pageNumbers(settled);
    assert.equal(first, 2);
    assert.ok(second > first + 1, `second chapter on page ${second}`);
    assert.doesNotMatch(
      zipEntry(settled, "word/settings.xml"),
      /<w:updateFields/,
    );
  },
);

test("changes nothing without the fonts, and says so", async () => {
  const docx = await written(
    [paragraph(WORDS), EMPTY_LINE, paragraph(WORDS)],
    "no such font",
  );
  const journal = new Journal();
  assert.equal(settlePages(docx, { journal }), docx);
  const [entry, ...others] = journal.diagnostics;
  assert.equal(others.length, 0);
  assert.equal(entry.severity, "note");
  assert.equal(entry.code, "word-pages");
  assert.match(entry.message, /no font .*No Such Font/);
});
