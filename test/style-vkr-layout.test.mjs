import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { applyTransforms, readDocument } from "@typslate/core";
import {
  formatSource,
  LAYOUT_ADAPTER,
  ofType,
  options,
  text,
  transforms,
  writeSource,
} from "./style-vkr-helpers.mjs";

test("reads alignment set by a rule and header rows of tables", async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), "typslate-vkr-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const input = path.join(dir, "main.typ");
  await writeFile(
    input,
    [
      "#[#set align(center)\nТитул\n\nвторая]",
      "",
      ...Array.from({ length: 4 }, () => "Обычный абзац.\n"),
      "#align(right, grid(columns: 1, [справа]))",
      "#table(columns: 1, table.header([а], [б]), [в])",
      "#table(columns: 1, table.header(repeat: false, [а]), [в])",
    ].join("\n"),
  );
  const { blocks } = await readDocument(input, options);
  assert.deepEqual(
    blocks.map(({ type, align, headerRows }) => [type, align, headerRows]),
    [
      ["paragraph", "center", undefined],
      ["paragraph", "center", undefined],
      ...Array.from({ length: 4 }, () => ["paragraph", undefined, undefined]),
      ["table", "right", undefined],
      ["table", undefined, 2],
      ["table", undefined, undefined],
    ],
  );
});

test("text without a paragraph takes no alignment from the text above", async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), "typslate-align-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const input = path.join(dir, "main.typ");
  // The short lines at the left run past none of the text set to the middle
  await writeFile(
    input,
    [
      "Первый обычный абзац.\n",
      "Второй обычный абзац.\n",
      "#align(center)[Середина \\ строки]",
      "#block[Слева]",
      "#align(center)[Середина \\ строки]",
      "#v(1fr)",
      "#grid(columns: (1fr, 1fr), row-gutter: 1em,",
      "  [Студент \\ группы], [Фамилия], [Научный \\ доцент], [Фамилия])",
    ].join("\n"),
  );
  const { blocks } = await readDocument(input, options);
  assert.deepEqual(
    blocks.filter(({ type }) => type === "paragraph").map(({ align }) => align),
    [undefined, undefined, "center", undefined, "center"],
  );
  assert.deepEqual(
    blocks
      .find(({ type }) => type === "table")
      .rows.flat()
      .map(({ content }) => content[0].align),
    [undefined, undefined, undefined, undefined],
  );
});

test("stands an empty line around figures, tables and formulas", async (t) => {
  const source = [
    "= Глава",
    "Текст.",
    "#figure(table(columns: 1, inset: 4pt, [а], [б]), caption: [Таблица])",
    "Текст.",
    "$ a = b $",
    "где $a$ – первое;",
    "",
    "#par(first-line-indent: 0pt)[$b$ – второе.]",
    "",
    "Дальше.",
  ].join("\n");
  const document = await formatSource(t, source);
  const { blocks } = document;
  for (const type of ["figure", "math-block"]) {
    const at = blocks.findIndex((block) => block.type === type);
    for (const { line } of [blocks[at - 1], blocks[at + 1]])
      assert.deepEqual(line, { size: 12, lineSpacing: 1 }, type);
  }

  // The explanations start at the margin, the text after them does not
  assert.deepEqual(
    ofType(document, "paragraph")
      .slice(-3)
      .map(({ firstLineIndent }) => firstLineIndent),
    [0, 0, undefined],
  );

  // A line of Word is taller than the capitals Typst measures a row by
  const { inset } = ofType(document, "figure")[0].body[0];
  assert.ok(Math.abs(inset.top - 1.06) < 0.01, `${inset.top}`);
  assert.equal(inset.left, 4);

  const body = await writeSource(t, source);
  const paragraphs = body.match(/<w:p>.*?<\/w:p>/gs) ?? [];
  const empty = paragraphs.filter(
    (paragraph) => !/<w:t[ >]|<m:oMath/.test(paragraph),
  );
  assert.equal(empty.length, 4);
  for (const paragraph of empty) {
    assert.match(paragraph, /w:line="240" w:lineRule="auto"/);
    assert.match(paragraph, /<w:sz w:val="24"\/>/);
  }
  // One and a half lines would stretch the formula itself
  const formula = paragraphs.find((paragraph) => /<m:oMath/.test(paragraph));
  assert.match(formula, /w:line="240" w:lineRule="auto"/);
});

test("carries a paragraph Typst keeps on one page", async (t) => {
  const source = "= Глава\n#block(breakable: false)[Целый.]\n\nДелимый.";
  assert.deepEqual(
    ofType(await formatSource(t, source), "paragraph").map(
      ({ keepLines }) => keepLines,
    ),
    [true, undefined],
  );
  const body = await writeSource(t, source);
  assert.equal(body.match(/<w:keepLines\/>/g).length, 1);
});

test("a quote set as a block stands apart from the text", async (t) => {
  const document = await formatSource(
    t,
    "= Глава\n#quote(block: true, attribution: [Автор])[Цитата.]\n\nТекст.",
  );
  assert.deepEqual(
    ofType(document, "paragraph").map(
      ({ content, indentLeft, indentRight }) => [
        text(content),
        indentLeft,
        indentRight,
      ],
    ),
    [
      ["Цитата.", 11, 11],
      ["— Автор", 11, 11],
      ["Текст.", undefined, undefined],
    ],
  );
});

test("a heading without a number takes none from the next", async (t) => {
  const document = await formatSource(
    t,
    [
      '#set heading(numbering: "1.1")',
      "= Глава",
      "#heading(level: 2, numbering: none)[Введение]",
      "== Раздел",
    ].join("\n"),
  );
  assert.deepEqual(
    ofType(document, "heading").map(({ number }) => number),
    ["1", undefined, "1.1"],
  );
});

test("names an appendix as the contents do where its page does not", async () => {
  const heading = (level, name, more) => ({
    type: "heading",
    level,
    content: name ? [{ type: "text", text: name }] : [],
    ...more,
  });
  const { blocks } = await applyTransforms(
    {
      blocks: [
        heading(1, "Глава"),
        heading(1, "ПРИЛОЖЕНИЕ А", {
          listedAs: "ПРИЛОЖЕНИЕ А – Руководство",
        }),
        {
          type: "outline",
          list: "own",
          title: [{ type: "text", text: "Содержание" }],
        },
      ],
    },
    transforms,
    {},
  );
  assert.equal(
    blocks.find(({ listedAs }) => listedAs)?.listedAs,
    "ПРИЛОЖЕНИЕ А – Руководство",
  );
  const outline = blocks.find(({ type }) => type === "outline");
  assert.deepEqual([outline.list, text(outline.title)], ["own", "СОДЕРЖАНИЕ"]);
});

test("a page laid out by hand keeps its own settings", async (t) => {
  const document = await formatSource(
    t,
    [
      "#set par(justify: true)",
      "#set text(hyphenate: true)",
      "#page(numbering: none)[",
      "  #set text(hyphenate: false)",
      "  #align(center, pad(x: 1cm)[Тема #lorem(20)])",
      "  #grid(columns: (1cm, 1fr), row-gutter: 40pt,",
      "    [], [Студент], [], [Руководитель])",
      "]",
      "#outline()",
      "= Глава",
      "#lorem(60)",
      "",
      "#lorem(60)",
    ].join("\n"),
  );
  const title = document.blocks.find(
    (block) =>
      block.type === "paragraph" && text(block.content).startsWith("Тема"),
  );
  assert.ok(Math.abs(title.indentLeft - 28.35) < 0.01);
  assert.ok(Math.abs(title.indentRight - 28.35) < 0.01);
  // Whole words show only in the lines Typst printed
  if (LAYOUT_ADAPTER) assert.equal(title.hyphenate, false);
  // The empty cells beside the names do not hide the space between the rows
  const [, second] = ofType(document, "table")[0].rows;
  const [space] = second[1].content;
  assert.equal(space.type, "spacing");
  // 40 pt less the leading, which a line of Word holds already
  assert.ok(Math.abs(space.size - (40 - 0.65 * 11)) < 0.5, `${space.size}`);
});
