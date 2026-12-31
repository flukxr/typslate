import assert from "node:assert/strict";
import test from "node:test";
import { el, irWithProbes, text } from "./to-ir-helpers.mjs";

test("takes the style most paragraphs and headings share", () => {
  const page = {
    width: 595.28,
    height: 841.89,
    margin: { top: 56.69, right: 42.52, bottom: 56.69, left: 85.04 },
  };
  const par = (size, extra = {}) => ({
    k: "par-style",
    fonts: ["times new roman"],
    size,
    weight: "regular",
    "line-height": 9.21,
    align: "start",
    justify: true,
    page,
    ...extra,
  });
  const heading = (body, align) => ({
    k: "heading-style",
    level: 1,
    body: { func: "text", text: body },
    size: 14,
    weight: "bold",
    align,
    indent: 0,
    "page-top": true,
  });
  const document = irWithProbes(
    [
      heading("Введение", "center"),
      par(14),
      // Outline entries are Typst's own paragraphs, not the document's
      { k: "outline" },
      par(10),
      par(10),
      par(10),
      { k: "/outline" },
      // Nor are a bibliography's, where a layout adapter reads the rest
      { k: "bibliography-span" },
      par(9),
      par(9),
      par(9),
      par(9),
      { k: "/bibliography-span" },
      par(12),
      par(14),
      heading("Обзор", "center"),
      heading("Итоги", "left"),
    ],
    el("heading", { body: text("Введение"), depth: 1 }),
    el("heading", { body: text("Обзор"), depth: 1 }),
    el("heading", { body: text("Итоги"), depth: 1 }),
  );
  assert.deepEqual(document.style, {
    page,
    body: {
      fonts: ["times new roman"],
      size: 14,
      weight: 400,
      lineHeight: 9.21,
      align: "start",
      justify: true,
    },
    headings: [
      {
        level: 1,
        size: 14,
        weight: 700,
        align: "center",
        indent: 0,
        startsPage: true,
      },
    ],
  });
  const headings = document.blocks.filter((block) => block.type === "heading");
  assert.deepEqual(
    headings.map((block) => block.style),
    [undefined, undefined, { align: "left" }],
  );
});

test("takes the style of headings the probe did not reach from the layout", () => {
  const page = {
    width: 595.28,
    height: 841.89,
    margin: { top: 56.69, right: 42.52, bottom: 56.69, left: 85.04 },
  };
  const probed = (body) => ({
    k: "heading-style",
    level: 1,
    body: { func: "text", text: body },
    fonts: ["times new roman"],
    size: 14,
    weight: "bold",
    align: "center",
    indent: 0,
    "page-top": true,
  });
  // A heading a template replaced, printed in the middle at the top of a page
  const laid = (text, extra = {}) => ({
    k: "laid-heading",
    level: 1,
    text,
    font: "lato",
    size: 20,
    weight: 700,
    x: 85.04,
    y: 56.69,
    page: 1,
    lines: [{ text, page: 1, y: 70, size: 20, left: 284.04, right: 354.12 }],
    ...extra,
  });
  const document = irWithProbes(
    [
      { k: "par-style", fonts: ["times new roman"], size: 12, page },
      probed("Обзор"),
      // The layout's records come after the probes', in the layout's order
      laid("Введение"),
      laid("Обзор"),
      laid("Итоги", {
        x: 105.04,
        y: 300,
        lines: [
          {
            text: "Итоги",
            page: 1,
            y: 314,
            size: 20,
            left: 105.04,
            right: 160,
          },
        ],
      }),
      laid("Выводы"),
    ],
    el("heading", { body: text("Введение"), depth: 1 }),
    el("heading", { body: text("Обзор"), depth: 1 }),
    el("heading", { body: text("Итоги"), depth: 1 }),
    el("heading", { body: text("Выводы"), depth: 1 }),
  );
  assert.deepEqual(document.style.headings, [
    {
      level: 1,
      fonts: ["lato"],
      size: 20,
      weight: 700,
      align: "center",
      indent: 0,
      startsPage: true,
      // Its words are whole in what was printed
      hyphenate: false,
    },
  ]);
  // Each heading keeps what sets it apart from the rest of its level
  const headings = document.blocks.filter((block) => block.type === "heading");
  assert.deepEqual(
    headings.map((block) => block.style),
    [
      undefined,
      { fonts: ["times new roman"], size: 14 },
      { align: "start", indent: 20 },
      undefined,
    ],
  );
});
