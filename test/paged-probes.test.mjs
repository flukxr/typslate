import assert from "node:assert/strict";
import test from "node:test";
import { pagedLayout } from "../packages/core/dist/reader/paged.js";
import { el, id, layoutOf, text } from "./paged-helpers.mjs";

test("references and citations are read from what the layout printed", () => {
  const { probes } = pagedLayout(
    layoutOf([
      ...el(
        "par",
        {},
        text("См. ", 70, 80),
        el("ref", { target: "<intro>" }, text("Section", 90, 80)),
        text(" и ", 125, 80),
        // A citation the reference prints, and the second reference of a
        // group that prints nothing of its own
        el(
          "ref",
          { target: "<knuth>" },
          el("cite", { key: "<knuth>" }, text("[1], [2]", 140, 80)),
        ),
        el("ref", { target: "<lamport>" }, el("cite", { key: "<lamport>" })),
        el("cite", { key: "<lamport>" }, text("[2,", 520, 80)),
      ),
      ...el(
        "outline",
        { target: "heading" },
        el("ref", { target: "<x>" }, text("1", 500, 120)),
      ),
      ...el(
        "artifact",
        { kind: "header" },
        el("ref", { target: "<y>" }, text("2", 500, 40)),
      ),
    ]),
  );
  assert.deepEqual(probes, [
    { k: "ref", target: "<intro>" },
    { k: "rt", s: "Section" },
    { k: "/ref" },
    { k: "ref", target: "<knuth>" },
    { k: "rt", s: "[1], [2]" },
    { k: "/ref" },
    { k: "ref", target: "<lamport>" },
    { k: "/ref" },
    { k: "cite", key: "<lamport>" },
    { k: "t", s: "[2," },
    { k: "/cite" },
  ]);
});

test("enum markers are read as the layout printed them, outer enum first", () => {
  const marker = (...items) => el("pdf-marker-tag", {}, ...items);
  const { probes } = pagedLayout(
    layoutOf([
      ...el(
        "enum",
        {},
        marker(text("1)", 70, 80)),
        marker(text("один", 85, 80)),
        marker(text("2)", 70, 95)),
        marker(
          text("два", 85, 95),
          el(
            "enum",
            {},
            marker(text("a)", 85, 110)),
            marker(text("вложенный", 100, 110)),
          ),
        ),
      ),
      ...el(
        "list",
        {},
        marker(text("•", 70, 125)),
        marker(text("пункт", 85, 125)),
      ),
      ...el(
        "artifact",
        { kind: "header" },
        el(
          "enum",
          {},
          marker(text("1.", 70, 40)),
          marker(text("шапка", 85, 40)),
        ),
      ),
    ]),
  );
  assert.deepEqual(
    probes.filter((probe) => probe.k === "enum"),
    [
      { k: "enum", markers: ["1)", "2)"] },
      { k: "enum", markers: ["a)"] },
    ],
  );
  // Where the marker and the text of each list's first item start
  assert.deepEqual(
    probes.filter((probe) => probe.k === "list-at"),
    [
      { ordered: true, items: 2, marker: 70, text: 85, y: 80 },
      { ordered: true, items: 1, marker: 85, text: 100, y: 110 },
      { ordered: false, items: 1, marker: 70, text: 85, y: 125 },
    ].map((record) => ({ k: "list-at", page: 1, ...record })),
  );
});

test("figure captions are read from the layout, aligned as their lines sit", () => {
  const caption = (fields, ...items) =>
    el(
      "caption",
      { separator: { elem: "text", text: ": " }, ...fields },
      ...items,
    );
  const figure = (x, ...items) => {
    const at = id();
    return [
      { t: "start", elem: "figure", id: at, x, y: 0, fields: {} },
      ...items.flat(),
      { t: "end", id: at },
    ];
  };
  const { probes } = pagedLayout(
    layoutOf([
      // One line in the middle of its block, an equation in it a gap
      ...figure(
        70,
        caption(
          { position: "bottom" },
          text("Рис. 1: ", 250, 100, 40),
          text("Схема ", 290, 100, 30),
          el("equation", {}, text("𝑥", 320, 100, 5)),
        ),
      ),
      // Lines that start together, at the figure's edge
      ...figure(
        70,
        caption(
          { position: "top" },
          text("Рис. 2: длинная подпись", 70, 140, 450),
          text("на две строки", 70, 154, 80),
        ),
      ),
      // Lines centred on one another
      ...figure(
        70,
        caption(
          {},
          text("Рис. 3: первая строка", 100, 200, 400),
          text("вторая", 270, 214, 60),
        ),
      ),
      ...el(
        "outline",
        { target: "figure" },
        caption({}, text("Рис. 1", 70, 300)),
      ),
    ]),
  );
  assert.deepEqual(probes, [
    { k: "caption", separator: ": ", position: "bottom", align: "center" },
    { k: "ct", s: "Рис. 1: Схема \uFFFC" },
    { k: "/caption" },
    {
      k: "caption",
      separator: ": ",
      position: "top",
      align: "start",
      hyphenated: false,
      pitch: 14,
    },
    { k: "ct", s: "Рис. 2: длинная подпись на две строки" },
    { k: "/caption" },
    {
      k: "caption",
      separator: ": ",
      align: "center",
      hyphenated: false,
      pitch: 14,
    },
    { k: "ct", s: "Рис. 3: первая строка вторая" },
    { k: "/caption" },
  ]);
});

test("bibliographies are read from the layout, by cells or by entry markers", () => {
  const marker = (...items) => el("pdf-marker-tag", {}, ...items);
  const { probes } = pagedLayout(
    layoutOf([
      // A numbered style: grid rows of a label and an entry
      ...el(
        "bibliography",
        {},
        el("heading", { level: 1 }, text("Литература", 70, 80)),
        marker(
          el("cell", { x: 0, y: 0 }, marker(text("[1]", 70, 100))),
          el(
            "cell",
            { x: 1, y: 0 },
            marker(
              text("Кнут Д. Искусство", 90, 100, 100),
              // The entry goes on to the next line
              text("программирования. ", 90, 114, 100),
              el("emph", {}, text("Т. 1", 190, 114, 20)),
            ),
          ),
        ),
      ),
      // Another style: one marker for the entries, one for each entry
      ...el(
        "bibliography",
        {},
        marker(
          marker(
            text("Knuth, D. ", 70, 200, 50),
            el(
              "link",
              { dest: "https://example.org" },
              text("https://example.org", 120, 200, 80),
            ),
          ),
          marker(el("strong", {}, text("Lamport", 70, 214, 40))),
        ),
      ),
    ]),
  );
  assert.deepEqual(probes, [
    { k: "bibliography" },
    { k: "heading" },
    { k: "t", s: "Литература" },
    { k: "/heading" },
    { k: "cell", x: 0, y: 0 },
    { k: "t", s: "[1]" },
    { k: "cell", x: 1, y: 0 },
    { k: "t", s: "Кнут Д. Искусство" },
    { k: "t", s: " программирования. " },
    { k: "emph" },
    { k: "t", s: "Т. 1" },
    { k: "/emph" },
    { k: "/bibliography" },
    { k: "bibliography" },
    { k: "block" },
    { k: "t", s: "Knuth, D. " },
    { k: "link", dest: "https://example.org" },
    { k: "t", s: "https://example.org" },
    { k: "/link" },
    { k: "block" },
    { k: "strong" },
    { k: "t", s: "Lamport" },
    { k: "/strong" },
    { k: "/bibliography" },
    { k: "links", plain: true },
  ]);
});

test("a bibliography's URLs broken after a slash join without a space", () => {
  const { probes } = pagedLayout(
    layoutOf([
      ...el(
        "bibliography",
        {},
        // A show rule that prints the title as a heading of its own
        el(
          "heading",
          { level: 1 },
          el("heading", { level: 1 }),
          text("Bibliography", 70, 80),
        ),
        el(
          "pdf-marker-tag",
          {},
          el(
            "pdf-marker-tag",
            {},
            el(
              "link",
              { dest: "https://doi.org/10.1090/S0025" },
              text("10.1090/", 400, 100, 40),
              text("S0025", 70, 114, 30),
            ),
            text(" and ", 100, 114, 20),
            text("https://a.org/\u200b", 120, 114, 400),
            text("w/x", 70, 128, 20),
          ),
        ),
      ),
    ]),
  );
  assert.deepEqual(probes, [
    { k: "bibliography" },
    { k: "heading" },
    { k: "t", s: "Bibliography" },
    { k: "/heading" },
    { k: "block" },
    { k: "link", dest: "https://doi.org/10.1090/S0025" },
    { k: "t", s: "10.1090/" },
    { k: "t", s: "S0025" },
    { k: "/link" },
    { k: "t", s: " and " },
    { k: "t", s: "https://a.org/\u200b" },
    { k: "t", s: "w/x" },
    { k: "/bibliography" },
    { k: "links", plain: true },
  ]);
});

test("headings report how they were printed, apart from the outline's", () => {
  const { probes } = pagedLayout(
    layoutOf([
      ...el(
        "outline",
        { target: "heading" },
        el(
          "heading",
          { level: 1, body: { text: "Содержание" } },
          text("Содержание", 70, 85),
        ),
      ),
      {
        t: "start",
        elem: "heading",
        id: "h1",
        x: 70.87,
        y: 70.87,
        fields: {
          level: 1,
          body: { elem: "text", text: "Введение" },
          label: "<intro>",
        },
      },
      // A heading a show rule prints inside the heading
      ...el("heading", { level: 1 }),
      { ...text("1", 70.87, 85, 12, 20), font: "Lato", weight: 700 },
      { ...text("Введение", 92, 85, 80, 20), font: "Lato", weight: 700 },
      { t: "end", id: "h1" },
    ]),
  );
  assert.deepEqual(probes, [
    {
      k: "laid-heading",
      id: "h1",
      level: 1,
      text: "Введение",
      label: "<intro>",
      font: "lato",
      size: 20,
      weight: 700,
      x: 70.87,
      y: 70.87,
      page: 1,
      lines: [
        {
          text: "1 Введение",
          page: 1,
          y: 85,
          left: 70.87,
          right: 172,
          size: 20,
          weight: 700,
          fill: "#000000",
        },
      ],
    },
  ]);
});

test("rows of an outline are read without a leader too", () => {
  const entry = (level, to, y, ...items) =>
    el(
      "entry",
      { level },
      el("link", {}, ...items, {
        t: "link",
        to: { id: to },
        x: 70,
        y: y - 8,
        w: 450,
        h: 10,
      }),
    );
  const { probes } = pagedLayout(
    layoutOf([
      ...el(
        "outline",
        { target: "heading" },
        el("heading", {}, text("Contents", 70, 60)),
        // A chapter, its page number at the end of the line
        entry(
          1,
          "one",
          80,
          text("1", 70, 80),
          text("Layout", 85, 80),
          text("4", 515, 80, 5),
        ),
        entry(
          2,
          "cover",
          95,
          text("1.1", 70, 95),
          text("Cover", 95, 95),
          el("repeat", {}, text(".", 130, 95), text(".", 500, 95)),
          text("5", 515, 95, 5),
        ),
        // One a template prints without its page
        entry(1, "year", 110, text("2", 70, 110), text("In 2027", 85, 110)),
        // Its number and its text led to by links of their own
        el(
          "entry",
          { level: 1 },
          el("link", {}, text("3", 70, 125), {
            t: "link",
            to: { id: "two" },
            x: 70,
            y: 117,
            w: 5,
            h: 10,
          }),
          el("link", {}, text("Close", 85, 125), {
            t: "link",
            to: { id: "two" },
            x: 85,
            y: 117,
            w: 25,
            h: 10,
          }),
          text("9", 515, 125, 5),
        ),
      ),
    ]),
  );
  const [contents] = probes.filter((probe) => probe.k === "contents");
  assert.deepEqual(
    contents.rows.map(({ to, level, text }) => ({ to, level, text })),
    [
      { to: "one", level: 1, text: "1 Layout" },
      { to: "cover", level: 2, text: "1.1 Cover" },
      { to: "year", level: 1, text: "2 In 2027" },
      { to: "two", level: 1, text: "3 Close" },
    ],
  );
  assert.equal(contents.rows[0].lines[0].right, 115);
  assert.deepEqual(
    contents.head.map((line) => line.text),
    ["Contents"],
  );
});
