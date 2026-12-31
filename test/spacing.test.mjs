import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { docxWriter } from "@typslate/docx";
import { sampleProject, zipEntry } from "./helpers.mjs";
import { convert, needsAdapter, readDocument } from "./pipeline-helpers.mjs";

test("keeps a heading at the top of the page out of the page header", async (t) => {
  const { dir } = await sampleProject(t);
  const input = path.join(dir, "top.typ");
  await writeFile(input, ["= Введение", "Текст.", ""].join("\n"));
  const document = await readDocument(input);
  // Its text sits at the margin's edge, to rounding, not above it
  assert.equal(document.header, undefined);
  assert.deepEqual(document.blocks[0].content, [
    { type: "text", text: "Введение" },
  ]);
});

test("measures the space between blocks where Typst set them", async (t) => {
  const { dir } = await sampleProject(t);
  const input = path.join(dir, "gaps.typ");
  await writeFile(
    input,
    [
      "#set page(width: 200pt, height: 400pt, margin: 20pt)",
      "= Head",
      "#lorem(30)",
      "",
      "Short line.",
      "",
      "- one",
      "- two",
      "",
    ].join("\n"),
  );
  const document = await readDocument(input);
  const [heading, long, short, list] = document.blocks;
  const { lineHeight, leading, spacing } = document.style.body;
  assert.equal(heading.gapBefore, undefined);
  assert.ok(long.gapBefore > 0, `after the heading: ${long.gapBefore}`);
  // From the last line of a paragraph of several lines, not its first
  const between = lineHeight + spacing;
  assert.ok(Math.abs(short.gapBefore - between) < 0.05, `${short.gapBefore}`);
  assert.ok(Math.abs(list.gapBefore - between) < 0.05, `${list.gapBefore}`);
  // Items of a tight list are a line apart
  const second = list.items[1][0];
  assert.ok(
    Math.abs(second.gapBefore - (lineHeight + leading)) < 0.05,
    `${second.gapBefore}`,
  );

  const docx = await convert(input, { writer: docxWriter });
  const styles = zipEntry(docx, "word/styles.xml");
  // Lines exactly a pitch apart, so the font's own line height cannot widen them
  assert.match(styles, /<w:spacing w:line="\d+" w:lineRule="exact"\/>/);
});

test("takes the size of headings a show rule prints", async (t) => {
  const { dir } = await sampleProject(t);
  const input = path.join(dir, "heads.typ");
  await writeFile(
    input,
    [
      '#show heading: it => block(text(size: 20pt, weight: "bold", it.body))',
      "= Первый",
      "Текст.",
      "= Второй",
      "Текст.",
      "",
    ].join("\n"),
  );
  const document = await readDocument(input);
  const level = document.style.headings.find((item) => item.level === 1);
  assert.equal(level.size, 20);
  assert.equal(level.weight, 700);
  // The level's style holds it; the headings carry nothing of their own
  for (const block of document.blocks.filter((b) => b.type === "heading"))
    assert.equal(block.style?.size, undefined);
});

test(
  "carries what a template's headings, tables and pictures look like",
  { skip: needsAdapter },
  async (t) => {
    const { dir } = await sampleProject(t);
    const input = path.join(dir, "template.typ");
    await writeFile(
      input,
      [
        "#set par(leading: 1em)",
        "#show heading.where(level: 1): it => {",
        '  if it.has("label") and it.label == <same-page> {} else { pagebreak(weak: true) }',
        "  block(upper(it.body))",
        "}",
        "#show table: set par(leading: 0.65em)",
        "= Аннотация",
        "Текст аннотации.",
        "= Abstract <same-page>",
        "Text.",
        "= Введение",
        "#table(columns: 2, [Имя], [Возраст], [Анна], [30])",
        '#image("pixel.png", width: 50%)',
        "",
      ].join("\n"),
    );
    const document = await readDocument(input);
    const level = document.style.headings.find((item) => item.level === 1);
    assert.equal(level.startsPage, true);
    // Printed in capitals, the text keeps its case for the outline
    assert.equal(level.caps, true);
    const headings = document.blocks.filter((b) => b.type === "heading");
    assert.deepEqual(headings[0].content, [
      { type: "text", text: "Аннотация" },
    ]);
    // The heading the template let run on below text does not start a page
    assert.deepEqual(
      headings.map((heading) => heading.style?.startsPage),
      [undefined, false, undefined],
    );
    // Text alone in a cell is set with the table's leading
    const table = document.blocks.find((b) => b.type === "table");
    const cell = table.rows[1][0].content[0];
    // 0.65em of 11pt
    assert.ok(Math.abs(cell.leading - 7.15) < 0.01, `leading ${cell.leading}`);
    assert.ok(cell.pitch > cell.leading + 5, `pitch ${cell.pitch}`);
    // Half of the text width
    const image = document.blocks.find((b) => b.type === "image");
    assert.ok(Math.abs(image.width - 226.77) < 0.5, `width ${image.width}`);

    const docx = await convert(input, { writer: docxWriter });
    const xml = zipEntry(docx, "word/document.xml");
    const styles = zipEntry(docx, "word/styles.xml");
    assert.match(
      styles,
      /w:styleId="Heading1">(?:(?!<\/w:style>).)*<w:caps\/>/s,
    );
    assert.match(xml, /<w:pageBreakBefore w:val="0"\/>/);
    // Cell margins give up half the leading a line at an exact pitch holds:
    // 5pt less 3.575pt
    assert.match(xml, /<w:tcMar><w:top w:type="dxa" w:w="2[89]"\/>/);
    // 50% of the text width, in EMU
    const extent = Number(/<wp:extent cx="(\d+)"/.exec(xml)?.[1]);
    assert.ok(Math.abs(extent / 12700 - 226.77) < 1, `extent ${extent}`);
  },
);

test("leaves out text hide keeps from print", async (t) => {
  const { dir } = await sampleProject(t);
  const input = path.join(dir, "hidden.typ");
  await writeFile(
    input,
    ["#place(hide[Main])Видимый текст #hide[тайный] конец.", ""].join("\n"),
  );
  const document = await readDocument(input);
  const text = JSON.stringify(document.blocks);
  assert.match(text, /Видимый текст/);
  assert.doesNotMatch(text, /Main|тайный/);
});

test("takes heading numbers as a show rule prints them", async (t) => {
  const { dir } = await sampleProject(t);
  const input = path.join(dir, "numbers.typ");
  await writeFile(
    input,
    [
      '#set heading(numbering: "I.A)")',
      "#show heading: it => block[#counter(heading).display((..n) => numbering(",
      '  if it.level == 1 { "I." } else { "A." }, n.pos().last())) #it.body]',
      "= Introduction",
      "== Overview",
      "Text.",
      "",
    ].join("\n"),
  );
  const document = await readDocument(input);
  const numbers = document.blocks
    .filter((block) => block.type === "heading")
    .map((block) => block.number);
  assert.deepEqual(numbers, ["I.", "A."]);
});

test("keeps what decorations hold", async (t) => {
  const { dir } = await sampleProject(t);
  const input = path.join(dir, "decorations.typ");
  await writeFile(input, "#underline[Ссылка *важно*] и #smallcaps[_курсив_]\n");
  const document = await readDocument(input);
  const [paragraph] = document.blocks;
  const types = JSON.stringify(paragraph.content);
  assert.match(types, /"type":"strong"/);
  assert.match(types, /"type":"emph"/);
});

test("reads text under decorations in the case Typst prints it", async (t) => {
  const { dir } = await sampleProject(t);
  const input = path.join(dir, "case.typ");
  await writeFile(
    input,
    [
      "#smallcaps(lower[Invited]): Sally, #underline[Marcie]",
      "",
      "#lower[ДАТА] и #upper[время]",
      "",
    ].join("\n"),
  );
  const document = await readDocument(input);
  const text = JSON.stringify(document.blocks);
  assert.match(text, /invited/);
  assert.match(text, /Marcie/);
  assert.match(text, /дата/);
  assert.match(text, /ВРЕМЯ/);
});

test("reads a document with many set rules in a row", async (t) => {
  const { dir } = await sampleProject(t);
  const input = path.join(dir, "deep.typ");
  // Each set rule wraps the rest of the document one level deeper
  const rules = Array.from(
    { length: 150 },
    (_, index) => `#set text(size: ${10 + (index % 3)}pt)\nАбзац ${index}.\n`,
  );
  await writeFile(input, rules.join("\n"));
  const document = await readDocument(input);
  const text = JSON.stringify(document.blocks);
  assert.match(text, /Абзац 0\./);
  assert.match(text, /Абзац 149\./);
});

test("writes formulas as Word equations", async (t) => {
  const { dir } = await sampleProject(t);
  const input = path.join(dir, "math.typ");
  await writeFile(
    input,
    [
      "Площадь $S = pi r^2$ круга.",
      "$ sum_(i=1)^n a_i = lim_(x -> 0) (sin x)/x $",
      "$ mat(1, 2; 3, 4) + hat(x) + sqrt(2) + [a, b) $",
      "$ a &= b \\ &= c $",
      "",
    ].join("\n"),
  );
  const xml = zipEntry(
    await convert(input, { writer: docxWriter }),
    "word/document.xml",
  );
  // Inline in the paragraph, the others on lines of their own
  assert.match(xml, /Площадь .*?<m:oMath[ >].*?<m:sSup>.*?круга/s);
  assert.equal(xml.match(/<m:oMathPara[ >]/g)?.length, 3);
  for (const expected of [
    /<m:nary><m:naryPr><m:chr m:val="∑"\/><m:limLoc m:val="undOvr"\/>/,
    /<m:func><m:fName><m:limLow>.*?lim.*?<\/m:limLow><\/m:fName><m:e><m:f>/s,
    /<m:d><m:dPr><m:begChr m:val="\("\/><m:endChr m:val="\)"\/><\/m:dPr><m:e><m:m>/,
    /<m:acc><m:accPr><m:chr m:val="̂"\/>/,
    /<m:rad><m:radPr><m:degHide m:val="1"\/>/,
    /<m:begChr m:val="\["\/><m:endChr m:val="\)"\/>/,
    // Word lines the rows of an equation array up at "&"
    /<m:eqArr><m:e>.*?&amp;=.*?<\/m:e><m:e>.*?&amp;=.*?<\/m:e><\/m:eqArr>/s,
  ])
    assert.match(xml, expected);
});

test("keeps a figure on one page unless Typst may divide it", async (t) => {
  const { dir } = await sampleProject(t);
  const input = path.join(dir, "whole.typ");
  const rows = "[a], [b], [c], [d], [e], [f]";
  const write = async (rule) => {
    await writeFile(
      input,
      [
        rule,
        "#show figure.where(kind: table): set figure.caption(position: top)",
        `#figure(table(columns: 2, ${rows}), caption: [Таблица])`,
        '#figure(raw("one\\ntwo", block: true), caption: [Листинг])',
        "End.",
      ].join("\n"),
    );
    const body = zipEntry(
      await convert(input, { writer: docxWriter }),
      "word/document.xml",
    );
    const kept = (body.match(/<w:p>.*?<\/w:p>/gs) ?? [])
      .filter((paragraph) => /<w:keepNext\/>/.test(paragraph))
      .map((paragraph) =>
        [...paragraph.matchAll(/<w:t[ >][^<]*?>?([^<>]*)<\/w:t>/g)]
          .map((match) => match[1])
          .join(""),
      );
    return { kept, split: (body.match(/<w:cantSplit\/>/g) ?? []).length };
  };

  const whole = await write("");
  assert.equal(whole.split, 3);
  assert.match(whole.kept[0], /Таблица$/);
  // Not the last row, which nothing of the figure follows
  assert.deepEqual(whole.kept.slice(1), ["a", "b", "c", "d", "one", "two"]);

  const divided = await write(
    "#show figure.where(kind: table): set block(breakable: true)",
  );
  assert.equal(divided.split, 0);
  assert.deepEqual(divided.kept, ["one", "two"]);
});
