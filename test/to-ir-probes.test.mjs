import assert from "node:assert/strict";
import test from "node:test";
import { toIr } from "@typslate/core";
import { el, irWithProbes, seq, space, text } from "./to-ir-helpers.mjs";

test("takes reference and citation text from the probes", () => {
  const t = (s) => ({ k: "t", s });
  const rt = (s) => ({ k: "rt", s });
  const document = irWithProbes(
    [
      // The outline repeats a heading that cites `a`
      { k: "outline" },
      { k: "ref", target: "a" },
      { k: "cite", key: "<a>" },
      t("[9]"),
      rt("[9]"),
      { k: "/cite" },
      { k: "/ref" },
      { k: "/outline" },
      // `@a @b`: the group is printed at its first key
      { k: "ref", target: "a" },
      { k: "cite", key: "<a>" },
      t("[1, 2]"),
      rt("[1, 2]"),
      { k: "/cite" },
      { k: "/ref" },
      { k: "ref", target: "b" },
      { k: "cite", key: "<b>" },
      { k: "/cite" },
      { k: "/ref" },
      { k: "cite", key: "<b>" },
      t("[2]"),
      { k: "/cite" },
      { k: "ref", target: "fig" },
      rt("Рис."),
      rt(" "),
      rt("1"),
      { k: "/ref" },
    ],
    el("ref", { target: "<a>" }),
    space,
    el("ref", { target: "<b>" }),
    text(" and "),
    el("cite", { key: "<b>" }),
    space,
    el("ref", { target: "<fig>" }),
    space,
    el("ref", { target: "<unseen>" }),
  );
  assert.deepEqual(document.blocks[0].content, [
    { type: "ref", target: "a", text: "[1, 2]" },
    { type: "ref", target: "b", text: "" },
    { type: "text", text: " and " },
    { type: "ref", target: "b", text: "[2]" },
    { type: "text", text: " " },
    { type: "ref", target: "fig", text: "Рис. 1" },
    { type: "text", text: " " },
    { type: "ref", target: "unseen" },
  ]);
});

test("takes numbers, caption prefixes and list markers from the probes", () => {
  const document = irWithProbes(
    [
      { k: "enum", markers: ["а)", "б)"] },
      { k: "caption" },
      { k: "ct", s: "Рисунок 1 — " },
      { k: "ct", s: "Схема" },
      { k: "/caption" },
      {
        k: "numbers",
        headings: [
          // Seen by the query only, as content a template adds in `context`
          { body: { func: "text", text: "Добавленный" }, number: "9" },
          { body: { func: "text", text: "Intro" }, number: "1" },
          { body: { func: "text", text: "Other" }, number: "А", label: "app" },
        ],
        equations: [
          {
            number: {
              func: "sequence",
              children: [{ func: "text", text: "(1)" }],
            },
          },
        ],
        "outline-titles": [{ func: "text", text: "Содержание" }],
      },
    ],
    el("outline"),
    el("heading", { depth: 1, body: text("Intro") }),
    { ...el("heading", { depth: 1, body: text("Renamed") }), label: "<app>" },
    el("enum-item", { body: text("one") }),
    el("enum-item", { body: text("two") }),
    el("parbreak"),
    el("equation", { block: true, body: text("x") }),
    el("figure", {
      body: el("image", { source: "a.png" }),
      caption: el("caption", { body: text("Схема") }),
    }),
  );
  const [outline, intro, appendix, list, equation, figure] = document.blocks;
  assert.deepEqual(outline.title, [{ type: "text", text: "Содержание" }]);
  assert.equal(intro.number, "1");
  assert.equal(appendix.number, "А");
  assert.deepEqual(list.markers, ["а)", "б)"]);
  assert.equal(equation.number, "(1)");
  assert.equal(figure.captionPrefix, "Рисунок 1 — ");
});

test("reads numbered and unnumbered bibliographies from the probes", () => {
  const t = (s) => ({ k: "t", s });
  const document = irWithProbes(
    [
      { k: "bibliography" },
      { k: "heading" },
      { k: "block" },
      t("Sources"),
      { k: "/heading" },
      { k: "block" },
      { k: "cell", x: 0, y: 0 },
      t("1."),
      { k: "cell", x: 1, y: 0 },
      t("Ivanov I. Book. "),
      { k: "link", dest: "https://example.com" },
      t("https://example.com"),
      { k: "/link" },
      { k: "cell", x: 0, y: 1 },
      t("2."),
      { k: "cell", x: 1, y: 1 },
      t("Smith J. Paper."),
      { k: "/bibliography" },
      { k: "bibliography" },
      { k: "block" },
      t("Doe, J. (2021). "),
      { k: "emph" },
      t("Title"),
      { k: "/emph" },
      t("."),
      { k: "block" },
      t("Roe, R. (2020)."),
      { k: "/bibliography" },
    ],
    el("bibliography", { sources: ["refs.bib"] }),
    el("bibliography", { sources: ["more.bib"] }),
  );
  assert.deepEqual(document.blocks, [
    {
      type: "bibliography",
      title: [{ type: "text", text: "Sources" }],
      entries: [
        {
          prefix: "1.",
          content: [
            { type: "text", text: "Ivanov I. Book. " },
            {
              type: "link",
              url: "https://example.com",
              content: [{ type: "text", text: "https://example.com" }],
            },
          ],
        },
        { prefix: "2.", content: [{ type: "text", text: "Smith J. Paper." }] },
      ],
    },
    {
      type: "bibliography",
      entries: [
        {
          content: [
            { type: "text", text: "Doe, J. (2021). " },
            { type: "emph", content: [{ type: "text", text: "Title" }] },
            { type: "text", text: "." },
          ],
        },
        { content: [{ type: "text", text: "Roe, R. (2020)." }] },
      ],
    },
  ]);
});

test("takes what context blocks and page footers print from the printed text", () => {
  const page = {
    width: 595,
    height: 842,
    margin: { top: 57, right: 57, bottom: 57, left: 85 },
  };
  const at = (s, pageNumber, y, al = "left") => ({
    k: "t",
    s,
    al,
    page: pageNumber,
    x: 85,
    y,
    n: pageNumber,
  });
  const document = toIr({
    root: seq(
      text("Подпись"),
      space,
      el("context"),
      el("parbreak"),
      text("Конец"),
    ),
    probes: [
      { k: "par-style", size: 14, page },
      { k: "par-style", size: 14, page },
    ],
    texts: [
      at("Подпись", 1, 100),
      at("подпись,", 1, 120, "center"),
      at("дата", 1, 120, "center"),
      at("Город", 1, 810, "center"),
      at("2022", 1, 810, "center"),
      { k: "heading", page: 2, x: 85, y: 57 },
      at("КОНЕЦ", 2, 100),
      at("2", 2, 810, "center"),
      at("3", 3, 810, "center"),
    ],
    typstVersion: "0.15.1",
    sourcePath: "/doc.typ",
  });
  // The context's text sits between the tree's own pieces; case is ignored
  assert.deepEqual(document.blocks[0].content, [
    { type: "text", text: "Подпись подпись, дата" },
  ]);
  // The page number becomes a field; the title page keeps its own footer
  assert.deepEqual(document.footer, {
    rest: { content: [{ type: "page-number" }], align: "center" },
    first: { content: [{ type: "text", text: "Город 2022" }], align: "center" },
  });
  assert.equal(document.header, undefined);
});
