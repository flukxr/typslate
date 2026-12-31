import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { markdownWriter } from "@typslate/core";
import { docxWriter } from "@typslate/docx";
import { sampleProject, zipEntry } from "./helpers.mjs";
import { convert, readDocument } from "./pipeline-helpers.mjs";

test("keeps how text looks and the space v() leaves", async (t) => {
  const { dir } = await sampleProject(t);
  const input = path.join(dir, "looks.typ");
  await writeFile(
    input,
    [
      "#set text(size: 14pt)",
      "#show heading: it => upper(it)",
      "= Введение",
      'Один #text(fill: rgb("#ff4136"), weight: "bold")[два слова] три',
      "#upper[малые буквы] и #text(size: 20pt)[крупно]",
      "#v(3em)",
      "Тема",
      "#v(1fr)",
      "Город",
      "",
    ].join("\n"),
  );
  const document = await readDocument(input);
  // The outline lists a heading as written, whatever its show rule prints
  assert.deepEqual(document.blocks[0].content, [
    { type: "text", text: "Введение" },
  ]);
  assert.deepEqual(document.blocks[1].content, [
    { type: "text", text: "Один " },
    {
      type: "styled",
      style: { bold: true, color: "ff4136" },
      content: [{ type: "text", text: "два слова" }],
    },
    { type: "text", text: " три МАЛЫЕ БУКВЫ и " },
    {
      type: "styled",
      style: { size: 20 },
      content: [{ type: "text", text: "крупно" }],
    },
  ]);
  const spacings = document.blocks.filter((block) => block.type === "spacing");
  assert.equal(spacings.length, 2);
  // 3em at 14pt is known exactly; 1fr fills most of what is left of the page
  assert.equal(spacings[0].size, 42);
  assert.ok(spacings[1].size > 400, `1fr took ${spacings[1].size}pt`);

  const xml = zipEntry(
    await convert(input, { writer: docxWriter }),
    "word/document.xml",
  );
  assert.match(xml, /<w:b\/>.*?<w:color w:val="ff4136"\/>.*?два слова/s);
  assert.match(xml, /<w:sz w:val="40"\/>.*?крупно/s);
  // The measured gap holds the 3em; Word gets it as space before the
  // paragraph, less the pitch of its line and the space after the one above
  const topic = document.blocks.find(
    (block) => block.type === "paragraph" && block.content[0]?.text === "Тема",
  );
  assert.ok(topic.gapBefore > 42, `gap ${topic.gapBefore}pt`);
  const body = document.style.body;
  const before = Number(
    /w:before="(\d+)"\/><\/w:pPr><w:r><w:t xml:space="preserve">Тема/.exec(
      xml,
    )?.[1],
  );
  assert.ok(
    Math.abs(before / 20 - (topic.gapBefore - body.lineHeight - body.spacing)) <
      0.1,
    `before ${before / 20}pt`,
  );
  const markdown = new TextDecoder().decode(
    await convert(input, { writer: markdownWriter }),
  );
  assert.match(markdown, /Один \*\*два слова\*\* три МАЛЫЕ БУКВЫ и крупно/);
});

test("lays a title page out with grids and tables as Typst does", async (t) => {
  const { dir } = await sampleProject(t);
  const input = path.join(dir, "title.typ");
  await writeFile(
    input,
    [
      "#align(center)[#grid[ОТЧЁТ \\ О РАБОТЕ \\ ]]",
      "#grid(columns: (1fr, 1fr), column-gutter: 15%,",
      "  table(stroke: none, inset: (x: 0pt), columns: (2fr, auto, 45pt),",
      "    table.cell(colspan: 3)[УТВЕРЖДАЮ],",
      "    table.cell(colspan: 2)[], table.cell(align: right)[И.О.],",
      "    table.hline(start: 0, end: 2),",
      "  ),",
      "  [справа],",
      ")",
      "#table(columns: 2, [a], [b])",
      "",
    ].join("\n"),
  );
  const xml = zipEntry(
    await convert(input, { writer: docxWriter }),
    "word/document.xml",
  );
  const tables = xml.split("<w:tbl>").slice(1);
  // The one-column grid stays a table without lines; its text is centred
  assert.match(tables[0], /<w:top w:val="none"/);
  assert.match(
    tables[0],
    /<w:jc w:val="center"\/>.*?ОТЧЁТ.*?<w:br\/>.*?О РАБОТЕ/s,
  );
  assert.doesNotMatch(tables[0], /О РАБОТЕ<\/w:t><\/w:r><w:r><w:br\/>/);
  // The table sits inside the grid's cell, the cells span columns
  assert.match(tables[1], /<w:tblLayout w:type="fixed"\/>/);
  assert.match(tables[2], /<w:gridSpan w:val="3"\/>.*?УТВЕРЖДАЮ/s);
  assert.match(
    tables[2],
    /<w:gridSpan w:val="2"\/>.*?<w:bottom w:val="single"/s,
  );
  assert.match(tables[2], /<w:jc w:val="right"\/>.*?И\.О\./s);
  // A plain table keeps Typst's lines
  assert.doesNotMatch(tables[3], /w:val="none"/);
});

test("carries page and text settings over as Typst laid them out", async (t) => {
  const { dir } = await sampleProject(t);
  const input = path.join(dir, "style.typ");
  await writeFile(
    input,
    [
      "#set page(margin: (left: 30mm, right: 15mm, y: 20mm))",
      '#set text(size: 14pt, lang: "ru")',
      "#set par(justify: true, first-line-indent: (amount: 1.25cm, all: true), leading: 0.75em, spacing: 1.5em)",
      "#show heading.where(level: 1): it => { pagebreak(weak: true); it }",
      "#show heading: set align(center)",
      "#show heading.where(body: [Итоги]): set align(right)",
      "#show figure.where(kind: table): set figure.caption(position: top)",
      "#show figure.caption.where(kind: table): set align(left)",
      "= Введение",
      "Первый абзац.",
      "",
      "Второй абзац.",
      "= Обзор",
      // Long enough to wrap: a caption of one line stays in the middle of the
      // figure whatever its alignment, as Typst centres the caption's block
      "#figure(table(columns: 1, [x]), caption: [Данные #lorem(30)])",
      "= Итоги",
      "Конец.",
      "",
    ].join("\n"),
  );
  const document = await readDocument(input);
  const { page, body, headings } = document.style;
  assert.deepEqual(
    [page.width, page.margin.left, page.margin.right, page.margin.top],
    [595.28, 85.04, 42.52, 56.69],
  );
  assert.equal(body.size, 14);
  assert.equal(body.lang, "ru");
  assert.equal(body.justify, true);
  assert.equal(body.firstLineIndent, 35.43);
  assert.equal(body.indentAll, true);
  assert.equal(body.leading, 10.5);
  assert.equal(body.spacing, 21);
  assert.equal(headings[0].level, 1);
  assert.equal(headings[0].align, "center");
  assert.equal(headings[0].startsPage, true);
  // A heading that differs from the rest of its level keeps the difference
  const [, , last] = document.blocks.filter((b) => b.type === "heading");
  assert.deepEqual(last.style, { align: "right" });
  const figure = document.blocks.find((b) => b.type === "figure");
  assert.equal(figure.captionPosition, "top");
  assert.ok(["left", "start"].includes(figure.captionAlign));

  const docx = await convert(input, { writer: docxWriter });
  const xml = zipEntry(docx, "word/document.xml");
  const styles = zipEntry(docx, "word/styles.xml");
  // 2 cm top and bottom, less what Word's lines hold outside Typst's text
  // area: a pitch of 9.27 + 10.5 has its baseline four fifths down, 6.55pt
  // below the capitals' top, and its last fifth, 3.95pt, below the baseline
  assert.match(
    xml,
    /<w:pgMar w:top="1003" w:right="850" w:bottom="1055" w:left="1701"/,
  );
  assert.match(
    styles,
    /w:styleId="BodyText".*?w:firstLine="709".*?<w:jc w:val="both"\/>/s,
  );
  assert.match(
    styles,
    /w:styleId="Heading1".*?<w:pageBreakBefore\/>.*?<w:jc w:val="center"\/>/s,
  );
  assert.match(xml, /<w:jc w:val="right"\/>.*?Итоги/s);
  assert.ok(
    xml.indexOf("Данные") < xml.indexOf("<w:tbl>"),
    "caption above the table",
  );
});

test("text set to the middle or the end is not indented", async (t) => {
  const { dir } = await sampleProject(t);
  const input = path.join(dir, "middle.typ");
  await writeFile(
    input,
    [
      "#set par(first-line-indent: (amount: 1.25cm, all: true))",
      "First.",
      "",
      "Second.",
      "",
      "#align(center)[Middle.]",
      "#align(right)[End.]",
      "Last.",
    ].join("\n"),
  );
  const docx = await convert(input, { writer: docxWriter });
  const [, ...paragraphs] = zipEntry(docx, "word/document.xml").split("<w:p>");
  assert.deepEqual(
    paragraphs.map((xml) => xml.includes('w:firstLine="0"')),
    [false, false, true, true, false],
  );
});

test("breaks pages where Typst does, not on a page still empty", async (t) => {
  const { dir } = await sampleProject(t);
  const input = path.join(dir, "breaks.typ");
  await writeFile(
    input,
    [
      "#show heading.where(level: 1): it => { pagebreak(weak: true); it }",
      "#pagebreak(weak: true)",
      "Обложка",
      "#pagebreak(weak: true)",
      "#pagebreak(weak: true)",
      "Благодарность",
      "#pagebreak()",
      "= Глава",
      "Текст.",
      "#pagebreak(weak: true)",
      "",
    ].join("\n"),
  );
  const document = await readDocument(input);
  assert.deepEqual(
    document.blocks.map((block) => block.type),
    [
      "paragraph",
      "page-break",
      "paragraph",
      "page-break",
      "heading",
      "paragraph",
    ],
  );
  // The heading starts its page itself: the break before it is not written
  const xml = zipEntry(
    await convert(input, { writer: docxWriter }),
    "word/document.xml",
  );
  assert.equal(xml.match(/w:type="page"/g)?.length, 1);
});

test("lists figures of a kind where the outline lists figures", async (t) => {
  const { dir } = await sampleProject(t);
  const input = path.join(dir, "figures.typ");
  await writeFile(
    input,
    [
      "#outline(target: figure.where(kind: image), title: [Figures])",
      "#outline(target: figure.where(kind: table), title: [Tables])",
      "#outline()",
      "= Chapter",
      "#figure(rect(), caption: [A tree])",
      "#pagebreak()",
      "#figure(table(columns: 1)[a], caption: [Numbers])",
      "#figure(rect(), caption: [A leaf])",
      "",
    ].join("\n"),
  );
  const document = await readDocument(input);
  const outlines = document.blocks.filter((block) => block.type === "outline");
  assert.deepEqual(
    outlines.map((block) => block.figures),
    [{ kind: "image" }, { kind: "table" }, undefined],
  );
  const figures = document.blocks.filter((block) => block.type === "figure");
  assert.deepEqual(
    figures.map((block) => [block.kind, block.page]),
    [
      ["image", "1"],
      ["table", "2"],
      ["image", "2"],
    ],
  );

  const xml = zipEntry(
    await convert(input, { writer: docxWriter }),
    "word/document.xml",
  );
  // Each list takes the captions of its kind, with the page Typst gave them
  const tables = xml.match(/<w:sdt>.*?<\/w:sdt>/gs) ?? [];
  const entries = (table) =>
    (table.match(/<w:p>.*?<\/w:p>/gs) ?? [])
      .map((p) => [...p.matchAll(/<w:t[^>]*>([^<]*)/g)].map((m) => m[1]))
      .map((parts) => parts.join(""))
      .filter(Boolean);
  assert.equal(tables.length, 3);
  // Word splits "First,1,Second,1" by the settings of Windows
  assert.match(tables[0], /TOC \\h \\t &quot;Caption image&quot;</);
  assert.deepEqual(entries(tables[0]), [
    "Figure\u00a01: A tree1",
    "Figure\u00a02: A leaf2",
  ]);
  assert.deepEqual(entries(tables[1]), ["Table\u00a01: Numbers2"]);
  assert.deepEqual(entries(tables[2]), ["Chapter1"]);
});

test("indents only a paragraph that follows another, by default", async (t) => {
  const { dir } = await sampleProject(t);
  const input = path.join(dir, "indent.typ");
  await writeFile(
    input,
    [
      "#set par(first-line-indent: 2em)",
      "= Раздел",
      "Первый.",
      "",
      "Второй.",
      "",
    ].join("\n"),
  );
  const xml = zipEntry(
    await convert(input, { writer: docxWriter }),
    "word/document.xml",
  );
  const paragraphs = [...xml.matchAll(/<w:p>.*?<\/w:p>/gs)]
    .map(([paragraph]) => paragraph)
    .filter((paragraph) => paragraph.includes("BodyText"));
  assert.equal(paragraphs.length, 2);
  assert.match(paragraphs[0], /w:firstLine="0"/);
  assert.doesNotMatch(paragraphs[1], /w:firstLine/);
});

test("lets lines with taller content grow", async (t) => {
  const { dir } = await sampleProject(t);
  const input = path.join(dir, "tall.typ");
  await writeFile(
    input,
    ["Plain $x^2$ text.", "", "A fraction $a/b$ here.", ""].join("\n"),
  );
  const xml = zipEntry(
    await convert(input, { writer: docxWriter }),
    "word/document.xml",
  );
  const paragraphs = [...xml.matchAll(/<w:p>.*?<\/w:p>/gs)].map(([p]) => p);
  assert.equal(paragraphs.length, 2);
  // A single script stays within the line; a fraction does not
  assert.doesNotMatch(paragraphs[0], /atLeast/);
  assert.match(paragraphs[1], /w:lineRule="atLeast"/);
});

test("text in a font with letters of one width keeps its case", async (t) => {
  const { dir } = await sampleProject(t);
  const input = path.join(dir, "mono.typ");
  await writeFile(
    input,
    [
      '#let mono = text.with(font: "DejaVu Sans Mono")',
      "#mono[Код hid] и #upper(mono[буквы]), #lower(mono[ТИХО])",
    ].join("\n"),
  );
  const { blocks } = await readDocument(input);
  assert.deepEqual(blocks[0].content, [
    { type: "text", text: "Код hid и БУКВЫ, тихо" },
  ]);
});

test("a list with blank lines between its items is one list", async (t) => {
  const { dir } = await sampleProject(t);
  const input = path.join(dir, "loose.typ");
  await writeFile(
    input,
    [
      "+ один",
      "",
      '#counter("x").step()',
      "",
      "+ два",
      "  + внутри",
      "",
      "  + ещё",
      "",
      "+ три",
      "",
      "- точка",
      "",
      "+ снова",
      "",
      "Текст.",
      "",
      "+ новый",
    ].join("\n"),
  );
  const { blocks } = await readDocument(input);
  assert.deepEqual(
    blocks.map(({ type, items }) => [type, items?.length]),
    [
      ["list", 3],
      ["list", 1],
      ["list", 1],
      ["paragraph", undefined],
      ["list", 1],
    ],
  );
  const inner = blocks[0].items[1].filter(({ type }) => type === "list");
  assert.deepEqual(
    inner.map(({ items }) => items.length),
    [2],
  );
});

test("a set rule for lists between two of them parts them", async (t) => {
  const { dir } = await sampleProject(t);
  const input = path.join(dir, "parted.typ");
  await writeFile(
    input,
    [
      "+ один",
      "+ два",
      "",
      '#set enum(numbering: "a)")',
      "",
      "+ первая",
      "+ вторая",
      "",
      "#set text(size: 9pt)",
      "",
      "+ третья",
      "",
      "Текст.",
      "",
      "- точка",
      '#[#set list(marker: "+")',
      "- плюс",
      "- плюс",
      "]",
      '#enum(numbering: "i.")[мелко][мельче]',
    ].join("\n"),
  );
  const { blocks } = await readDocument(input);
  assert.deepEqual(
    blocks
      .filter(({ type }) => type === "list")
      .map(({ items, markers, marker }) => [items.length, markers ?? marker]),
    [
      [2, ["1.", "2."]],
      [3, ["a)", "b)", "c)"]],
      [1, "•"],
      [2, "+"],
      [2, ["i.", "ii."]],
    ],
  );
});

test("the caption of a figure that floats is centred", async (t) => {
  const { dir } = await sampleProject(t);
  const input = path.join(dir, "floating.typ");
  await writeFile(
    input,
    [
      "#lorem(40)",
      "#figure(rect[A], placement: top, caption: [Floating])",
      "#figure(rect[B], caption: [In place])",
      "#show figure: set align(left)",
      "#figure(rect[C], caption: [On the left])",
      "",
    ].join("\n"),
  );
  const { blocks } = await readDocument(input);
  assert.deepEqual(
    blocks
      .filter(({ type }) => type === "figure")
      .map(({ captionAlign }) => captionAlign.replace("left", "start")),
    ["center", "center", "start"],
  );
});
