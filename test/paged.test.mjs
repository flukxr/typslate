import assert from "node:assert/strict";
import test from "node:test";
import { blocksFromPaged } from "../packages/core/dist/reader/from-paged.js";
import { joinRuns } from "../packages/core/dist/reader/paged/lines.js";
import { pagedLayout } from "../packages/core/dist/reader/paged.js";
import { printedOf } from "../packages/core/dist/reader/printed.js";
import { el, layoutOf, text } from "./paged-helpers.mjs";

test("the layout's elements become blocks; headers and footers stay out", () => {
  const layout = layoutOf([
    ...el("artifact", { kind: "header" }, text("Шапка", 70, 40)),
    ...el("heading", { level: 2 }, text("Заголовок", 70, 80)),
    ...el(
      "par",
      {},
      text("Текст", 70, 100),
      ...el("footnote", {}, el("pdf-marker-tag", {}, text("1", 95, 97))),
      text(".", 99, 100),
    ),
    // As Typst lays a list out: items tagged empty, markers in the list
    ...el("item", {}),
    ...el(
      "enum",
      {},
      el("pdf-marker-tag", {}, text("1.", 70, 120)),
      el("pdf-marker-tag", {}, text("раз", 84, 120)),
      el("pdf-marker-tag", {}, text("2.", 70, 134)),
      el("pdf-marker-tag", {}, text("два", 84, 134)),
    ),
    ...el(
      "table",
      {},
      el("cell", { x: 0, y: 0 }, text("a", 75, 160)),
      el("cell", { x: 1, y: 0 }, text("b", 120, 160)),
      el("cell", { x: 0, y: 1, colspan: 2 }, text("c", 75, 176)),
    ),
    ...el(
      "outline",
      { target: "heading" },
      el("heading", { level: 1 }, text("Contents", 70, 200)),
      el("entry", { level: 1 }, text("Заголовок", 70, 216)),
    ),
    ...el(
      "outline",
      { target: "figure.where(kind: image)" },
      el("heading", { level: 1 }, text("Figures", 70, 240)),
    ),
    ...el(
      "entry",
      { note: { elem: "footnote", text: "Сноска" } },
      el("pdf-marker-tag", {}, text("1", 70, 780)),
      text("Сноска", 76, 782),
    ),
    ...el("artifact", { kind: "footer" }, text("1", 297, 810)),
  ]);
  const paged = pagedLayout(layout);
  assert.deepEqual(
    paged.pages[0].artifacts.map((run) => run.text),
    ["Шапка", "1"],
  );
  const blocks = blocksFromPaged(paged);
  assert.deepEqual(
    blocks.map((block) => block.type),
    ["heading", "paragraph", "list", "table", "outline", "heading"],
  );
  const [heading, paragraph, list, table, outline, figures] = blocks;
  assert.equal(heading.level, 2);
  assert.deepEqual(paragraph.content, [
    { type: "text", text: "Текст" },
    { type: "footnote", content: [{ type: "text", text: "Сноска" }] },
    { type: "text", text: "." },
  ]);
  assert.deepEqual(list.markers, ["1.", "2."]);
  assert.deepEqual(
    list.items.map((item) => item[0].content[0].text),
    ["раз", "два"],
  );
  assert.equal(table.columns, 2);
  assert.deepEqual(
    table.rows.map((row) => row.map((cell) => cell.colspan ?? 1)),
    [[1, 1], [2]],
  );
  assert.deepEqual(outline.title, [{ type: "text", text: "Contents" }]);
  // An outline of figures is the text it prints, not a table of contents
  assert.deepEqual(figures.content, [{ type: "text", text: "Figures" }]);
});

test("words Typst broke across lines are joined without its hyphen", () => {
  const run = (value, x, y) => ({
    text: value,
    page: 1,
    x,
    y,
    width: value.length * 5,
    size: 10,
  });
  assert.equal(
    joinRuns([run("пере", 70, 100), run("­", 90, 100), run("нос и", 70, 114)]),
    "перенос и",
  );
  // A hyphen the text holds stays, without a space after it
  assert.equal(
    joinRuns([run("северо-", 70, 100), run("запад", 70, 114)]),
    "северо-запад",
  );
  assert.equal(
    joinRuns([run("один ", 70, 100), run("два", 70, 114)]),
    "один два",
  );
});

test("the printed text comes from the layout: runs, lines and the page's furniture", () => {
  const layout = pagedLayout(
    layoutOf([
      ...el("artifact", { kind: "header" }, text("Отчёт", 70, 40)),
      ...el("heading", { level: 1 }, text("Введение", 70, 80)),
      ...el(
        "par",
        {},
        text("Привет, ", 70, 100, 40),
        text("КРУПНО", 110, 100, 40),
        text(" и пере", 150, 100, 35),
        text("\u00ad", 185, 100, 3),
        text("нос ", 70, 114, 20),
        ...el("ref", {}, text("рис. 1", 90, 114, 30)),
        text(".", 120, 114, 2),
      ),
      ...el("artifact", { kind: "footer" }, text("3", 295, 800, 5)),
    ]),
  );
  assert.deepEqual(
    layout.texts.filter((piece) => piece.k === "ln").map(({ y }) => y),
    [80, 100, 114],
  );

  const node = (kind, fields) => ({ kind, fields });
  const words = node("text", { text: "Привет, " });
  const loud = node("text", { text: "крупно" });
  const broken = node("text", { text: " и перенос " });
  const root = node("sequence", {
    children: [
      node("heading", { body: node("text", { text: "Введение" }) }),
      node("par", {
        body: node("sequence", {
          children: [
            words,
            node("upper", { body: loud }),
            broken,
            node("ref", { target: "fig" }),
            node("text", { text: "." }),
          ],
        }),
      }),
    ],
  });
  const printed = printedOf(root, layout.texts, undefined, true);
  assert.equal(printed.positions.get(words).x, 70);
  // Text `upper` capitalised, and a word hyphenated across lines
  assert.deepEqual(printed.looks.get(loud), { upper: true });
  assert.equal(printed.positions.get(broken).x, 150);
  assert.deepEqual(printed.header.first, {
    content: [{ type: "text", text: "Отчёт" }],
    align: "start",
  });
  // The footer's number is the page counter: page 1 prints 3
  assert.deepEqual(printed.footer.first, {
    content: [{ type: "page-number" }],
    align: "center",
  });
});

test("the tree's text is found where it was printed, not by chance further on", () => {
  const layout = pagedLayout(
    layoutOf([
      ...el(
        "par",
        {},
        // An emoji takes two UTF-16 units; a hyphen Typst adds hangs apart
        text("🇭🇰 Lorem ", 70, 100, 40),
        text("ipsum adipisc", 110, 100, 60),
        text("\u00ad", 190, 100, 3),
        text("ing elit :", 70, 114, 40),
        text(" fin.", 110, 114, 20),
      ),
      ...el(
        "par",
        {},
        text("Lorem ipsum dolor sit amet. ".repeat(20), 70, 300, 400),
      ),
      ...el("par", {}, text("Index: Sectioning 3", 70, 600, 90)),
    ]),
  );
  const node = (kind, fields) => ({ kind, fields });
  const flag = node("text", { text: "🇭🇰" });
  const lorem = node("text", { text: "Lorem ipsum adipiscing elit" });
  const colon = node("text", { text: ":" });
  // An index entry the tree holds where the index prints it far below
  const entry = node("text", { text: "Sectioning" });
  const end = node("text", { text: "fin." });
  const root = node("par", {
    body: node("sequence", { children: [flag, lorem, colon, entry, end] }),
  });
  const printed = printedOf(root, layout.texts, undefined, true);
  assert.equal(printed.positions.get(lorem).x, 70);
  assert.equal(printed.positions.get(colon).y, 114);
  assert.equal(printed.positions.get(end).x, 110);
});
