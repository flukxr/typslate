/** Text raised or lowered by `super` and `sub`. */
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { Journal, markdownWriter } from "@typslate/core";
import { docxWriter } from "@typslate/docx";
import { blocksFromPaged } from "../packages/core/dist/reader/from-paged.js";
import { pagedLayout } from "../packages/core/dist/reader/paged.js";
import { sampleProject, zipEntry } from "./helpers.mjs";
import { el, layoutOf, text } from "./paged-helpers.mjs";
import { convert, readDocument } from "./pipeline-helpers.mjs";

const SOURCE = `= Water H#sub[2]O
H#sub[2]O and x#super[2] end. #text(size: 20pt)[big#super[a]]

#super(typographic: false)[lead] of x#super(typographic: false)[nt] #text(size: 20pt)[big#sub(typographic: false)[b]].

#link("https://example.org")[E = mc#super[2]] and #strong[y#sub[i]] end.#footnote[Of m#super[3].]
`;

async function write(t, source) {
  const { dir } = await sampleProject(t);
  const input = path.join(dir, "scripts.typ");
  await writeFile(input, source);
  return input;
}

const plain = (value) => ({ type: "text", text: value });
const raised = (script, value, style = {}) => ({
  type: "styled",
  style: { ...style, script },
  content: [plain(value)],
});

test("sub and super are kept in the document model", async (t) => {
  const journal = new Journal();
  const { blocks } = await readDocument(await write(t, SOURCE), { journal });
  assert.deepEqual(journal.diagnostics, []);
  const [heading, first, second, third] = blocks;
  assert.deepEqual(heading.content, [
    plain("Water H"),
    raised("sub", "2"),
    plain("O"),
  ]);
  const big = (value) => ({
    type: "styled",
    style: { size: 20 },
    content: [plain(value)],
  });
  assert.deepEqual(first.content, [
    plain("H"),
    raised("sub", "2"),
    plain("O and x"),
    raised("super", "2"),
    plain(" end. "),
    big("big"),
    raised("super", "a", { size: 20 }),
  ]);
  // Typst makes small letters for these itself: Word does so too, from the
  // size of the text around them
  assert.deepEqual(second.content, [
    raised("super", "lead"),
    plain(" of x"),
    raised("super", "nt"),
    plain(" "),
    big("big"),
    raised("sub", "b", { size: 20 }),
    plain("."),
  ]);
  assert.deepEqual(third.content[2], {
    type: "strong",
    content: [plain("y"), raised("sub", "i")],
  });
});

test("sub and super are written to DOCX and Markdown", async (t) => {
  const input = await write(t, SOURCE);
  const docx = await convert(input, { writer: docxWriter });
  const runs = (xml, script) =>
    [...xml.matchAll(/<w:r>(?:(?!<\/w:r>).)*<\/w:r>/gs)]
      .map(([run]) => run)
      .filter((run) => run.includes(`<w:vertAlign w:val="${script}"/>`))
      .map((run) => /<w:t[^>]*>([^<]*)/.exec(run)?.[1]);
  const body = zipEntry(docx, "word/document.xml");
  assert.deepEqual(runs(body, "subscript"), ["2", "2", "b", "i"]);
  assert.deepEqual(runs(body, "superscript"), ["2", "a", "lead", "nt", "2"]);
  assert.match(body, /<w:hyperlink(?:(?!<\/w:hyperlink>).)*superscript/s);
  assert.deepEqual(
    runs(zipEntry(docx, "word/footnotes.xml"), "superscript").filter(Boolean),
    ["3"],
  );

  const markdown = new TextDecoder().decode(
    await convert(input, { writer: markdownWriter }),
  );
  assert.match(markdown, /^# Water H<sub>2<\/sub>O/m);
  assert.match(markdown, /H<sub>2<\/sub>O and x<sup>2<\/sup> end\./);
  assert.match(markdown, /\[E = mc<sup>2<\/sup>\]\(https:\/\/example\.org\)/);
});

test("a script inside another is noted: Word has one level", async (t) => {
  const journal = new Journal();
  const { blocks } = await readDocument(
    await write(t, "x#super[a#sub[b]] end.\n"),
    { journal },
  );
  assert.deepEqual(blocks[0].content[1], {
    type: "styled",
    style: { script: "super" },
    content: [plain("a"), raised("sub", "b")],
  });
  assert.deepEqual(
    journal.diagnostics.map(({ code, element }) => `${code}:${element}`),
    ["decoration:super"],
  );
});

test("sub and super are read from the layout alone", () => {
  const paged = pagedLayout(
    layoutOf([
      ...el(
        "par",
        {},
        text("H", 70, 80, 8),
        el("sub", {}, text("2", 78, 80, 3)),
        text("O and x", 81, 80, 35),
        // Made smaller and raised by Typst itself
        el("super", {}, text("nt", 116, 76, 6, 6)),
        text("m", 126, 80, 8),
      ),
    ]),
  );
  assert.deepEqual(blocksFromPaged(paged)[0].content, [
    plain("H"),
    raised("sub", "2"),
    plain("O and x"),
    raised("super", "nt"),
    plain(" m"),
  ]);
});
