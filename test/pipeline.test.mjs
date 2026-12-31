import assert from "node:assert/strict";
import {
  copyFile,
  mkdir,
  readFile,
  symlink,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { Journal, markdownWriter, TypstError } from "@typslate/core";
import { docxWriter } from "@typslate/docx";
import { sampleProject, zipEntry } from "./helpers.mjs";
import {
  CLI,
  convert,
  LAYOUT_ADAPTER,
  needsAdapter,
  readDocument,
} from "./pipeline-helpers.mjs";

test("reads a real Typst document into the IR", async (t) => {
  const { input } = await sampleProject(t);
  const document = await readDocument(input);

  assert.match(document.meta.typstVersion, /^\d+\.\d+\.\d+/);
  assert.deepEqual(
    document.blocks.map((block) => block.type),
    [
      "heading",
      "paragraph",
      "heading",
      "list",
      "code-block",
      "figure",
      "math-block",
      "figure",
      "page-break",
      "list",
    ],
  );

  const [
    intro,
    paragraph,
    ,
    bullets,
    code,
    tableFigure,
    ,
    imageFigure,
    ,
    numbered,
  ] = document.blocks;
  assert.equal(intro.label, "intro");
  assert.deepEqual(
    paragraph.content.map((inline) => inline.type),
    [
      "text",
      "strong",
      "text",
      "emph",
      "text",
      "code",
      "text",
      "link",
      "text",
      "ref",
      "text",
      "math",
      "text",
      "footnote",
      "text",
    ],
  );
  assert.equal(bullets.ordered, false);
  assert.equal(
    bullets.items[1][1].ordered,
    true,
    "`+` nested in a `-` list stays numbered",
  );
  assert.equal(numbered.ordered, true);
  // Told by the lines around it, which only the layout has for code
  const { gapBefore, ...codeBlock } = code;
  assert.equal(gapBefore !== undefined, Boolean(LAYOUT_ADAPTER));
  assert.deepEqual(codeBlock, {
    type: "code-block",
    text: "fn main() {}",
    lang: "rust",
    // Known not to stand in a frame or on a colour only from the layout
    ...(LAYOUT_ADAPTER ? { frame: false, background: "none" } : {}),
  });
  assert.equal(tableFigure.body[0].type, "table");
  const { width, height, ...image } = imageFigure.body[0];
  assert.deepEqual(image, {
    type: "image",
    source: "pixel.png",
    alt: "Пиксель",
  });
  // The layout tells the size Typst set the picture at, when it is read
  if (width !== undefined) assert.deepEqual([width, height], [1, 1]);
});

test("reads a document of any length", async (t) => {
  // Typst stops a loop after 10,000 rounds
  const { dir } = await sampleProject(t);
  const input = path.join(dir, "long.typ");
  await writeFile(input, "#for i in range(10001) { metadata(i) }\nКонец.\n");
  const { blocks } = await readDocument(input, { layout: false });
  assert.equal(blocks.length, 1);
});

test("writes Markdown", async (t) => {
  const { input } = await sampleProject(t);
  const markdown = new TextDecoder().decode(
    await convert(input, { writer: markdownWriter }),
  );
  assert.equal(
    markdown,
    `# 1 Введение {#intro}

Обычный **жирный** и *курсив*, \`код\`, ссылка [Typst](https://typst.app) и [Section\u00a01](#intro). Формула $a^2 + b^2 = c^2$ и сноска[^1].

## 1.1 Списки

- один
- два
  1. вложенный

\`\`\`rust
fn main() {}
\`\`\`

| A | B |
| --- | --- |
| 1 | 2 |

*Table\u00a01: Таблица*

$$
∑_(i=1)^n i
$$

![Пиксель](pixel.png)

*Figure\u00a01: Рисунок*

1. первый
2. второй

[^1]: Текст сноски
`,
  );
});

test("writes DOCX with headings, lists, footnotes and images", async (t) => {
  const { input } = await sampleProject(t);
  const docx = await convert(input, { writer: docxWriter });
  const body = zipEntry(docx, "word/document.xml");
  assert.ok(body, "word/document.xml exists");
  for (const expected of [
    "Введение",
    "Heading1",
    "w:numPr",
    "fn main() {}",
    "Таблица",
    "w:tbl",
    "w:drawing",
    "w:footnoteReference",
  ]) {
    assert.ok(body.includes(expected), `document.xml contains ${expected}`);
  }
  assert.ok(zipEntry(docx, "word/footnotes.xml")?.includes("Текст сноски"));
});

test("runs transforms between the reader and the writer", async (t) => {
  const { input } = await sampleProject(t);
  const onlyHeadings = (document) => ({
    ...document,
    blocks: document.blocks.filter((block) => block.type === "heading"),
  });
  const markdown = new TextDecoder().decode(
    await convert(input, {
      writer: markdownWriter,
      transforms: [onlyHeadings],
    }),
  );
  assert.equal(markdown, "# 1 Введение {#intro}\n\n## 1.1 Списки\n");
});

test("reports Typst errors against the user's own file", async (t) => {
  const { dir } = await sampleProject(t);
  const broken = path.join(dir, "broken.typ");
  await writeFile(broken, '= Title\n#image("missing.png")\n');
  await assert.rejects(readDocument(broken), (error) => {
    assert.ok(error instanceof TypstError);
    // Points at the user's file and line, not at the stdin wrapper
    assert.match(error.process.stderr.toString("utf8"), /broken\.typ:2:7/);
    return true;
  });
});

test("the typslate CLI picks the writer from the output extension", async (t) => {
  const { dir, input } = await sampleProject(t);
  const output = path.join(dir, "out.md");
  const { stdout } = await promisify(execFile)(process.execPath, [
    CLI,
    input,
    "-o",
    output,
  ]);
  assert.match(stdout, /out\.md/);
  assert.match(await readFile(output, "utf8"), /^# 1 Введение \{#intro\}/);
});

test(
  "reads from the layout a body a template lays out out of evaluation's sight",
  { skip: needsAdapter },
  async (t) => {
    const { dir } = await sampleProject(t);
    const input = path.join(dir, "letter.typ");
    await writeFile(
      input,
      [
        "#show: body => layout(size => body)",
        "#set par(justify: true)",
        "= Заявление",
        "#lorem(400)",
        "",
        "+ первый",
        "+ второй",
        "",
        "#table(columns: 2, [Имя], [Возраст], [Анна], [30])",
        "",
        "#align(right)[Иванов И. И. \\ 1 января]",
        "",
        "Подробности в приложении#footnote[Приложение А.], с. 2.",
        "",
        "```py",
        "def f():",
        "    return 1",
        "",
        "print(f())",
        "```",
        "",
      ].join("\n"),
    );
    const plain = path.join(dir, "plain.typ");
    await writeFile(plain, "#set par(justify: true)\n#lorem(400)\n");

    const document = await readDocument(input, {
      layoutExecutable: LAYOUT_ADAPTER,
    });
    const [lorem] = (await readDocument(plain, { layout: false })).blocks;
    assert.deepEqual(
      document.blocks.map((block) => block.type),
      [
        "heading",
        "paragraph",
        "list",
        "table",
        "paragraph",
        "paragraph",
        "code-block",
      ],
    );
    const [heading, paragraph, list, table, signature, noted, code] =
      document.blocks;
    assert.deepEqual(heading.content, [{ type: "text", text: "Заявление" }]);
    // One paragraph across the page break, words Typst hyphenated made whole
    assert.deepEqual(paragraph.content, lorem.content);
    assert.equal(list.ordered, true);
    assert.deepEqual(list.markers, ["1.", "2."]);
    assert.equal(table.columns, 2);
    assert.deepEqual(
      table.rows.map((row) =>
        row.map((cell) => cell.content[0].content[0].text),
      ),
      [
        ["Имя", "Возраст"],
        ["Анна", "30"],
      ],
    );
    assert.equal(signature.align, "right");
    assert.deepEqual(signature.content, [
      { type: "text", text: "Иванов И. И." },
      { type: "line-break" },
      { type: "text", text: "1 января" },
    ]);
    assert.deepEqual(noted.content, [
      { type: "text", text: "Подробности в приложении" },
      {
        type: "footnote",
        content: [
          {
            type: "styled",
            style: { size: 9.35 },
            content: [{ type: "text", text: "Приложение А." }],
          },
        ],
      },
      { type: "text", text: ", с. 2." },
    ]);
    assert.equal(code.text, "def f():\n    return 1\n\nprint(f())");
    assert.ok(paragraph.gapBefore > 0);

    const unread = await readDocument(input, { layout: false });
    assert.deepEqual(unread.blocks, []);
  },
);

test("finds pictures of a document whose folder is a link", async (t) => {
  const { dir } = await sampleProject(t);
  await mkdir(path.join(dir, "real/chapters"), { recursive: true });
  await copyFile(path.join(dir, "pixel.png"), path.join(dir, "real/own.png"));
  await writeFile(
    path.join(dir, "real/chapters/one.typ"),
    '#image("../own.png")',
  );
  await writeFile(
    path.join(dir, "real/book.typ"),
    '#include "chapters/one.typ"',
  );
  await symlink(path.join(dir, "real"), path.join(dir, "link"), "junction");
  const { blocks } = await readDocument(path.join(dir, "link/book.typ"));
  assert.deepEqual(
    blocks.map(({ file }) => file),
    ["own.png"],
  );
});

test("finds pictures from the file their path is written in", async (t) => {
  const { dir } = await sampleProject(t);
  await mkdir(path.join(dir, "chapters/pics"), { recursive: true });
  await mkdir(path.join(dir, "other"), { recursive: true });
  const pixel = path.join(dir, "pixel.png");
  await copyFile(pixel, path.join(dir, "chapters/pics/own.png"));
  await writeFile(
    path.join(dir, "chapters/one.typ"),
    [
      '#image("../pixel.png")',
      '#image("pics/own.png")',
      '#image("/pixel.png")',
      '#image(path("pics/own.png"))',
    ].join("\n"),
  );
  const input = path.join(dir, "book.typ");
  await writeFile(input, '#include "chapters/one.typ"\n#image("pixel.png")\n');

  const { blocks } = await readDocument(input);
  assert.deepEqual(
    blocks.map(({ source, file }) => [source, file]),
    [
      ["../pixel.png", "pixel.png"],
      ["pics/own.png", "chapters/pics/own.png"],
      ["/pixel.png", "pixel.png"],
      ['path("/chapters/pics/own.png")', "chapters/pics/own.png"],
      ["pixel.png", undefined],
    ],
  );
  const journal = new Journal();
  const docx = await convert(input, { writer: docxWriter, journal });
  const body = zipEntry(docx, "word/document.xml");
  assert.equal(body.match(/<w:drawing>/g).length, 5);
  assert.deepEqual(journal.diagnostics, []);

  // The same path in two folders leads to two pictures
  await copyFile(pixel, path.join(dir, "other/same.png"));
  await copyFile(pixel, path.join(dir, "chapters/same.png"));
  await writeFile(path.join(dir, "other/two.typ"), '#image("same.png")');
  await writeFile(path.join(dir, "chapters/two.typ"), '#image("same.png")');
  await writeFile(
    input,
    '#include "other/two.typ"\n#include "chapters/two.typ"\n',
  );
  const doubtful = new Journal();
  await readDocument(input, { journal: doubtful });
  assert.ok(
    doubtful.diagnostics.some(
      ({ code, severity }) => code === "image" && severity === "approximated",
    ),
  );
});
