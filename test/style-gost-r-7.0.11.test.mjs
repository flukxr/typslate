import assert from "node:assert/strict";
import test from "node:test";
import { gostR7011Profile } from "@typslate/styles";
import {
  captionsOf,
  headingsOf,
  ofType,
  plain,
  testStyle,
  text,
} from "./style-gost-helpers.mjs";

const { formatFixture, formatSource, writeFixture } =
  testStyle(gostR7011Profile);

test("names the parts, numbers the chapters and letters the appendices", async () => {
  const document = await formatFixture();
  assert.deepEqual(headingsOf(document), [
    [1, "Введение", "listed"],
    [1, "1 Анализ предметной области", "listed"],
    [2, "1.1 Обзор решений", "listed"],
    [3, "1.1.1 Требования", "listed"],
    [4, "1.1.1.1 Прием", "listed"],
    [
      1,
      "2 Проектирование структуры и архитектуры программного продукта",
      "listed",
    ],
    [2, "2.1 Порядок работы", "listed"],
    [1, "Заключение", "listed"],
    [1, "Список сокращений и условных обозначений", "listed"],
    [1, "Словарь терминов", "listed"],
    [1, "Список литературы", "listed"],
    [1, "Список иллюстративного материала", "listed"],
    [1, "Руководство пользователя", "Приложение А Руководство пользователя"],
    [2, "А.1 Назначение", "unlisted"],
    [1, "Листинг программы", "Приложение Б Листинг программы"],
  ]);
  const mark = ofType(document, "paragraph").find(
    ({ content }) => text(content) === "Приложение А",
  );
  assert.equal(mark.align, "center");
  assert.deepEqual(ofType(document, "outline"), [
    {
      type: "outline",
      title: [{ type: "text", text: "Оглавление" }],
      depth: 3,
    },
    { type: "outline", figures: { kind: "image" } },
  ]);
});

test("lists of figures and of tables keep their names and are no appendices", async (t) => {
  const document = await formatSource(
    t,
    [
      "= Глава",
      "= Список литературы",
      "+ Источник",
      "= Список рисунков",
      "#outline(title: none, target: figure.where(kind: image))",
      "= Перечень таблиц",
      "#outline(title: none, target: figure.where(kind: table))",
      "= Акт о внедрении",
    ].join("\n"),
  );
  assert.deepEqual(headingsOf(document), [
    [1, "1 Глава", "listed"],
    [1, "Список литературы", "listed"],
    [1, "Список рисунков", "listed"],
    [1, "Перечень таблиц", "listed"],
    [1, "Акт о внедрении", "Приложение А Акт о внедрении"],
  ]);
});

test("parts headings from what is next to them by three intervals", async () => {
  const { style, blocks } = await formatFixture();
  for (const { align, indent, below } of style.headings)
    assert.deepEqual([align, indent, below], ["center", 0, 42]);
  assert.deepEqual(
    style.headings.map(({ above }) => above),
    [0, 42, 42, 42, 42, 42],
  );
  // One below another leaves the space to the first
  assert.deepEqual(
    blocks
      .filter(({ type, level }) => type === "heading" && level > 1)
      .map(({ content, style }) => [text(content), style?.above]),
    [
      ["Обзор решений", 0],
      ["Требования", undefined],
      ["Прием", undefined],
      ["Порядок работы", undefined],
      ["Назначение", 0],
    ],
  );
  // As do the empty lines around figures and formulas
  blocks.forEach(({ type }, index) => {
    if (type !== "heading") return;
    assert.notEqual(blocks[index - 1].type, "spacing");
    assert.notEqual(blocks[index + 1].type, "spacing");
  });
});

test("numbers figures, tables, listings and formulas within chapters", async () => {
  const document = await formatFixture();
  assert.deepEqual(captionsOf(document), [
    ["Рисунок 1.1 – Схема процесса", "bottom", "center"],
    ["Таблица 1.1 – Сравнение систем", "top", "left"],
    ["Листинг 2.1 – Модель заявки", "top", "left"],
    ["Рисунок 2.1 – Структура", "bottom", "center"],
    ["Рисунок А.1 – Главное окно", "bottom", "center"],
    ["Таблица А.1 – Поля", "top", "left"],
  ]);
  assert.deepEqual(
    ofType(document, "math-block").map(({ number }) => number),
    ["(1.1)", "(2.1)", "(А.1)"],
  );
  const printed = ofType(document, "paragraph").map(({ content }) =>
    plain(content),
  );
  for (const expected of [
    "Цель работы — разработать систему. Схема показана на рисунке 1.1.",
    "Сравнение приведено ниже (таблица 1.1). Рисунок 1.1 показывает процесс.",
    "Модель показана в листинге 2.1, порядок — в разделе 2.1.",
    "По формуле (1.1) считается время.",
    "Система разработана. Окно показано на рисунке А.1 (приложение А).",
  ])
    assert.ok(printed.includes(expected), expected);
});

test("sets lists, terms, empty cells and what explains a formula", async () => {
  const document = await formatFixture();
  const [bullets, ordered, sources] = ofType(document, "list");
  assert.equal(bullets.marker, "–");
  assert.deepEqual(ordered.markers, ["а)", "б)"]);
  assert.deepEqual(ordered.items[0][1].markers, ["1)", "2)"]);
  assert.deepEqual(sources.markers, ["1."]);

  const indents = new Map(
    ofType(document, "paragraph").map(({ content, firstLineIndent }) => [
      plain(content),
      firstLineIndent,
    ]),
  );
  for (const [printed, indent] of [
    ["где t_1 — время обработки;", 0],
    ["t_2 — время ожидания.", 0],
    ["По формуле (1.1) считается время.", undefined],
    // A dash after an abbreviation, a colon after a term
    ["БД – база данных", 0],
    ["заявка: Обращение пользователя", 0],
  ]) {
    assert.ok(indents.has(printed), printed);
    assert.equal(indents.get(printed), indent, printed);
  }

  const [table] = ofType(document, "figure")[1].body;
  assert.equal(text(table.rows[1][1].content[0].content), "–");
});

test("writes the settings of the standard as Word's own", async () => {
  const { body, part, style } = await writeFixture();
  // 20, 10, 20 and 25 mm; two sections, the second alone with a header
  const sections = body.match(/<w:sectPr>.*?<\/w:sectPr>/gs);
  assert.deepEqual(
    sections.map((section) => section.includes("headerReference")),
    [false, true],
  );
  for (const section of sections)
    assert.match(
      section,
      /w:top="1134" w:right="567" w:bottom="1134" w:left="1417"/,
    );
  // A larger number would push the text off the top margin
  assert.match(
    part("word/header1.xml"),
    /<w:jc w:val="center"\/>.*<w:sz w:val="24"\/>.*PAGE/s,
  );
  assert.match(part("word/styles.xml"), /<w:pPrDefault>.*?w:line="360"/s);
  assert.match(part("word/styles.xml"), /<w:rPrDefault>.*?<w:sz w:val="28"/s);
  assert.match(style("BodyText"), /w:firstLine="709".*?<w:jc w:val="both"\/>/s);
  assert.match(style("Heading1"), /<w:pageBreakBefore\/>/);
  for (const id of ["Heading1", "Heading2", "Heading3"]) {
    assert.match(style(id), /<w:suppressAutoHyphens\/>/, id);
    assert.match(style(id), /w:after="840"/, id);
    assert.match(style(id), /<w:jc w:val="center"\/>/, id);
  }
  assert.match(body, /TOC [^<]*&quot;1-3&quot;/);
  assert.match(body, /TC &quot;Приложение А Руководство пользователя&quot;/);
});
