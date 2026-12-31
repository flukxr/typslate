/** Quotes: what Typst prints for them beyond their text. */
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { Journal, renderMarkdown } from "@typslate/core";
import { sampleProject } from "./helpers.mjs";
import { LAYOUT_ADAPTER, readDocument } from "./pipeline-helpers.mjs";

/** Without the layout adapter and, where there is one, with it. */
const MODES = [{ layout: false }, ...(LAYOUT_ADAPTER ? [{}] : [])];

/** The document as each mode reads it, with what it noted. */
async function read(t, ...lines) {
  const { dir } = await sampleProject(t);
  const input = path.join(dir, "quotes.typ");
  await writeFile(input, [...lines, ""].join("\n"));
  return Promise.all(
    MODES.map(async (options) => {
      const journal = new Journal();
      const document = await readDocument(input, { ...options, journal });
      return { ...document, notes: journal.diagnostics };
    }),
  );
}

const textOf = (value) =>
  Array.isArray(value)
    ? value.map(textOf).join("")
    : (value?.text ?? textOf(value?.content ?? []));

/** Each paragraph: its text, its sides and where it is aligned. */
const paragraphsOf = ({ blocks }) =>
  blocks
    .filter(({ type }) => type === "paragraph")
    .map((block) => [
      textOf(block),
      block.quote ? [block.indentLeft, block.indentRight] : undefined,
      block.align,
    ]);

const SOURCES =
  '#bibliography(bytes("@book{k, author={Kant, I.}, title={KrV}, year={1781}}"))';

test("a quote in a line stands between quotation marks", async (t) => {
  for (const document of await read(
    t,
    '#set text(lang: "ru")',
    "Он писал: #quote[коротко], и #quote(quotes: false)[без кавычек].",
    "",
    "С источником: #quote(attribution: <k>)[мысль].",
    SOURCES,
  )) {
    assert.deepEqual(
      // Without the adapter the marks stay as an author would type them
      paragraphsOf(document).map(([text]) => text.replace(/"(.*?)"/g, "«$1»")),
      ["Он писал: «коротко», и без кавычек.", "С источником: «мысль» [1]."],
    );
    assert.deepEqual(document.notes, []);
  }
});

test("a quote set as a block is moved in, above who said it", async (t) => {
  for (const document of await read(
    t,
    "#set text(size: 12pt)",
    "#set quote(block: true)",
    "До.",
    "#quote(attribution: [Автор])[Первый абзац.",
    "",
    "Второй абзац.]",
    "#quote(attribution: <k>, quotes: true)[Мысль.]",
    "После.",
    SOURCES,
  )) {
    const [before, first, second, author, thought, source, after] =
      paragraphsOf(document);
    assert.deepEqual(before, ["До.", undefined, undefined]);
    assert.deepEqual(first, ["Первый абзац.", [12, 12], undefined]);
    assert.deepEqual(second, ["Второй абзац.", [12, 12], undefined]);
    assert.deepEqual(author, ["— Автор", [12, 12], "end"]);
    assert.match(thought[0], /^["“]Мысль\.["”]$/);
    assert.deepEqual(source, ["— I. Kant [1]", [12, 12], "end"]);
    assert.deepEqual(after, ["После.", undefined, undefined]);
    assert.deepEqual(document.notes, []);
    assert.match(
      renderMarkdown(document),
      /^> Первый абзац\.\n\n> Второй абзац\.\n\n> — Автор$/m,
    );
  }
});

test("a set rule tells how far a quote is moved in", async (t) => {
  for (const document of await read(
    t,
    "#show quote: set text(size: 10pt)",
    "#show quote: set pad(left: 3em, right: 1cm)",
    "#quote(block: true)[Цитата.]",
  )) {
    const [[, [left, right]]] = paragraphsOf(document);
    assert.equal(left, 30);
    assert.ok(Math.abs(right - 28.35) < 0.01, String(right));
  }
});

test("a quote a show rule prints in its own way keeps its text", async (t) => {
  for (const document of await read(
    t,
    "#show quote.where(block: true): it => block(fill: luma(230), it.body)",
    "До.",
    "#quote(block: true, attribution: [Автор])[Слова автора.]",
    "После.",
  )) {
    assert.deepEqual(
      paragraphsOf(document).map(([text, sides]) => [text, sides]),
      ["До.", "Слова автора.", "Автор", "После."].map((text) => [
        text,
        undefined,
      ]),
    );
    assert.deepEqual(
      document.notes.map(({ code, element }) => [code, element]),
      [["unsupported-element", "quote"]],
    );
  }
});
