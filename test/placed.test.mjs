import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { Journal } from "@typslate/core";
import { sampleProject } from "./helpers.mjs";
import { readDocument } from "./pipeline-helpers.mjs";

/** The blocks of a document, by type, and what reading it noted. */
async function read(t, ...lines) {
  const { dir } = await sampleProject(t);
  const input = path.join(dir, "placed.typ");
  await writeFile(input, [...lines, ""].join("\n"));
  const journal = new Journal();
  const { blocks } = await readDocument(input, { journal });
  return {
    blocks: blocks.filter((block) => block.type !== "spacing"),
    noted: journal.diagnostics.map((entry) => `${entry.code}:${entry.element}`),
  };
}

const types = (blocks) => blocks.map((block) => block.type);

test("reads what columns hold as blocks", async (t) => {
  const { blocks, noted } = await read(
    t,
    "#columns(2)[",
    "  = Глава",
    "  Первый абзац.",
    "",
    "  $ a + b $",
    "  #colbreak()",
    "  - пункт",
    "]",
  );
  assert.deepEqual(types(blocks), [
    "heading",
    "paragraph",
    "math-block",
    "list",
  ]);
  assert.deepEqual(noted, ["unsupported-element:columns"]);
});

test("notes nothing for a single column", async (t) => {
  const { blocks, noted } = await read(t, "#columns(1)[= Глава", "Текст.]");
  assert.deepEqual(types(blocks), ["heading", "paragraph"]);
  assert.deepEqual(noted, []);
});

test("reads what place holds as blocks apart from the text", async (t) => {
  const { blocks, noted } = await read(
    t,
    "До.",
    '#place(top + center, float: true, scope: "parent")[',
    "  #text(17pt)[Название]",
    "",
    "  #grid(columns: 2, [Автор], [Соавтор])",
    "]",
    "После.",
  );
  assert.deepEqual(types(blocks), [
    "paragraph",
    "paragraph",
    "table",
    "paragraph",
  ]);
  assert.equal(blocks[1].align, "center");
  assert.equal(blocks[3].align, undefined);
  assert.deepEqual(noted, ["position:place"]);
});

test("notes a placed drawing once, and nothing for hidden content", async (t) => {
  const line = await read(t, "Текст.", "#place(line(length: 2cm))");
  assert.deepEqual(types(line.blocks), ["paragraph"]);
  assert.deepEqual(line.noted, ["shape:line"]);

  const hidden = await read(t, "#place(hide[тайный])Текст.");
  assert.deepEqual(types(hidden.blocks), ["paragraph"]);
  assert.deepEqual(hidden.noted, []);
});

test("gives an equation the number of the one printed in its place", async (t) => {
  // As i-figured does: the labelled equation is printed as a copy of it, with
  // a prefixed label and the number
  const { blocks } = await read(
    t,
    "#show math.equation.where(block: true): it => {",
    '  if it.has("label") and str(it.label) == "sum" [',
    '    #math.equation(it.body, block: true, numbering: "(1)")#label("eq:sum")',
    "  ] else { it }",
    "}",
    "$ a + b $ <sum>",
    "",
    "$ c + d $",
  );
  assert.deepEqual(
    blocks.map((block) => block.number),
    ["(1)", undefined],
  );
});
