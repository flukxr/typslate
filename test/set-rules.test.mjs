/** `set align(center)` inside content, which leaves no element. */
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { sampleProject } from "./helpers.mjs";
import { LAYOUT_ADAPTER, readDocument } from "./pipeline-helpers.mjs";

/** Without the layout adapter and, where there is one, with it. */
const MODES = [{ layout: false }, ...(LAYOUT_ADAPTER ? [{}] : [])];

async function write(t, ...lines) {
  const { dir } = await sampleProject(t);
  const input = path.join(dir, "rules.typ");
  await writeFile(input, [...lines, ""].join("\n"));
  return input;
}

/** The blocks of a document as each mode reads them. */
async function read(t, ...lines) {
  const input = await write(t, ...lines);
  return Promise.all(
    MODES.map(async (options) => (await readDocument(input, options)).blocks),
  );
}

const textOf = (value) =>
  Array.isArray(value)
    ? value.map(textOf).join("")
    : value?.type === "text"
      ? value.text
      : textOf(value?.content ?? value?.body ?? []);

const PARAGRAPH = `#${"Слова обычного абзаца, "
  .repeat(12)
  .replace(/^/, "par[")}]`;

test("text alone in a block keeps the alignment a set rule gives it", async (t) => {
  for (const blocks of await read(
    t,
    "#set par(justify: true)",
    "#place(top, float: true, block(width: 100%, {",
    "  set align(center)",
    "  block(text(24pt)[Название работы, которому нужно две строки страницы])",
    "  block[Автор]",
    "}))",
    // Two lines in the middle of a block that is not in that of the page
    "#block(width: 50%, { set align(center); [Две строки \\ в блоке] })",
    "#{ set align(right); block[Новгород] }",
    PARAGRAPH,
    "#block[Слева]",
    "#pad(left: 3cm, block[С отступом])",
    "- Пункт списка",
  )) {
    const found = blocks
      .filter(({ type }) => type === "paragraph")
      .map((block) => [textOf(block).slice(0, 8), block.align]);
    assert.deepEqual(found, [
      ["Название", "center"],
      ["Автор", "center"],
      ["Две стро", "center"],
      ["Новгород", "right"],
      ["Слова об", undefined],
      ["Слева", undefined],
      ["С отступ", undefined],
    ]);
    const list = blocks.find(({ type }) => type === "list");
    assert.equal(list.items[0][0].align, undefined);
  }
});

test("a table keeps the alignment a set rule gives it", async (t) => {
  for (const blocks of await read(
    t,
    "#{ set align(center); table(columns: 2, [а], [б]) }",
    PARAGRAPH,
    "#table(columns: 2, [в], [г])",
    "#figure(table(columns: 2, [д], [е]), caption: [Таблица])",
  )) {
    const tables = blocks.filter(({ type }) => type === "table");
    assert.deepEqual(
      tables.map(({ align }) => align),
      ["center", undefined],
    );
    const cells = tables.map(({ rows }) => rows[0].map(({ align }) => align));
    assert.deepEqual(cells, [
      ["center", "center"],
      [undefined, undefined],
    ]);
    // A figure is centred as a whole
    const figure = blocks.find(({ type }) => type === "figure");
    assert.equal(figure.body[0].align, undefined);
  }
});

test("text aligned otherwise starts a paragraph", async (t) => {
  for (const blocks of await read(
    t,
    "#[",
    "  #set align(center)",
    "  Посередине *строка*.",
    "]",
    "#[",
    "  #set align(right)",
    "  Справа.",
    "]",
    "Слева #box(width: 3cm, align(center)[в рамке]) и дальше.",
    "",
    "#align(center)[",
    "  Название",
    "  #set align(right)",
    "  Автор",
    "]",
    PARAGRAPH,
    PARAGRAPH,
    PARAGRAPH,
  ))
    assert.deepEqual(
      blocks
        .slice(0, 6)
        .map((block) => [textOf(block).slice(0, 26).trim(), block.align]),
      [
        ["Посередине строка.", "center"],
        ["Справа.", "right"],
        ["Слева в рамке и дальше.", undefined],
        ["Название", "center"],
        ["Автор", "right"],
        ["Слова обычного абзаца, Сло", undefined],
      ],
    );
});

test("a line filled to the margin is not set to the right", async (t) => {
  for (const blocks of await read(
    t,
    "#block(inset: (left: 1.25cm))[Имя #h(1fr) Дата]",
    "",
    "#align(right)[Справа.]",
    "",
    PARAGRAPH,
    PARAGRAPH,
    PARAGRAPH,
  ))
    assert.deepEqual(
      blocks.slice(0, 2).map((block) => [textOf(block)[0], block.align]),
      [
        ["И", undefined],
        ["С", "right"],
      ],
    );
});

test("monospaced text keeps the case it is printed in", async (t) => {
  const mono = (text) => `text(font: "DejaVu Sans Mono")[${text}]`;
  for (const blocks of await read(
    t,
    // In small letters the first is as high, in capitals the second
    `#${mono("Name of the Server")}`,
    "",
    `#${mono("Sum")}`,
    "",
    `#upper(${mono("made big x")}) #lower(${mono("SMALL ACE X")})`,
    "",
    PARAGRAPH,
    PARAGRAPH,
    PARAGRAPH,
  ))
    assert.deepEqual(blocks.slice(0, 3).map(textOf), [
      "Name of the Server",
      "Sum",
      "MADE BIG X small ace x",
    ]);
});

test("a paragraph beside a centred one is not divided", async (t) => {
  for (const blocks of await read(
    t,
    "#set page(width: 16cm, height: 12cm, margin: 2cm, columns: 2)",
    "#set par(justify: true)",
    `#par[${"Много *жирных* слов *стоит* в *начале* строк. ".repeat(6)}]`,
    "#colbreak()",
    "#align(center)[",
    ...Array.from({ length: 12 }, (_, index) => `Строка ${index}\n`),
    "]",
  ))
    assert.deepEqual(
      blocks.map((block) => textOf(block).slice(0, 8).trim()),
      [
        "Много жи",
        ...Array.from({ length: 12 }, (_, index) => `Строка ${index}`),
      ].map((text) => text.slice(0, 8)),
    );
});

test("a formula that opens a paragraph aligned otherwise stays in it", async (t) => {
  for (const blocks of await read(
    t,
    "Слева и до конца.",
    "#set align(center)",
    "$x$ посередине.",
    "#set align(left)",
    "Снова слева.",
    "",
    PARAGRAPH,
    PARAGRAPH,
    PARAGRAPH,
  ))
    assert.deepEqual(
      blocks
        .slice(0, 3)
        .map(({ content, align }) => [content[0].type, content.length, align]),
      [
        ["text", 1, undefined],
        ["math", 2, "center"],
        ["text", 1, undefined],
      ],
    );
});

test("the paragraphs of a list keep their settings", async (t) => {
  for (const blocks of await read(
    t,
    "+ Первый пункт.",
    "",
    "  Его второй абзац.",
    "",
    "#set par(justify: true)",
    ...Array.from({ length: 5 }, () => [PARAGRAPH, ""]).flat(),
  )) {
    assert.equal(blocks[0].type, "list");
    assert.deepEqual(
      blocks[0].items[0].map(({ justify }) => justify),
      [false, false],
    );
  }
});

test("an alignment set inside an align is kept where it can be", async (t) => {
  for (const blocks of await read(
    t,
    "#align(center)[",
    "  Курсовая работа",
    "",
    "  #set align(right)",
    "  Выполнил: студент \\",
    "  Иванов",
    "",
    "  #set align(left)",
    "  Слева на странице.",
    "]",
    "#align(center)[#block(width: 60%)[#set align(left)",
    "Слева в узком блоке посередине.]]",
    "#align(center)[#block(width: 60%)[#set align(left)",
    "Аннотация в узком блоке. ".repeat(9),
    "",
    "Ключевые слова.]]",
    "#align(center)[Посередине.]",
  ))
    assert.deepEqual(
      blocks.map(({ align }) => align),
      ["center", "right", "start", "center", "start", "start", "center"],
    );
});

test("text padded far from the left keeps its alignment", async (t) => {
  for (const blocks of await read(
    t,
    "#align(center)[Отчёт",
    "#pad(left: 9cm)[#set align(left)",
    "Выполнил: студент",
    "",
    "Проверил: доцент]]",
  ))
    assert.deepEqual(
      blocks.map(({ align, indentLeft }) => [align, indentLeft]),
      [
        ["center", undefined],
        ["start", 255.12],
        ["start", 255.12],
      ],
    );
});

test("an abstract floating over two columns keeps its alignment", async (t) => {
  for (const blocks of await read(
    t,
    "#set page(columns: 2)",
    '#place(top + center, scope: "parent", float: true)[',
    "Название",
    "",
    "#set align(left)",
    "Аннотация в узком блоке. ".repeat(9),
    "",
    "Ключевые слова: два слова.",
    "]",
    "Обычный текст. Обычный текст. Обычный текст. Обычный текст.",
  ))
    assert.deepEqual(blocks.map(({ align }) => align).slice(0, 2), [
      "center",
      "start",
    ]);
});

test("a narrow block on the right with text to the left stays there", async (t) => {
  for (const blocks of await read(
    t,
    "#align(center)[Отчёт",
    "#align(right)[#block(width: 45%)[#set align(left)",
    "Выполнил: студент группы ИВТ-41 \\ Иванов Иван Иванович \\",
    "Проверил: доцент кафедры информатики \\ Петров Пётр Петрович]]",
    "]",
  ))
    assert.deepEqual(
      blocks.map(({ align }) => align),
      ["center", "right"],
    );
});
