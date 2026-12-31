import assert from "node:assert/strict";
import test from "node:test";
import { el, ir, seq, space, text } from "./to-ir-helpers.mjs";

test("groups paragraphs at parbreaks and block spacing", () => {
  const document = ir(
    space,
    text("a"),
    space,
    space,
    text("b"),
    el("parbreak"),
    text("c"),
    el("v", { amount: "1cm" }),
    text("d"),
    space,
  );
  assert.deepEqual(document.blocks, [
    { type: "paragraph", content: [{ type: "text", text: "a b" }] },
    { type: "paragraph", content: [{ type: "text", text: "c" }] },
    { type: "paragraph", content: [{ type: "text", text: "d" }] },
  ]);
  assert.equal(document.version, 0);
  assert.equal(document.meta.typstVersion, "0.15.1");
});

test("tells bullet and numbered list items apart and nests them", () => {
  const document = ir(
    el("list-item", { body: text("one") }),
    space,
    el("list-item", {
      body: seq(text("two"), space, el("enum-item", { body: text("nested") })),
    }),
    el("parbreak"),
    el("enum-item", { body: text("first") }),
  );
  assert.equal(document.blocks.length, 2);
  const [bullets, numbered] = document.blocks;
  assert.equal(bullets.type, "list");
  assert.equal(bullets.ordered, false);
  assert.equal(bullets.items.length, 2);
  assert.deepEqual(bullets.items[1][1], {
    type: "list",
    ordered: true,
    items: [
      [{ type: "paragraph", content: [{ type: "text", text: "nested" }] }],
    ],
  });
  assert.equal(numbered.ordered, true);
});

test("keeps element fields apart from the node kind", () => {
  // `figure` has its own `kind` field; it must not replace the node kind.
  const document = ir(
    el("figure", {
      kind: "code",
      body: el("raw", { text: "x = 1", block: true, lang: "py" }),
      caption: el("caption", { body: text("Listing") }),
    }),
  );
  assert.deepEqual(document.blocks, [
    {
      type: "figure",
      body: [{ type: "code-block", text: "x = 1", lang: "py" }],
      caption: [{ type: "text", text: "Listing" }],
      kind: "code",
    },
  ]);
});

test("keeps unknown inline elements as text and drops empty formatting", () => {
  const document = ir(
    text("see "),
    el("highlight", { body: text("[1]") }),
    el("strong", { body: space }),
  );
  assert.deepEqual(document.blocks, [
    { type: "paragraph", content: [{ type: "text", text: "see [1]" }] },
  ]);
});

test("splits table cells into rows by column count", () => {
  const cell = (value) => el("cell", { body: text(value) });
  const document = ir(
    el("table", {
      columns: ["auto", "auto"],
      children: [
        el("header", { children: [cell("A"), cell("B")] }),
        cell("1"),
        cell("2"),
      ],
    }),
  );
  const table = document.blocks[0];
  assert.equal(table.columns, 2);
  assert.equal(table.rows.length, 2);
  assert.equal(table.rows[1].length, 2);
});

test("lays out table cells as Typst places them", () => {
  const cell = (value, fields = {}) =>
    el("cell", { body: value === "" ? seq() : text(value), ...fields });
  const document = ir(
    el("align", {
      alignment: "center",
      body: el("table", {
        columns: ["0% + 8pt", "2fr", "auto"],
        align: "left",
        stroke: null,
        inset: { left: "0% + 0pt", right: "0% + 0pt" },
        children: [
          cell("Title", { colspan: 3 }),
          cell("", { colspan: 2 }),
          cell("Name", { align: "right" }),
          el("hline", { start: 0, end: 2 }),
          cell("tall", { rowspan: 2, align: "bottom" }),
          cell("b"),
          cell("c"),
          cell("d"),
          cell("e"),
        ],
      }),
    }),
    el("align", {
      alignment: "center + horizon",
      body: seq(
        text("a"),
        space,
        el("linebreak"),
        space,
        text("b"),
        space,
        el("linebreak"),
      ),
    }),
  );
  const [table, paragraph] = document.blocks;
  const at = (row) =>
    table.rows[row].map((item) => item.content[0]?.content[0]?.text ?? "");
  assert.deepEqual([0, 1, 2, 3].map(at), [
    ["Title"],
    ["", "Name"],
    ["tall", "b", "c"],
    ["d", "e"],
  ]);
  assert.equal(table.rows[0][0].colspan, 3);
  assert.equal(table.rows[2][0].rowspan, 2);
  // The cell's own alignment, the table's, and vertical ones apart
  assert.equal(table.rows[1][1].align, "right");
  assert.equal(table.rows[2][1].align, "left");
  assert.equal(table.rows[2][0].valign, "bottom");
  assert.equal(table.rows[1][1].content[0].align, "right");
  assert.equal(table.borders, false);
  assert.deepEqual(table.rules, [{ y: 2, start: 0, end: 2 }]);
  assert.deepEqual(table.widths, [
    { kind: "length", pt: 8, ratio: 0 },
    { kind: "fr", fr: 2 },
    { kind: "auto" },
  ]);
  assert.deepEqual(table.inset, { top: 5, right: 0, bottom: 5, left: 0 });
  // Lines start and end without the spaces around a break
  assert.deepEqual(paragraph, {
    type: "paragraph",
    content: [
      { type: "text", text: "a" },
      { type: "line-break" },
      { type: "text", text: "b" },
    ],
    align: "center",
  });
});

test("draws lines around table cells but not around grid cells", () => {
  const document = ir(
    el("table", { children: [el("cell", { body: text("x") })] }),
    el("grid", { children: [el("cell", { body: text("y") })] }),
  );
  assert.equal(document.blocks[0].borders, undefined);
  assert.deepEqual(document.blocks[0].inset, {
    top: 5,
    right: 5,
    bottom: 5,
    left: 5,
  });
  assert.equal(document.blocks[1].borders, false);
  assert.deepEqual(document.blocks[1].inset, {
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  });
});

test("keeps the outline and headings left out of it", () => {
  const document = ir(
    el("outline"),
    el("outline", { title: text("Contents"), depth: 2 }),
    el("heading", { depth: 1, body: text("Abstract"), outlined: false }),
    el("heading", { depth: 1, body: text("Intro"), outlined: true }),
  );
  assert.deepEqual(document.blocks, [
    { type: "outline" },
    {
      type: "outline",
      title: [{ type: "text", text: "Contents" }],
      depth: 2,
    },
    {
      type: "heading",
      level: 1,
      content: [{ type: "text", text: "Abstract" }],
      outlined: false,
    },
    { type: "heading", level: 1, content: [{ type: "text", text: "Intro" }] },
  ]);
});

test("writes matrices, vectors, cases and scripts as Typst math", () => {
  const sym = (value) => el("symbol", { text: value });
  const equation = (body) => el("equation", { block: true, body });
  const document = ir(
    equation(
      el("mat", {
        rows: [
          [text("1"), text("2")],
          [text("3"), text("4")],
        ],
      }),
    ),
    equation(el("vec", { children: [sym("a"), sym("b")] })),
    equation(el("cases", { children: [text("1"), text("0")] })),
    equation(el("binom", { upper: sym("n"), lower: [sym("k")] })),
    equation(el("root", { index: text("3"), radicand: sym("x") })),
    equation(el("attach", { base: sym("f"), tr: el("primes", { count: 2 }) })),
    equation(el("attach", { base: sym("x"), b: text("1"), t: text("2") })),
    equation(el("attach", { base: sym("A"), tl: text("1"), br: text("2") })),
  );
  assert.deepEqual(
    document.blocks.map((block) => block.math.text),
    [
      "mat(1, 2; 3, 4)",
      "vec(a, b)",
      "cases(1, 0)",
      "binom(n, k)",
      "root(3, x)",
      "f′′",
      "x_1^2",
      "attach(A, tl: 1, br: 2)",
    ],
  );
});

test("keeps the structure of formulas", () => {
  const sym = (value) => el("symbol", { text: value });
  const atom = (value) => ({ kind: "atom", text: value });
  const equation = (body) => el("equation", { block: true, body });
  const document = ir(
    // f(x) = ...: `lr` keeps its delimiters as children
    equation(
      seq(
        sym("f"),
        el("lr", { body: seq(sym("("), sym("x"), sym(")")) }),
        space,
        sym("="),
        space,
        el("cases", {
          children: [seq(text("1"), space, text("если"))],
        }),
      ),
    ),
    equation(el("mat", { rows: [[text("1")]], delim: "[" })),
    equation(el("vec", { children: [sym("a")], delim: null })),
    equation(el("underbrace", { body: sym("a"), annotation: text("сумма") })),
    equation(seq(sym("a"), el("align-point"), sym("="), el("linebreak"))),
  );
  assert.deepEqual(
    document.blocks.map((block) => block.math.expr),
    [
      {
        kind: "row",
        children: [
          atom("f"),
          { kind: "delimited", open: "(", close: ")", body: atom("x") },
          atom("="),
          {
            kind: "matrix",
            rows: [
              [
                {
                  kind: "row",
                  children: [
                    atom("1"),
                    // Spaces next to quoted text are part of the text
                    { kind: "atom", text: " если", upright: true },
                  ],
                },
              ],
            ],
            open: "{",
            close: "",
            align: "left",
          },
        ],
      },
      {
        kind: "matrix",
        rows: [[atom("1")]],
        open: "[",
        close: "]",
        align: "center",
      },
      {
        kind: "matrix",
        rows: [[atom("a")]],
        open: "",
        close: "",
        align: "center",
      },
      {
        kind: "brace",
        position: "under",
        char: "⏟",
        body: atom("a"),
        annotation: { kind: "atom", text: "сумма", upright: true },
      },
      {
        kind: "row",
        children: [
          atom("a"),
          { kind: "align-point" },
          atom("="),
          { kind: "line-break" },
        ],
      },
    ],
  );
});
