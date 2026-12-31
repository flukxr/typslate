/** Colours, sizes and alignment a template gives headings and tables. */
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { docxWriter } from "@typslate/docx";
import { sampleProject, zipEntry } from "./helpers.mjs";
import { LAYOUT_ADAPTER, convert, readDocument } from "./pipeline-helpers.mjs";

/** Without the layout adapter and, where there is one, with it. */
const MODES = [{ layout: false }, ...(LAYOUT_ADAPTER ? [{}] : [])];

/** Enough body text to tell its look by. */
const TEXT = Array.from(
  { length: 8 },
  (_, index) => `Абзац ${index} обычного текста.\n`,
);

async function source(t, ...lines) {
  const { dir } = await sampleProject(t);
  const input = path.join(dir, "looks.typ");
  await writeFile(input, [...lines, ""].join("\n"));
  return input;
}

test("cells keep the colour behind them, and text to be seen on it", async (t) => {
  const input = await source(
    t,
    ...TEXT,
    "#show table.cell.where(y: 0): set text(white)",
    "#table(columns: 3, fill: (x, y) => if y == 0 { navy } else if x == 2 { rgb(0, 0, 0, 20%) },",
    "  [Имя], [], [Число], [а], [б], [1])",
    "#block(fill: navy, inset: 4pt, text(white)[Белым по синему]) #text(red)[и красным]",
  );
  for (const options of MODES) {
    const { blocks } = await readDocument(input, options);
    const table = blocks.find(({ type }) => type === "table");
    assert.deepEqual(
      table.rows.map((row) => row.map(({ fill }) => fill)),
      [
        ["001f3f", "001f3f", "001f3f"],
        [undefined, undefined, "cccccc"],
      ],
    );
    const docx = await convert(input, { ...options, writer: docxWriter });
    const xml = zipEntry(docx, "word/document.xml");
    const colours = [...xml.matchAll(/<w:color w:val="(\w+)"/g)].map(
      ([, value]) => value,
    );
    // The block's colour is lost, so its white text would be too
    assert.deepEqual(colours, ["ffffff", "ffffff", "ff4136"]);
  }
});

test("headings have the colour of their level", async (t) => {
  const input = await source(
    t,
    '#show heading.where(level: 1): set text(fill: rgb("#1f4e79"))',
    "= Синий заголовок",
    ...TEXT,
    "== Чёрный заголовок",
    ...TEXT,
  );
  for (const options of MODES) {
    const { style } = await readDocument(input, options);
    assert.deepEqual(
      style.headings.map(({ color }) => color),
      ["1f4e79", undefined],
    );
    const docx = await convert(input, { ...options, writer: docxWriter });
    const styles = zipEntry(docx, "word/styles.xml");
    const colourOf = (level) =>
      new RegExp(
        `w:styleId="Heading${level}">(?:(?!</w:style>).)*<w:color w:val="(\\w+)"`,
        "s",
      ).exec(styles)[1];
    assert.deepEqual([1, 2].map(colourOf), ["1f4e79", "000000"]);
  }
});

test("the cells of a table in a figure are in its middle", async (t) => {
  const input = await source(
    t,
    ...TEXT,
    "#figure(table(columns: 2, [Имя], [Число], [а], [1]), caption: [Состав])",
    "#figure(table(columns: 2, align: left, [Имя], [Число], [а], [1]), caption: [Слева])",
  );
  for (const options of MODES) {
    const { blocks } = await readDocument(input, options);
    assert.deepEqual(
      blocks
        .filter(({ type }) => type === "figure")
        .map(({ body }) => body[0].rows.flat().map(({ align }) => align)),
      [Array(4).fill("center"), Array(4).fill("left")],
    );
  }
});

test("a heading is not as large as the number set above it", async (t) => {
  if (!LAYOUT_ADAPTER) return t.skip("no layout adapter");
  const input = await source(
    t,
    '#set heading(numbering: "1")',
    "#show heading.where(level: 1): it => {",
    "  set text(size: 24pt)",
    "  align(right, text(size: 120pt, fill: silver, counter(heading).display()))",
    "  v(-30pt)",
    "  it.body",
    "}",
    "= Введение",
    ...TEXT,
  );
  const { blocks, style } = await readDocument(input);
  const [number, heading] = blocks;
  assert.deepEqual(number.content[0].style, {
    bold: true,
    size: 120,
    color: "dddddd",
  });
  assert.equal(number.align, "end");
  assert.equal(heading.type, "heading");
  assert.equal(style.headings[0].size, 24);
  assert.equal(heading.style?.size, undefined);
});

test("pale type is black, unless it is large enough to be seen", async (t) => {
  const input = await source(
    t,
    ...TEXT,
    "#text(size: 90pt, fill: luma(235))[1] #text(fill: luma(235))[мелко]",
    "#text(size: 90pt, fill: white)[белым]",
  );
  for (const options of MODES) {
    const docx = await convert(input, { ...options, writer: docxWriter });
    const xml = zipEntry(docx, "word/document.xml");
    assert.deepEqual(
      [...xml.matchAll(/<w:color w:val="(\w+)"/g)].map(([, value]) => value),
      ["ebebeb"],
    );
  }
});

/** What starts each page after a break. */
const startsOf = (blocks) =>
  blocks.flatMap(({ type }, index) =>
    type === "page-break" ? [textOf(blocks[index + 1])] : [],
  );
const textOf = ({ content = [], title }) =>
  (title ?? content).map(({ text }) => text).join("");

test("chapters start pages below a space of their own", async (t) => {
  const input = await source(
    t,
    "#set page(width: 300pt, height: 400pt)",
    '#set heading(numbering: "1")',
    "#show heading.where(level: 1): it => {",
    "  pagebreak(weak: true)",
    "  v(60pt)",
    "  it",
    "}",
    "#outline()",
    "= Первая",
    "Немного текста.",
    "= Вторая",
    "#lorem(150)",
    "= Третья",
    "Немного текста.",
    "== Раздел",
    "Немного текста.",
  );
  for (const options of MODES) {
    const { blocks } = await readDocument(input, options);
    assert.deepEqual(startsOf(blocks), ["Первая", "Вторая", "Третья"]);
    for (const block of blocks)
      if (block.type === "heading" && block.level === 1)
        assert.ok(block.fromTop > 60, `from the top: ${block.fromTop}`);
  }
});

test("chapters start pages though a template lets a title run on", async (t) => {
  const input = await source(
    t,
    "#set page(width: 300pt, height: 400pt)",
    "#show heading.where(level: 1): it => {",
    '  if it.at("label", default: none) != <on> { pagebreak(weak: true) }',
    "  block(upper(it.body))",
    "}",
    "= Реферат",
    "Немного текста.",
    "= Abstract <on>",
    "Немного текста.",
    '#outline(title: "Содержание")',
    ...["Первая", "Вторая", "Третья", "Четвёртая"].flatMap((title) => [
      `= ${title}`,
      "Немного текста.",
    ]),
  );
  const { blocks } = await readDocument(input, { layout: false });
  assert.deepEqual(startsOf(blocks), [
    "Содержание",
    "Первая",
    "Вторая",
    "Третья",
    "Четвёртая",
  ]);
});

test("chapters that run on start no pages", async (t) => {
  const input = await source(
    t,
    "#set page(width: 300pt, height: 400pt)",
    "= Первая",
    "#lorem(60)",
    // Sent to the next page by what cannot be broken
    "= Вторая",
    "#rect(width: 100%, height: 200pt)",
    "Немного текста.",
    "= Третья",
    "Немного текста.",
  );
  for (const options of MODES) {
    const { blocks } = await readDocument(input, options);
    assert.deepEqual(startsOf(blocks), []);
  }
});
