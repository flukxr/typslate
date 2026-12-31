import assert from "node:assert/strict";
import test from "node:test";
import { Journal } from "@typslate/core";
import { gost732Profile } from "@typslate/styles";
import {
  captionsOf,
  headingsOf,
  ofType,
  plain,
  testStyle,
  text,
} from "./style-gost-helpers.mjs";

const { formatFixture, formatSource, writeFixture } = testStyle(gost732Profile);

test("names the parts, numbers the sections and letters the appendices", async () => {
  const document = await formatFixture();
  assert.deepEqual(headingsOf(document), [
    [1, "СПИСОК ИСПОЛНИТЕЛЕЙ", "unlisted"],
    [1, "РЕФЕРАТ", "unlisted"],
    [1, "ТЕРМИНЫ И ОПРЕДЕЛЕНИЯ", "listed"],
    [1, "ПЕРЕЧЕНЬ СОКРАЩЕНИЙ И ОБОЗНАЧЕНИЙ", "listed"],
    [1, "ВВЕДЕНИЕ", "listed"],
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
    [1, "ЗАКЛЮЧЕНИЕ", "listed"],
    [1, "СПИСОК ИСПОЛЬЗОВАННЫХ ИСТОЧНИКОВ", "listed"],
    [1, "Руководство пользователя", "ПРИЛОЖЕНИЕ А Руководство пользователя"],
    [2, "А.1 Назначение", "unlisted"],
    [1, "Листинг программы", "ПРИЛОЖЕНИЕ Б Листинг программы"],
  ]);

  // Parts stand in the middle, sections start at the indent of a paragraph
  const look = (name) => {
    const { level, style } = ofType(document, "heading").find(
      ({ content }) => text(content) === name,
    );
    const { align, indent } = {
      ...document.style.headings[level - 1],
      ...style,
    };
    return [align, Math.round(indent * 100) / 100];
  };
  assert.deepEqual(look("ВВЕДЕНИЕ"), ["center", 0]);
  assert.deepEqual(look("Анализ предметной области"), ["left", 35.43]);
  assert.deepEqual(look("Обзор решений"), ["left", 35.43]);
  assert.deepEqual(look("Руководство пользователя"), ["center", 0]);

  const mark = ofType(document, "paragraph").find(
    ({ content }) => text(content) === "ПРИЛОЖЕНИЕ А",
  );
  assert.equal(mark.align, "center");
  assert.deepEqual(ofType(document, "outline"), [
    {
      type: "outline",
      title: [{ type: "text", text: "СОДЕРЖАНИЕ" }],
      depth: 3,
    },
  ]);
});

test("a heading without a number is set as a part", async (t) => {
  const document = await formatSource(
    t,
    [
      '#set heading(numbering: "1.1")',
      "#heading(numbering: none)[Предисловие]",
      "= Раздел",
      "= Термины, определения и сокращения",
      "= Условные обозначения",
      "= Сокращение времени расчета",
    ].join("\n"),
  );
  assert.deepEqual(
    ofType(document, "heading").map(({ number, content, style }) => [
      number,
      text(content),
      style?.align,
    ]),
    [
      [undefined, "ПРЕДИСЛОВИЕ", undefined],
      ["1", "Раздел", "left"],
      [undefined, "ТЕРМИНЫ И ОПРЕДЕЛЕНИЯ", undefined],
      [undefined, "ПЕРЕЧЕНЬ СОКРАЩЕНИЙ И ОБОЗНАЧЕНИЙ", undefined],
      ["2", "Сокращение времени расчета", "left"],
    ],
  );
});

test("numbers figures, tables, listings and formulas through the report", async () => {
  const document = await formatFixture();
  assert.deepEqual(captionsOf(document), [
    ["Рисунок 1 – Схема процесса", "bottom", "center"],
    ["Таблица 1 – Сравнение систем", "top", "left"],
    ["Листинг 1 – Модель заявки", "top", "left"],
    ["Рисунок 2 – Структура", "bottom", "center"],
    ["Рисунок А.1 – Главное окно", "bottom", "center"],
    ["Таблица А.1 – Поля", "top", "left"],
  ]);
  assert.deepEqual(
    ofType(document, "math-block").map(({ number }) => number),
    ["(1)", "(2)", "(А.1)"],
  );
  const printed = ofType(document, "paragraph").map(({ content }) =>
    plain(content),
  );
  for (const expected of [
    "Цель работы — разработать систему. Схема показана на рисунке 1.",
    "Сравнение приведено ниже (таблица 1). Рисунок 1 показывает процесс.",
    "Модель показана в листинге 1, порядок — в разделе 2.1.",
    "По формуле (1) считается время.",
    "Система разработана. Окно показано на рисунке А.1 (приложение А).",
  ])
    assert.ok(printed.includes(expected), expected);
});

test("the only figure, table and formula are number 1", async (t) => {
  const journal = new Journal();
  const document = await formatSource(
    t,
    [
      '#set math.equation(numbering: "(1)")',
      "= Раздел",
      "#figure(table(columns: 1, [а], [б]), caption: [Одна])",
      "#figure([x], kind: image, caption: [Один])",
      "$ a = b $",
    ].join("\n"),
    journal,
  );
  assert.deepEqual(
    captionsOf(document).map(([caption]) => caption),
    ["Таблица 1 – Одна", "Рисунок 1 – Один"],
  );
  assert.equal(ofType(document, "math-block")[0].number, "(1)");
  assert.deepEqual(journal.diagnostics, []);
});

test("sets lists, key words, terms and what explains a formula", async () => {
  const document = await formatFixture();
  const [bullets, ordered, sources] = ofType(document, "list");
  assert.equal(bullets.marker, "–");
  assert.deepEqual(ordered.markers, ["а)", "б)"]);
  assert.deepEqual(ordered.items[0][1].markers, ["1)", "2)"]);
  assert.deepEqual(sources.markers, ["1."]);

  const indentOf = (start) =>
    ofType(document, "paragraph").find(({ content }) =>
      plain(content).startsWith(start),
    ).firstLineIndent;
  assert.equal(indentOf("Отчет 12 с."), undefined);
  assert.equal(indentOf("ЗАЯВКА, УЧЕТ"), 0);
  assert.equal(indentOf("В настоящем отчете"), undefined);
  assert.equal(indentOf("Заявка"), 0);
  assert.equal(indentOf("БД"), 0);
  assert.equal(indentOf("где"), undefined);
  assert.equal(indentOf("t_2"), undefined);

  // An empty line of the text above and below a formula
  const at = document.blocks.findIndex(({ type }) => type === "math-block");
  for (const index of [at - 1, at + 1])
    assert.deepEqual(document.blocks[index].line, {
      size: 14,
      lineSpacing: 1.5,
    });
});

test("sets a list of terms with a dash, at the margin", async (t) => {
  const document = await formatSource(
    t,
    [
      "= Перечень сокращений",
      "Вводный абзац:",
      "/ БД: база данных",
      "/ ПО: программное обеспечение",
      "",
      "= Раздел",
      "/ БД: база данных",
    ].join("\n"),
  );
  assert.deepEqual(
    ofType(document, "paragraph").map(({ content, firstLineIndent }) => [
      text(content),
      firstLineIndent,
    ]),
    [
      ["Вводный абзац:", undefined],
      ["БД – база данных", 0],
      ["ПО – программное обеспечение", 0],
      ["БД база данных", undefined],
    ],
  );
});

test("skips the letters the standard leaves out", async (t) => {
  const document = await formatSource(
    t,
    [
      "= Раздел",
      ...Array.from({ length: 24 }, () => "+ пункт"),
      ...Array.from({ length: 25 }, (_, index) => `= Приложение. Имя ${index}`),
    ].join("\n"),
  );
  assert.equal(
    ofType(document, "list")[0].markers.join(""),
    "а)б)в)г)д)е)ж)и)к)л)м)н)п)р)с)т)у)ф)х)ц)ш)щ)э)ю)",
  );
  assert.equal(
    ofType(document, "paragraph")
      .map(({ content }) => /^ПРИЛОЖЕНИЕ (\S+)$/.exec(text(content))?.[1])
      .join(""),
    "АБВГДЕЖИКЛМНПРСТУФХЦШЩЭЮЯ",
  );
});

test("widens tables to the text and sets headings of rows at the left", async (t) => {
  const document = await formatSource(
    t,
    [
      "= Раздел",
      "#figure(table(columns: 3, table.header([А], [Б], [В]),",
      "  table.cell(rowspan: 2)[один], [1], [], [2], [3], [два], [4], [5]),",
      "  caption: [Числа])",
    ].join("\n"),
  );
  const [table] = ofType(document, "figure")[0].body;
  const width = table.widths.reduce((sum, { laidOut }) => sum + laidOut, 0);
  assert.ok(Math.abs(width - (165 * 72) / 25.4) < 0.01, `${width} pt`);
  // The cell of two rows holds the first column of the second
  assert.deepEqual(
    table.rows.map(([first]) => first.align === "left"),
    [false, true, false, true],
  );
  assert.equal(text(table.rows[1][2].content[0].content), "");
});

test("numbers the pages after the title page", async (t) => {
  const starts = (document) =>
    document.blocks
      .filter(({ type }) => type === "page-break")
      .map(({ startsFurniture }) => startsFurniture === true);
  const document = await formatFixture();
  const { align, content } = document.footer.rest;
  assert.equal(align, "center");
  assert.deepEqual(content[0].content, [{ type: "page-number" }]);
  // The line of a larger one would push the text off the margin of 20 mm
  assert.equal(content[0].style.size, 12);
  // The other breaks are those before the two appendices
  assert.deepEqual(starts(document), [true, false, false]);
  assert.deepEqual(
    starts(
      await formatSource(
        t,
        "Титул #pagebreak() Вторая #pagebreak() Третья\n= Введение\nТекст.",
      ),
    ),
    // A heading that starts a page needs no break before it
    [true, false],
  );
});

test("writes the settings of the standard as Word's own", async () => {
  const { body, part, style } = await writeFixture();
  // 20, 15, 20 and 30 mm; two sections, the second alone with a footer
  const sections = body.match(/<w:sectPr>.*?<\/w:sectPr>/gs);
  assert.deepEqual(
    sections.map((section) => section.includes("footerReference")),
    [false, true],
  );
  for (const section of sections)
    assert.match(
      section,
      /w:top="1134" w:right="850" w:bottom="1134" w:left="1701"/,
    );
  assert.match(part("word/styles.xml"), /<w:pPrDefault>.*?w:line="360"/s);
  assert.match(part("word/styles.xml"), /<w:rPrDefault>.*?<w:sz w:val="28"/s);
  assert.match(style("BodyText"), /w:firstLine="709".*?<w:jc w:val="both"\/>/s);
  assert.match(
    style("Heading1"),
    /<w:pageBreakBefore\/>.*?<w:jc w:val="center"/s,
  );
  assert.match(style("Heading2"), /w:left="709"/);
  assert.match(style("Heading2"), /<w:jc w:val="left"\/>/);
  for (const id of ["Heading1", "Heading2", "Caption", "TypslateTableHeader"])
    assert.match(style(id), /<w:suppressAutoHyphens\/>/, id);
  assert.match(style("Caption"), /w:line="240"/);
  // Two and four characters in, further lines below the text of the first
  assert.match(style("TOC1"), /w:left="210" w:hanging="210"/);
  assert.match(style("TOC2"), /w:left="700" w:hanging="420"/);
  assert.match(style("TOC3"), /w:left="1190" w:hanging="630"/);
  assert.match(body, /TOC [^<]*&quot;1-3&quot;/);
  assert.match(body, /TC &quot;ПРИЛОЖЕНИЕ А Руководство пользователя&quot;/);
  assert.match(body, /<w:tblHeader\/>/);
});
