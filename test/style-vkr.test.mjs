import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { convert, Journal, markdownWriter } from "@typslate/core";
import { docxWriter } from "@typslate/docx";
import { zipEntry } from "./helpers.mjs";
import {
  CLI,
  format,
  formatSource,
  ofType,
  options,
  text,
  THESIS,
  transforms,
} from "./style-vkr-helpers.mjs";

test("numbers chapters, names the parts and letters the appendices", async () => {
  const document = await format(THESIS);
  assert.deepEqual(
    ofType(document, "heading").map(
      ({ level, number, content, listedAs, outlined }) => [
        level,
        [number, text(content)].filter(Boolean).join(" "),
        outlined === false ? "unlisted" : (listedAs ?? "listed"),
      ],
    ),
    [
      [1, "АННОТАЦИЯ", "unlisted"],
      [1, "ABSTRACT", "unlisted"],
      [1, "ВВЕДЕНИЕ", "listed"],
      [1, "1 АНАЛИЗ ПРЕДМЕТНОЙ ОБЛАСТИ", "listed"],
      [2, "1.1 Обзор решений", "listed"],
      [3, "1.1.1 Требования", "listed"],
      [
        1,
        "2 ПРОЕКТИРОВАНИЕ СТРУКТУРЫ И АРХИТЕКТУРЫ ПРОГРАММНОГО ПРОДУКТА",
        "listed",
      ],
      [2, "2.1 Модель данных", "listed"],
      [1, "ЗАКЛЮЧЕНИЕ", "listed"],
      [
        1,
        "ПЕРЕЧЕНЬ УСЛОВНЫХ ОБОЗНАЧЕНИЙ, СИМВОЛОВ, ЕДИНИЦ И ТЕРМИНОВ",
        "listed",
      ],
      [1, "СПИСОК ИСТОЧНИКОВ", "listed"],
      [
        1,
        "Руководство пользователя",
        "ПРИЛОЖЕНИЕ А – Руководство пользователя",
      ],
      [2, "А.1 Назначение", "unlisted"],
      [1, "Листинг программы", "ПРИЛОЖЕНИЕ Б – Листинг программы"],
    ],
  );
  // One line keeps 1.5 spacing, several are set solid
  const spacing = Object.fromEntries(
    ofType(document, "heading").map((heading) => [
      text(heading.content).split(" ")[0],
      heading.style?.lineSpacing,
    ]),
  );
  assert.equal(spacing["АНАЛИЗ"], undefined);
  assert.equal(spacing["ПРОЕКТИРОВАНИЕ"], 1);
});

test("numbers figures, tables, listings and formulas within chapters", async () => {
  const document = await format(THESIS);
  assert.deepEqual(
    ofType(document, "figure").map((figure) => [
      figure.captionPrefix + text(figure.caption),
      figure.captionPosition,
    ]),
    [
      ["Рисунок 1.1 – Схема процесса", "bottom"],
      ["Таблица 1.1 – Сравнение систем", "top"],
      ["Листинг 2.1 – Модель заявки", "bottom"],
      ["Таблица 2.1 – Поля", "top"],
      ["Рисунок 2.1 – Структура", "bottom"],
      ["Рисунок А.1 – Главное окно", "bottom"],
    ],
  );
  assert.deepEqual(
    ofType(document, "math-block").map((formula) => formula.number),
    ["(1.1)", "(1.2)"],
  );
  const printed = ofType(document, "paragraph").map(({ content }) =>
    text(content).replaceAll("\u00a0", " "),
  );
  for (const expected of [
    "Цель работы — разработать систему. Схема показана на рисунке 1.1.",
    "Сравнение приведено ниже (таблица 1.1). Рисунок 1.1 показывает процесс.",
    "Модель показана в листинге 2.1.",
    "По формуле (1.1) считается время.",
    "Окно показано на рисунке А.1.",
  ])
    assert.ok(printed.includes(expected), expected);
});

test("the only figure, table and formula go without a number", async (t) => {
  const journal = new Journal();
  const document = await formatSource(
    t,
    [
      '#set math.equation(numbering: "(1)")',
      "= Глава",
      "#figure(table(columns: 1, [а], [б]), caption: [Одна])",
      "#figure([x], kind: image, supplement: [Рис.], caption: [Один]) <one>",
      "См. @one.",
      "$ a = b $",
    ].join("\n"),
    journal,
  );
  assert.deepEqual(
    ofType(document, "figure").map(({ captionPrefix, caption }) => [
      captionPrefix,
      text(caption),
    ]),
    [
      [undefined, "Одна"],
      [undefined, "Один"],
    ],
  );
  assert.equal(ofType(document, "math-block")[0].number, undefined);
  assert.equal(
    text(ofType(document, "paragraph").at(-1).content),
    "См. рисунок.",
  );
  // New numbers are pointed out, and do not fail a strict conversion
  assert.deepEqual(
    journal.diagnostics.map(({ severity, code, element }) => [
      severity,
      code,
      element,
    ]),
    [
      ["note", "renumbered", "figure"],
      ["note", "renumbered", "equation"],
    ],
  );
});

test("numbers figures, tables and formulas outside of chapters each on their own", async (t) => {
  const document = await formatSource(
    t,
    [
      '#set math.equation(numbering: "(1)")',
      "= Введение",
      "#figure([x], kind: image, caption: [Первый])",
      "#figure(table(columns: 1, [а], [б]), caption: [Первая])",
      "$ a = b $",
      "= Глава",
      "#figure([x], kind: image, caption: [Второй])",
      "$ a = b $",
      "= Заключение",
      "#figure(table(columns: 1, [а], [б]), caption: [Вторая])",
      "#figure([x], kind: image, caption: [Третий])",
    ].join("\n"),
  );
  assert.deepEqual(
    ofType(document, "figure").map(
      ({ captionPrefix, caption }) => captionPrefix + text(caption),
    ),
    [
      "Рисунок 1 – Первый",
      "Таблица 1 – Первая",
      "Рисунок 1.1 – Второй",
      "Таблица 2 – Вторая",
      "Рисунок 2 – Третий",
    ],
  );
  assert.deepEqual(
    ofType(document, "math-block").map(({ number }) => number),
    ["(1)", "(1.1)"],
  );
});

test("leaves numbers a thesis already has by the guide alone", async (t) => {
  const journal = new Journal();
  const document = await formatSource(
    t,
    [
      '#set heading(numbering: "1.1")',
      "#set figure(numbering: n => context [#counter(heading).get().first().#n], supplement: [Рисунок])",
      "#heading(numbering: none)[Предисловие]",
      "= Глава",
      "== Раздел",
      "#figure([x], kind: image, caption: [Первый])",
      "#figure([y], kind: image, caption: [Второй])",
    ].join("\n"),
    journal,
  );
  assert.deepEqual(
    ofType(document, "heading").map(({ number }) => number),
    [undefined, "1", "1.1"],
  );
  assert.deepEqual(
    ofType(document, "figure").map(({ captionPrefix }) => captionPrefix),
    ["Рисунок 1.1 – ", "Рисунок 1.2 – "],
  );
  assert.deepEqual(journal.diagnostics, []);
});

test("sets lists, table cells and listings", async (t) => {
  const document = await format(THESIS);
  const [bullets, ordered, sources] = ofType(document, "list");
  assert.equal(bullets.marker, "-");
  assert.deepEqual(ordered.markers, ["а)", "б)"]);
  assert.deepEqual(ordered.items[0][1].markers, ["1)", "2)"]);
  assert.deepEqual(sources.markers, ["1."]);

  const table = ofType(document, "figure")[1].body[0];
  assert.equal(table.headerRows, 1);
  assert.equal(table.rows[0][0].align, "center");
  assert.equal(text(table.rows[1][1].content[0].content), "–");

  // Half a page of code keeps its frame, more goes without in an appendix
  assert.equal(ofType(document, "code-block")[0].frame, false);
  const lines = (count) =>
    `#raw(block: true, range(${count}).map(str).join("\\n"))`;
  for (const [count, noted] of [
    [26, []],
    [27, ["long-listing"]],
  ]) {
    const journal = new Journal();
    await formatSource(t, `= Глава\n${lines(count)}`, journal);
    assert.deepEqual(
      journal.diagnostics.map(({ code }) => code),
      noted,
      `${count} lines`,
    );
  }
});

test("the title page and the assignment have no page number", async () => {
  const document = await format(THESIS);
  const starts = document.blocks.findIndex((block) => block.startsFurniture);
  const front = document.blocks.slice(0, starts);
  assert.equal(front.filter(({ type }) => type === "page-break").length, 1);
  assert.equal(text(document.blocks[starts + 1].content), "АННОТАЦИЯ");
  assert.deepEqual(document.footer, {
    rest: { content: [{ type: "page-number" }], align: "right" },
  });
  // What fills the page takes what the text leaves of it
  const fills = front.filter(({ fill }) => fill);
  assert.equal(fills.length, 2);
  const total = fills.reduce((sum, { size }) => sum + size, 0);
  assert.ok(total > 500 && total < 728, `fills take ${total} pt`);
});

test("writes the guide's settings as Word's own", async () => {
  const docx = await convert(THESIS, {
    ...options,
    writer: docxWriter,
    transforms,
  });
  const body = zipEntry(docx, "word/document.xml");
  const styles = zipEntry(docx, "word/styles.xml");
  const style = (id) =>
    new RegExp(`<w:style [^>]*w:styleId="${id}".*?</w:style>`, "s").exec(
      styles,
    )[0];

  // 20, 10, 20 and 30 mm; two sections, the second alone with a footer
  const sections = body.match(/<w:sectPr>.*?<\/w:sectPr>/gs);
  assert.equal(sections.length, 2);
  for (const section of sections)
    assert.match(
      section,
      /w:top="1134" w:right="567" w:bottom="1134" w:left="1701"/,
    );
  assert.deepEqual(
    sections.map((section) => section.includes("footerReference")),
    [false, true],
  );

  assert.match(styles, /<w:pPrDefault>.*?w:line="360" w:lineRule="auto"/s);
  assert.match(style("BodyText"), /w:firstLine="709".*?<w:jc w:val="both"\/>/s);
  assert.match(style("Heading1"), /<w:pageBreakBefore\/>.*?w:after="400"/s);
  assert.match(
    style("Heading2"),
    /w:before="240" w:after="160"|w:after="160".*?w:before="240"/s,
  );
  for (const id of ["Heading1", "Heading2", "Caption", "TypslateTableHeader"])
    assert.match(style(id), /<w:suppressAutoHyphens\/>/, id);
  assert.match(style("Caption"), /w:line="240".*?<w:sz w:val="24"\/>/s);
  assert.match(zipEntry(docx, "word/settings.xml"), /<w:autoHyphenation\/>/);

  // Appendices are listed through fields, which Word reads when it updates;
  // the table holds their lines until then. The style sets the pages anew,
  // so only Word knows their numbers
  assert.match(body, /TOC \\f &quot;C&quot; \\h \\o &quot;1-2&quot;/);
  assert.match(body, /TC &quot;ПРИЛОЖЕНИЕ А – Руководство пользователя&quot;/);
  assert.match(zipEntry(docx, "word/settings.xml"), /<w:updateFields/);
  const line = (body.match(/<w:p>.*?<\/w:p>/gs) ?? []).find(
    (paragraph) =>
      paragraph.includes('w:val="TOC1"') &&
      paragraph.includes(">ПРИЛОЖЕНИЕ А – Руководство пользователя<"),
  );
  const [, anchor] = /<w:hyperlink [^>]*w:anchor="(\w+)"/.exec(line);
  assert.ok(line.includes(`PAGEREF ${anchor} `));
  assert.ok(body.includes(`<w:bookmarkStart w:name="${anchor}"`));
  assert.match(style("TypslateUnlistedHeading1"), /<w:outlineLvl w:val="9"\/>/);

  assert.match(body, /<w:tblHeader\/>/);
  assert.match(body, /<w:pBdr>.*?class Request:/s);
  assert.doesNotMatch(body, /w:fill="F2F2F2"/);
});

test("the style serves every writer, and is chosen on the command line", async (t) => {
  const markdown = new TextDecoder().decode(
    await convert(THESIS, { ...options, writer: markdownWriter, transforms }),
  );
  assert.match(markdown, /- ПРИЛОЖЕНИЕ А – Руководство пользователя/);
  assert.match(markdown, /# 1 АНАЛИЗ ПРЕДМЕТНОЙ ОБЛАСТИ/);

  const dir = await mkdtemp(path.join(tmpdir(), "typslate-vkr-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const input = path.join(dir, "main.typ");
  await writeFile(input, "= Глава\nТекст.\n");
  const run = (...args) =>
    promisify(execFile)(process.execPath, [CLI, input, "--no-layout", ...args]);
  const read = async (...args) => {
    const output = path.join(dir, "out.json");
    await run("-t", "ir", "-o", output, ...args);
    return JSON.parse(await readFile(output, "utf8")).blocks[0].content[0].text;
  };
  assert.equal(await read(), "Глава");
  assert.equal(await read("--style", "vkr"), "ГЛАВА");
  await assert.rejects(run("--style", "none"), ({ stderr }) =>
    /Unknown style "none"\. Known styles: vkr/.test(stderr),
  );
});
