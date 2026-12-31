/** What `layout` and `context` blocks print, which the layout alone tells. */
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { Journal } from "@typslate/core";
import { sampleProject } from "./helpers.mjs";
import { needsAdapter, readDocument } from "./pipeline-helpers.mjs";

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"/>';

/** A document, with what was noted of it. */
async function read(t, ...lines) {
  const { dir } = await sampleProject(t);
  await writeFile(path.join(dir, "mark.svg"), SVG);
  const input = path.join(dir, "laid-out.typ");
  await writeFile(input, [...lines, ""].join("\n"));
  const journal = new Journal();
  const { blocks } = await readDocument(input, { journal });
  return {
    blocks: blocks.map(shortOf),
    aligns: blocks.map(({ align }) => align),
    notes: journal.diagnostics.map(({ code, element }) => [code, element]),
  };
}

/** Inlines in short: what is not plain text in brackets of its own. */
const lineOf = (inlines) =>
  inlines
    .map((inline) => {
      const content = inline.content ? lineOf(inline.content) : inline.text;
      switch (inline.type) {
        case "text":
          return inline.text;
        case "styled": {
          const { bold, italic } = inline.style;
          const mark = (bold ? "*" : "") + (italic ? "_" : "");
          return mark + content + [...mark].reverse().join("");
        }
        case "link":
          return `${content}<${inline.url}>`;
        case "footnote":
          return `{${content}}`;
        default:
          return `[${inline.type}]`;
      }
    })
    .join("");

/** A block in short: a paragraph as its text, others after their type. */
function shortOf(block) {
  switch (block.type) {
    case "paragraph":
      return lineOf(block.content);
    case "heading":
      return ["heading", block.level, lineOf(block.content)];
    case "list":
      return ["list", ...block.items.map((item) => item.map(shortOf))];
    case "table":
      return [
        "table",
        ...block.rows.map((row) =>
          row.map(({ content }) => content.map(shortOf).join("|")),
        ),
      ];
    case "figure":
      return [
        "figure",
        ...block.body.map(shortOf),
        lineOf(block.caption ?? []),
      ];
    default:
      return [block.type];
  }
}

const inLayout = (name, run) => test(name, { skip: needsAdapter }, run);

inLayout("a layout block is read as what it prints", async (t) => {
  const { blocks, notes } = await read(
    t,
    "Text before.",
    "",
    "#layout(size => [",
    "  Half is #calc.round(size.width.pt() / 2) points, *bold* and _italic_,",
    '  a #link("https://example.com")[link] and $x^2$#footnote[A note].',
    "",
    "  == Inner",
    "",
    "  $ E = m c^2 $",
    "",
    "  - one",
    "  - two",
    "",
    '  #image("mark.svg", width: 50%)',
    "",
    "  #figure(table(columns: 2)[a][b][c][d], caption: [Letters])",
    "])",
    "",
    "Text after.",
    "",
    "- its own",
  );
  assert.deepEqual(blocks, [
    "Text before.",
    "Half is 227 points, *bold* and _italic_, a link<https://example.com> and [math]{A note}.",
    ["heading", 2, "Inner"],
    ["math-block"],
    ["list", ["one"], ["two"]],
    ["image"],
    ["figure", ["table", ["a", "b"], ["c", "d"]], "Letters"],
    "Text after.",
    ["list", ["its own"]],
  ]);
  assert.deepEqual(notes, [["read-from-layout", "layout"]]);
});

inLayout("a context block is read as what it prints", async (t) => {
  const { blocks, notes } = await read(
    t,
    '#let total = counter("parts")',
    "#total.step()",
    "Printed: #context total.display() of #context [*#total.final().first()*]. End.",
    "",
    "#context list([one], [two])",
    "",
    "#context if total.get().first() > 5 [Never printed]",
    "#context {",
    "  [First part.]",
    "  parbreak()",
    "  [Second part.]",
    "}",
  );
  assert.deepEqual(blocks, [
    "Printed: 1 of *1*. End.",
    ["list", ["one"], ["two"]],
    "First part.",
    "Second part.",
  ]);
  assert.deepEqual(notes, []);
});

inLayout("blocks that print the same each keep their place", async (t) => {
  const { blocks } = await read(
    t,
    "First #context [same] word#footnote[Note #context [same] here].",
    "",
    "#context [same]",
    "",
    "#context none",
    "",
    "- item #context [same]",
    "- #context [same] item",
    "",
    "#figure(rect[A], caption: [Of #context [same] kind], placement: bottom)",
    "",
    "Last #context [same].",
  );
  assert.deepEqual(
    blocks.map((block) =>
      block[0] === "figure" ? ["figure", block.at(-1)] : block,
    ),
    [
      "First same word{Note same here}.",
      "same",
      ["list", ["item same"], ["same item"]],
      ["figure", "Of same kind"],
      "Last same.",
    ],
  );
});

inLayout(
  "a heading from a context block has the look of its style",
  async (t) => {
    const { blocks } = await read(
      t,
      '#set heading(numbering: "1.")',
      "#show heading: set text(fill: blue)",
      "= Written",
      "Text.",
      "= #context [Printed] title",
      "Text.",
    );
    assert.deepEqual(
      blocks.filter(([type]) => type === "heading"),
      [
        ["heading", 1, "Written"],
        ["heading", 1, "Printed title"],
      ],
    );
  },
);

inLayout("a figure that floats takes no text of another", async (t) => {
  const { blocks } = await read(
    t,
    "#set page(columns: 2)",
    "#set figure(placement: auto)",
    "#let printed(it) = context it",
    "#lorem(60) #printed[one].",
    "",
    "#figure(table(columns: 2)[a][#printed[b]], caption: [All #printed[data]])",
    "",
    "#lorem(60) #printed[two].",
    "",
    "#figure(rect[c #printed[d]], caption: [#printed[Scheme] here])",
    "",
    "#lorem(60) #printed[three].",
    "",
    "#figure(table(columns: 2)[a][#printed[e]], caption: printed[Values])",
  );
  assert.deepEqual(
    blocks.map((block) =>
      typeof block === "string" ? block.slice(-6) : block,
    ),
    [
      ". one.",
      ["figure", ["table", ["a", "b"]], "All data"],
      ". two.",
      ["figure", "c d", "Scheme here"],
      "three.",
      ["figure", ["table", ["a", "e"]], "Values"],
    ],
  );
});

inLayout(
  "a theorem that starts with a context block keeps its name",
  async (t) => {
    const { blocks, notes } = await read(
      t,
      "#let theorem(body) = figure(",
      '  kind: "theorem", supplement: [Theorem], numbering: "1", body,',
      ")",
      '#show figure.where(kind: "theorem"): it => block[',
      "  *#it.supplement #context it.counter.display(it.numbering).* #it.body",
      "]",
      "#theorem[Written as text.]",
      "",
      "#theorem[#context [Printed] by a block.]",
    );
    assert.deepEqual(blocks, [
      ["figure", "*Theorem 1.* Written as text.", ""],
      ["figure", "*Theorem 2.* Printed by a block.", ""],
    ]);
    assert.deepEqual(notes, []);
  },
);

inLayout(
  "a block a show rule draws around another holds it once",
  async (t) => {
    const { blocks } = await read(
      t,
      "#show heading: it => context { [§ ]; it.body }",
      "#show strong: it => context it",
      "#show footnote.entry: it => context it",
      "= Title #context [printed] here",
      "Some *bold #context [printed] text*.#footnote[A #context [printed] note]",
    );
    assert.deepEqual(blocks, [
      ["heading", 1, "Title printed here"],
      "Some [strong].{A printed note}",
    ]);
  },
);

inLayout(
  "footnotes, tables and lines of context blocks are kept",
  async (t) => {
    const { blocks } = await read(
      t,
      "#context [Name: One \\ Date: Two]",
      "",
      "See#context footnote[Printed *here*] this.",
      "",
      "#context table(columns: 3, table.cell(rowspan: 2)[tall], [1], [2], [3], [4])",
      "",
      "#context terms(terms.item([First], [one]), terms.item([Second], [two]))",
    );
    assert.deepEqual(blocks, [
      "Name: One[line-break]Date: Two",
      "See{Printed *here*} this.",
      ["table", ["tall", "1", "2"], ["3", "4"]],
      "*First* one",
      "*Second* two",
    ]);
  },
);

inLayout("quotation marks beside a context block are as printed", async (t) => {
  const { blocks } = await read(
    t,
    '#set text(lang: "de")',
    'Ein "#context [Wort]" und "noch eins".',
  );
  assert.deepEqual(blocks, ["Ein „Wort“ und „noch eins“."]);
});

inLayout(
  "the number a show rule prints is not the body of its figure",
  async (t) => {
    const { blocks } = await read(
      t,
      "#show figure: it => block[#it.supplement #context it.counter.display(). #it.caption.body #it.body]",
      "#figure(context [Printed], supplement: [Sketch], caption: [A caption])",
    );
    assert.deepEqual(blocks, [["figure", "Printed", "A caption"]]);
  },
);

inLayout("a block in another is not taken for it", async (t) => {
  const { blocks } = await read(
    t,
    "#let tag(it) = context { [(] + context it + [)] }",
    "#tag[one]",
    "",
    "#tag[two]",
    "",
    "#context { [a]; context [b] }",
    "",
    "#tag[three]",
  );
  assert.deepEqual(blocks, ["(one)", "(two)", "ab", "(three)"]);
});

inLayout("blocks with no text between them keep their order", async (t) => {
  const lines = [
    "MINISTRY",
    "A university with a name far longer than that of any other of them",
    "Department of data",
    "Author: A. Author",
    "City 2027",
  ];
  const { blocks } = await read(
    t,
    ...lines.flatMap((line) => [`#context [${line}]`, ""]),
    "#pagebreak()",
    "= #context [Introduction]",
    "The text.",
  );
  assert.deepEqual(blocks, [
    ...lines,
    ["page-break"],
    ["heading", 1, "Introduction"],
    "The text.",
  ]);
});

inLayout("a footnote in any part of a context block is one", async (t) => {
  const { blocks } = await read(
    t,
    "Text.",
    "",
    "#context par[A paragraph#footnote[Note one] goes on.]",
    "",
    "#context heading[A title#footnote[Note two] here]",
    "",
    "#context figure([Body], caption: [A caption#footnote[Note three]])",
  );
  assert.deepEqual(blocks, [
    "Text.",
    "A paragraph{Note one} goes on.",
    ["heading", 1, "A title{Note two} here"],
    ["figure", "Body", "A caption{Note three}"],
  ]);
});

inLayout("a context block knows the figure that floats it is in", async (t) => {
  const names = ["One", "Two", "Three", "Four"];
  const { blocks } = await read(
    t,
    "#set page(height: 9cm)",
    "#show figure.where(kind: table): set figure.caption(position: top)",
    "#set figure(placement: auto)",
    ...names.flatMap((name) => [
      `Text #context [before] the figures ${name}.`,
      "",
      `#figure(context [Body ${name}], caption: [Alike])`,
      `#figure(table[#context [Cell ${name}]], caption: [Alike])`,
      "#figure(rect(height: 1cm), caption: [Alike])",
      `#context [Note ${name}.]`,
      "",
    ]),
  );
  assert.deepEqual(
    blocks,
    names.flatMap((name) => [
      `Text before the figures ${name}.`,
      ["figure", `Body ${name}`, "Alike"],
      ["figure", ["table", [`Cell ${name}`]], "Alike"],
      ["figure", "Alike"],
      `Note ${name}.`,
    ]),
  );
});

inLayout("a line of a context block keeps to its side", async (t) => {
  const { aligns } = await read(
    t,
    "Some text at the start of the page.",
    "",
    "#context align(center)[Middle]",
    "",
    "#context align(right)[End]",
    "",
    "#context [Start]",
  );
  assert.deepEqual(aligns.slice(1), ["center", "right", undefined]);
});

inLayout("figures in a grid that floats stay in their figure", async (t) => {
  const { blocks } = await read(
    t,
    "#set page(height: 14cm)",
    "#set figure(placement: auto)",
    '#let part(body, it) = figure(body, caption: it, kind: "part", supplement: none, placement: none)',
    ...["One", "Two", "Three"].flatMap((name) => [
      `#figure(grid(columns: 2, part(context [First ${name}], [Left]), part(context [Second ${name}], [Right])), caption: [Pair ${name}])`,
      "#lorem(30)",
      "",
    ]),
  );
  assert.deepEqual(
    blocks.flatMap(([type, body]) => (type === "figure" ? [body] : [])),
    ["One", "Two", "Three"].map((name) => [
      "table",
      [`figure,First ${name},Left`, `figure,Second ${name},Right`],
    ]),
  );
});

inLayout("a drawing with no text is in its own figure", async (t) => {
  const { blocks } = await read(
    t,
    "Text.",
    "#set figure(placement: auto)",
    "#figure(context [Told], caption: [Alike])",
    "#figure(context rect(height: 1cm), caption: [Alike])",
    "#show figure: set figure.caption(position: top)",
    "#figure(context rect(height: 1cm), caption: [Alike])",
    "#figure(context [Above], caption: [Alike])",
  );
  assert.deepEqual(blocks, [
    "Text.",
    ["figure", "Told", "Alike"],
    ["figure", "Alike"],
    ["figure", "Alike"],
    ["figure", "Above", "Alike"],
  ]);
});

inLayout("a caption keeps its capitals beside another's text", async (t) => {
  const { blocks } = await read(
    t,
    "#show figure.caption: it => context [#it.supplement #it.counter.display(): #it.body]",
    "#figure([One], caption: [Caption #context [first] one])",
    "#figure([Two], caption: [Caption #context [second] two], placement: top)",
    "#figure(context [Three], caption: context [All caption C], placement: bottom)",
  );
  assert.deepEqual(blocks, [
    ["figure", "One", "Caption first one"],
    ["figure", "Two", "Caption second two"],
    ["figure", "Three", "All caption C"],
  ]);
});
